---
title: "SQL Server Overview"
description: "Introduction to Microsoft SQL Server relational database, editions, architecture, and use cases."
difficulty: beginner
tags: ["sql-server", "overview"]
order: 1
---

# SQL Server Overview

Microsoft SQL Server is a relational database management system (RDBMS) that provides enterprise-grade data storage, transaction processing, analytics, and business intelligence capabilities.

## Core Capabilities

| Feature | Description |
|---------|-------------|
| **Relational model** | Tables, rows, columns with ACID transactions |
| **T-SQL** | Transact-SQL — SQL dialect with procedural extensions |
| **High availability** | Always On Availability Groups, failover clustering |
| **Security** | Encryption, row-level security, Always Encrypted, auditing |
| **Performance** | Query optimizer, columnstore indexes, in-memory OLTP |
| **Integration** | SSIS, SSRS, SSAS, Azure integration |

## Editions

| Edition | Use Case |
|---------|----------|
| **Enterprise** | Mission-critical workloads, advanced features |
| **Standard** | Mid-tier applications, basic availability |
| **Developer** | Full Enterprise features for development (free) |
| **Express** | Free, lightweight (10 GB limit) |
| **Azure SQL** | Managed cloud service (PaaS) |

## Basic T-SQL Operations

```sql
-- Create database and table
CREATE DATABASE ShopDB;
GO
USE ShopDB;
GO

CREATE TABLE dbo.Products (
    ProductId    INT IDENTITY(1,1) PRIMARY KEY,
    Name         NVARCHAR(200) NOT NULL,
    Category     NVARCHAR(100) NOT NULL,
    Price        DECIMAL(10,2) NOT NULL,
    Stock        INT NOT NULL DEFAULT 0,
    CreatedAt    DATETIME2 NOT NULL DEFAULT SYSUTCDATETIME()
);

-- Insert data
INSERT INTO dbo.Products (Name, Category, Price, Stock)
VALUES
    (N'Wireless Mouse', N'electronics', 29.99, 150),
    (N'USB Keyboard', N'electronics', 49.99, 75),
    (N'Notebook', N'stationery', 4.99, 500);

-- Query
SELECT ProductId, Name, Price
FROM dbo.Products
WHERE Category = N'electronics'
  AND Price < 50
ORDER BY Price;

-- Update
UPDATE dbo.Products
SET Price = 24.99, Stock = Stock - 1
WHERE ProductId = 1;

-- Delete
DELETE FROM dbo.Products WHERE ProductId = 3;
```

## Database Architecture

```
SQL Server Instance
  └── Database (ShopDB)
        ├── Tables (Products, Orders, Customers)
        ├── Views (vw_ActiveProducts)
        ├── Stored Procedures (usp_CreateOrder)
        ├── Functions (fn_CalculateTax)
        ├── Indexes (clustered, nonclustered)
        └── Security (users, roles, permissions)
```

## Connection Example (C#)

```csharp
using Microsoft.Data.SqlClient;

var connectionString = "Server=localhost;Database=ShopDB;Trusted_Connection=True;TrustServerCertificate=True;";

await using var connection = new SqlConnection(connectionString);
await connection.OpenAsync();

await using var command = new SqlCommand(
    "SELECT ProductId, Name, Price FROM dbo.Products WHERE Category = @cat", connection);
command.Parameters.AddWithValue("@cat", "electronics");

await using var reader = await command.ExecuteReaderAsync();
while (await reader.ReadAsync())
{
    Console.WriteLine($"{reader["Name"]}: {reader["Price"]}");
}
```

## When to Use SQL Server

**Good fit:**
- Applications requiring ACID transactions and relational integrity
- Complex queries with joins, aggregations, and window functions
- Enterprise applications with existing Microsoft ecosystem (.NET, Azure)
- Reporting and business intelligence (SSRS, Power BI integration)
- Applications needing mature tooling (SSMS, Azure Data Studio)
- Compliance requirements (auditing, encryption, row-level security)

**Consider alternatives when:**
- Schema-flexible document storage (MongoDB, Cosmos DB)
- Extreme horizontal scaling beyond vertical limits (sharded NoSQL)
- Simple key-value caching (Redis)
- Serverless, pay-per-request model (Azure SQL Serverless)

## Production Tips

1. **Use parameterized queries** — prevent SQL injection and enable plan caching.
2. **Enable backup strategy** — full, differential, and transaction log backups.
3. **Monitor with DMVs** — `sys.dm_exec_query_stats`, `sys.dm_os_wait_stats`.
4. **Set appropriate recovery model** — FULL for production, SIMPLE for dev.
5. **Use connection pooling** — ADO.NET pools connections by default.
6. **Enable Query Store** — track query performance over time.
7. **Apply latest cumulative updates** — security patches and optimizer improvements.
8. **Use appropriate isolation levels** — READ COMMITTED SNAPSHOT for read-heavy workloads.

```sql
-- Enable READ COMMITTED SNAPSHOT (reduces blocking)
ALTER DATABASE ShopDB SET READ_COMMITTED_SNAPSHOT ON;
```

## Deployment Options

| Option | Description |
|--------|-------------|
| **On-premises** | Full control, self-managed infrastructure |
| **Azure SQL Database** | Managed PaaS, automatic patching and backups |
| **Azure SQL Managed Instance** | Near 100% SQL Server compatibility in Azure |
| **SQL Server on Azure VM** | IaaS — full OS and SQL Server control |
| **Containers** | SQL Server Linux containers for dev/CI |

## Key Takeaways

SQL Server excels as a general-purpose relational database with deep enterprise features. Choose the right edition and deployment model based on scale, availability requirements, and operational preferences.
