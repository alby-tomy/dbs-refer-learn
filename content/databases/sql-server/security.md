---
title: "SQL Server Security"
description: "Authentication, authorization, encryption, auditing, and security best practices for SQL Server."
difficulty: intermediate
tags: ["sql-server", "security"]
order: 7
---

# SQL Server Security

SQL Server provides defense-in-depth security through authentication, authorization, encryption, auditing, and threat detection. Security should be designed into every layer of the database architecture.

## Authentication

### Windows Authentication (Recommended)

```sql
-- Windows login (domain account)
CREATE LOGIN [DOMAIN\app_service] FROM WINDOWS;

-- Windows group
CREATE LOGIN [DOMAIN\DBAdmins] FROM WINDOWS;
```

### SQL Server Authentication

```sql
-- SQL login (use only when Windows auth is not possible)
CREATE LOGIN app_user WITH PASSWORD = 'Str0ng!P@ssw0rd' MUST_CHANGE,
    CHECK_EXPIRATION = ON, CHECK_POLICY = ON;

-- Disable sa account
ALTER LOGIN sa DISABLE;
```

## Authorization

```sql
-- Create database user mapped to login
USE ShopDB;
CREATE USER app_user FOR LOGIN app_user;

-- Role-based access
CREATE ROLE AppReadWrite;
GRANT SELECT, INSERT, UPDATE, DELETE ON SCHEMA::dbo TO AppReadWrite;
ALTER ROLE AppReadWrite ADD MEMBER app_user;

-- Principle of least privilege
CREATE ROLE AppReadOnly;
GRANT SELECT ON SCHEMA::dbo TO AppReadOnly;
```

## Row-Level Security (RLS)

Restrict rows returned based on the executing user.

```sql
-- Security predicate function
CREATE FUNCTION dbo.fn_TenantSecurityPredicate(@TenantId INT)
RETURNS TABLE
WITH SCHEMABINDING
AS
RETURN SELECT 1 AS Result
WHERE @TenantId = CAST(SESSION_CONTEXT(N'TenantId') AS INT)
   OR IS_MEMBER('db_owner') = 1;

-- Apply security policy
CREATE SECURITY POLICY dbo.TenantSecurityPolicy
ADD FILTER PREDICATE dbo.fn_TenantSecurityPredicate(TenantId)
ON dbo.Orders
WITH (STATE = ON);

-- Application sets tenant context
EXEC sp_set_session_context @key = N'TenantId', @value = 42;
SELECT * FROM dbo.Orders; -- Only returns TenantId = 42 rows
```

## Encryption

### Transparent Data Encryption (TDE)

Encrypts data files at rest — no application changes required.

```sql
-- Create database master key
USE master;
CREATE MASTER KEY ENCRYPTION BY PASSWORD = 'MasterKeyP@ss!';

-- Create certificate
CREATE CERTIFICATE TDECert WITH SUBJECT = 'TDE Certificate';

-- Enable TDE on database
USE ShopDB;
CREATE DATABASE ENCRYPTION KEY
WITH ALGORITHM = AES_256
ENCRYPTION BY SERVER CERTIFICATE TDECert;

ALTER DATABASE ShopDB SET ENCRYPTION ON;

-- Verify
SELECT db.name, dek.encryption_state
FROM sys.databases db
JOIN sys.dm_database_encryption_keys dek ON db.database_id = dek.database_id;
```

## Auditing

```sql
-- Server audit
CREATE SERVER AUDIT ShopDB_Audit
TO FILE (FILEPATH = 'D:\Audit\', MAXSIZE = 100 MB, MAX_ROLLOVER_FILES = 20);

ALTER SERVER AUDIT ShopDB_Audit WITH (STATE = ON);

-- Database audit specification
CREATE DATABASE AUDIT SPECIFICATION ShopDB_DbAudit
FOR SERVER AUDIT ShopDB_Audit
ADD (SELECT, INSERT, UPDATE, DELETE ON dbo.Customers BY dbo),
ADD (DATABASE_OBJECT_CHANGE_GROUP),
ADD (SCHEMA_OBJECT_CHANGE_GROUP);

ALTER DATABASE AUDIT SPECIFICATION ShopDB_DbAudit WITH (STATE = ON);

-- Query audit logs
SELECT
    event_time, action_id, succeeded,
    server_principal_name, database_name,
    object_name, statement
FROM sys.fn_get_audit_file('D:\Audit\*', DEFAULT, DEFAULT)
ORDER BY event_time DESC;
```

## SQL Injection Prevention

```sql
-- VULNERABLE — never concatenate user input
-- EXEC('SELECT * FROM Users WHERE Name = ''' + @input + '''');

-- SAFE — parameterized queries
DECLARE @Name NVARCHAR(100) = @input;
SELECT * FROM dbo.Users WHERE Name = @Name;

-- SAFE — stored procedure with parameters
CREATE PROCEDURE dbo.GetUser @UserId INT
AS
    SELECT * FROM dbo.Users WHERE UserId = @UserId;
```

## When to Apply Each Control

| Control | Use When |
|---------|----------|
| Windows/AD auth | On-premises, domain-joined applications |
| Azure AD auth | Cloud applications with managed identity |
| RLS | Multi-tenant SaaS applications |
| Dynamic data masking | Limit exposure of PII to support staff |
| TDE | Compliance requires encryption at rest |
| Always Encrypted | SQL Server must never see sensitive plaintext |
| Auditing | Compliance (SOC2, HIPAA, PCI-DSS) |

## Production Tips

1. **Use Windows or Azure AD authentication** — avoid SQL logins when possible.
2. **Apply least privilege** — grant only required permissions per application role.
3. **Disable sa account** — use named admin accounts with auditing.
4. **Enable TDE** on all production databases — minimal performance impact.
5. **Use parameterized queries everywhere** — the #1 defense against SQL injection.
6. **Enable auditing** — track who accessed what and when.
7. **Encrypt connections with TLS** — force encryption in connection strings.
8. **Regular security reviews** — audit permissions, orphaned users, unused logins.

```sql
-- Force encrypted connections
EXEC sp_configure 'force encryption', 1;
RECONFIGURE;

-- Find orphaned users
SELECT dp.name, dp.sid
FROM sys.database_principals dp
LEFT JOIN sys.server_principals sp ON dp.sid = sp.sid
WHERE dp.type = 'S' AND sp.sid IS NULL;
```

## Common Security Mistakes

| Mistake | Risk | Fix |
|---------|------|-----|
| sa with weak password | Full server compromise | Disable sa, use named accounts |
| db_owner for app user | Excessive privileges | Create custom roles |
| Dynamic SQL with concatenation | SQL injection | Parameterized queries |
| No encryption at rest | Data breach exposure | Enable TDE |
| Plaintext connection strings | Credential theft | Use Azure Key Vault, managed identity |
| No auditing | Undetected breaches | Enable server/database audit |
