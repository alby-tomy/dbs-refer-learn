---
title: "Database Security"
description: "Production-grade database security — authentication, authorization, encryption, network hardening, auditing, and compliance best practices."
difficulty: advanced
tags: ["security", "authentication", "encryption", "compliance", "operations"]
order: 9
---

# Database Security

Databases hold your most valuable asset: data. A breached database exposes customer PII, financial records, and intellectual property. Security is not a feature you add at the end — it is a set of layered practices applied at every level: network, authentication, authorization, encryption, auditing, and operational discipline.

## Defense in Depth

```
┌─────────────────────────────────────────────────┐
│  Application Layer (parameterized queries)      │
├─────────────────────────────────────────────────┤
│  Network Layer (firewall, VPC, TLS)            │
├─────────────────────────────────────────────────┤
│  Authentication (strong credentials, MFA)       │
├─────────────────────────────────────────────────┤
│  Authorization (least privilege, RBAC)          │
├─────────────────────────────────────────────────┤
│  Encryption (at rest, in transit)               │
├─────────────────────────────────────────────────┤
│  Auditing (logging, monitoring, alerting)         │
├─────────────────────────────────────────────────┤
│  Physical / Cloud (provider security controls)  │
└─────────────────────────────────────────────────┘
```

No single layer is sufficient. A misconfigured firewall doesn't matter if the application has SQL injection. Encryption at rest doesn't help if credentials are in a public GitHub repo.

## Authentication

### Strong Credentials

```sql
-- PostgreSQL: create role with strong password
CREATE ROLE app_backend LOGIN PASSWORD 'xK9#mP2$vL7@nQ4!wR8';

-- Enforce password policy (PostgreSQL with passwordcheck extension)
CREATE EXTENSION passwordcheck;
-- Minimum 12 characters, mixed case, numbers, symbols
```

| Bad Practice | Good Practice |
|--------------|---------------|
| `password = 'admin123'` | 20+ char random from secrets manager |
| Shared `root` account | Per-service accounts |
| Password in source code | Environment variables / vault |
| Default ports with default creds | Custom ports + strong auth |

### IAM / Cloud Authentication

Cloud providers offer IAM-based database auth (e.g., AWS RDS IAM tokens valid 15 minutes) — no long-lived passwords, automatic rotation, and audit trail via CloudTrail.

## Authorization (Least Privilege)

### Role-Based Access Control (RBAC)

```sql
-- PostgreSQL: layered roles
CREATE ROLE readonly;
GRANT CONNECT ON DATABASE mydb TO readonly;
GRANT USAGE ON SCHEMA public TO readonly;
GRANT SELECT ON ALL TABLES IN SCHEMA public TO readonly;
ALTER DEFAULT PRIVILEGES IN SCHEMA public
    GRANT SELECT ON TABLES TO readonly;

CREATE ROLE readwrite;
GRANT readonly TO readwrite;
GRANT INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO readwrite;
GRANT USAGE ON ALL SEQUENCES IN SCHEMA public TO readwrite;

-- Application gets readwrite, analytics gets readonly
CREATE ROLE app_backend LOGIN PASSWORD '...' IN ROLE readwrite;
CREATE ROLE analytics LOGIN PASSWORD '...' IN ROLE readonly;
```

### Principle of Least Privilege

| Role | Permissions | Used By |
|------|-------------|---------|
| `app_readonly` | SELECT only | Reporting, analytics |
| `app_readwrite` | SELECT, INSERT, UPDATE, DELETE | Application server |
| `app_migration` | DDL (CREATE, ALTER, DROP) | CI/CD migration runner |
| `dba_admin` | SUPERUSER / ALL | DBAs only, break-glass |

```sql
-- Application should NEVER have superuser
-- Migration role should NOT be used by running application
REVOKE ALL ON SCHEMA public FROM PUBLIC;
GRANT USAGE ON SCHEMA public TO app_readwrite;
```

### Row-Level Security (RLS)

```sql
-- PostgreSQL: tenant isolation at database level
ALTER TABLE documents ENABLE ROW LEVEL SECURITY;

CREATE POLICY tenant_select ON documents
    FOR SELECT
    USING (tenant_id = current_setting('app.current_tenant')::uuid);

CREATE POLICY tenant_insert ON documents
    FOR INSERT
    WITH CHECK (tenant_id = current_setting('app.current_tenant')::uuid);

-- Application sets tenant context per request
SET app.current_tenant = '550e8400-e29b-41d4-a716-446655440000';
SELECT * FROM documents;  -- only sees this tenant's data
```

**Production note:** RLS is a safety net. Application code must still filter by tenant — defense in depth, not sole protection.

## SQL Injection Prevention

The most common database attack vector.

### Vulnerable Code

```python
# NEVER DO THIS
query = f"SELECT * FROM users WHERE email = '{user_input}'"
cursor.execute(query)

# Input: ' OR '1'='1' --
# Resulting: SELECT * FROM users WHERE email = '' OR '1'='1' --'
# Returns ALL users
```

### Safe Code

```python
# Parameterized queries — ALWAYS
cursor.execute(
    "SELECT * FROM users WHERE email = %s",
    (user_input,)
)

# ORM (also safe when used correctly)
user = session.query(User).filter(User.email == user_input).first()
```

```sql
-- Stored procedures with parameters
CREATE OR REPLACE FUNCTION get_user(p_email TEXT)
RETURNS SETOF users AS $$
BEGIN
    RETURN QUERY SELECT * FROM users WHERE email = p_email;
END;
$$ LANGUAGE plpgsql;
```

### Additional Defenses

| Defense | Implementation |
|---------|----------------|
| Parameterized queries | Always — non-negotiable |
| Input validation | Whitelist allowed characters/formats |
| ORM | Use correctly (no raw SQL with interpolation) |
| WAF | Web Application Firewall as additional layer |
| Least privilege | App user can't DROP TABLE even if injected |

## Encryption

### Encryption in Transit (TLS)

```ini
# PostgreSQL: force SSL
# postgresql.conf
ssl = on
ssl_cert_file = '/etc/ssl/server.crt'
ssl_key_file = '/etc/ssl/server.key'
ssl_min_protocol_version = 'TLSv1.2'

# pg_hba.conf — reject non-SSL connections
hostssl all all 0.0.0.0/0 scram-sha-256
# (no 'host' entries without 'ssl')
```

```python
# Application connection
psycopg2.connect(
    host='db.example.com',
    sslmode='verify-full',  # verify server certificate
    sslrootcert='/path/to/ca.crt'
)
```

| sslmode | Security |
|---------|----------|
| `disable` | No encryption — never in production |
| `require` | Encrypted but no cert verification |
| `verify-ca` | Encrypted + CA verified |
| `verify-full` | Encrypted + CA + hostname verified |

### Encryption at Rest

| Layer | Method |
|-------|--------|
| Cloud managed | AWS RDS encryption (AES-256), GCP CMEK |
| Self-hosted | LUKS/dm-crypt full disk encryption |
| Column-level | pgcrypto, application-level encryption |
| Backup encryption | S3 SSE, GPG before upload |

### Column-Level Encryption

Use pgcrypto (`pgp_sym_encrypt`/`pgp_sym_decrypt`) for highly sensitive fields like SSN. Trade-off: keys must live outside the DB, and encrypted columns cannot be indexed for search.

## Network Security

### Network Isolation

```
Internet ──► Load Balancer ──► App Servers ──► Database
                                    │              │
                                    │         Private subnet
                                    │         (no public IP)
                                    │              │
                                    └──── VPC only ─┘
```

```sql
-- PostgreSQL pg_hba.conf: restrict by IP
-- Only application servers can connect
hostssl mydb app_backend 10.0.1.0/24 scram-sha-256
hostssl mydb analytics    10.0.2.0/24 scram-sha-256
-- Deny everything else (default at end of file)
```

### Bastion Access

Use SSH tunnels for admin access — never expose database ports publicly: `ssh -L 5432:db-internal:5432 bastion.example.com`.

## Auditing and Monitoring

### Audit Logging

Enable pgaudit (PostgreSQL) or audit_log plugin (MySQL) for DDL, privilege changes, and bulk exports. Alert on failed logins, new superusers, and DDL outside migration windows.

## Secrets Management

Store credentials in a secrets manager (Vault, AWS Secrets Manager) — never in source code. Rotate by generating new password, updating DB role, rolling app deploy, then revoking old password.

## Compliance Considerations

| Standard | Database Requirements |
|----------|----------------------|
| **PCI-DSS** | Encrypt cardholder data, audit access, least privilege, network segmentation |
| **HIPAA** | Encrypt PHI, audit all access, BAA with cloud provider |
| **GDPR** | Right to erasure (DELETE), data minimization, breach notification |
| **SOC 2** | Access controls, encryption, monitoring, incident response |

```sql
-- GDPR right to erasure
DELETE FROM users WHERE id = $1;
DELETE FROM user_profiles WHERE user_id = $1;
DELETE FROM audit_log WHERE user_id = $1;  -- if permitted by retention policy
-- Cascade or explicitly delete all PII across tables
```

**Never use production data in dev/staging without masking** — use pg_anonymize or AWS DMS transformations.

## Vulnerability Management and Hardening

Subscribe to CVE advisories, patch within 30 days for critical issues, and harden configuration:

```sql
REVOKE CREATE ON SCHEMA public FROM PUBLIC;
ALTER ROLE app_backend SET statement_timeout = '30s';
-- Verify no application roles have superuser: SELECT rolname, rolsuper FROM pg_roles;
```

## Incident Response

On breach: detect → contain (revoke credentials, `ALTER ROLE ... NOLOGIN`, terminate sessions via `pg_terminate_backend`) → assess scope → notify per regulations → remediate and rotate all secrets → post-incident review.

## Production Security Checklist

- [ ] No database port exposed to public internet
- [ ] TLS enforced for all connections (`verify-full`)
- [ ] Application uses parameterized queries exclusively
- [ ] Least privilege roles (app cannot DDL, no superuser)
- [ ] Credentials in secrets manager, not source code
- [ ] Encryption at rest enabled (cloud or disk-level)
- [ ] Audit logging enabled for DDL and sensitive DML
- [ ] Failed login monitoring with alerting
- [ ] Non-production environments use masked/anonymized data
- [ ] Security patches applied within SLA (30 days for critical CVEs)
- [ ] Incident response playbook documented

## Edge Cases

Connection strings in logs, ORM raw SQL injection, stolen unencrypted backups, compromised drivers, and insider DBA access all require layered controls beyond baseline hardening.

## Summary

Database security requires layered defenses: network isolation, strong authentication, least-privilege authorization, encryption in transit and at rest, SQL injection prevention via parameterized queries, comprehensive auditing, and secrets management. No single control is sufficient. Apply defense in depth, test your controls regularly, and maintain incident response readiness. Security is an ongoing practice — not a one-time configuration.
