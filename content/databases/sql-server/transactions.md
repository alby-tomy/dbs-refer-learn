---
title: "SQL Server Transactions"
description: "ACID transactions, isolation levels, locking, deadlocks, and transaction management in T-SQL."
difficulty: intermediate
tags: ["sql-server", "transactions"]
order: 4
---

# SQL Server Transactions

SQL Server provides full ACID (Atomicity, Consistency, Isolation, Durability) transaction support. Understanding isolation levels and locking behavior is critical for concurrent applications.

## Basic Transactions

```sql
BEGIN TRANSACTION;
BEGIN TRY
    UPDATE dbo.Products SET Stock = Stock - 2 WHERE ProductId = 1;
    UPDATE dbo.Products SET Stock = Stock - 1 WHERE ProductId = 2;

    INSERT INTO dbo.Orders (CustomerId, ProductId, Quantity)
    VALUES (42, 1, 2);

    COMMIT TRANSACTION;
END TRY
BEGIN CATCH
    ROLLBACK TRANSACTION;
    THROW;
END CATCH;
```

## Isolation Levels

```sql
-- View current isolation level (default: READ COMMITTED)
DBCC USEROPTIONS;

-- Set for current session
SET TRANSACTION ISOLATION LEVEL READ COMMITTED;
SET TRANSACTION ISOLATION LEVEL READ UNCOMMITTED;
SET TRANSACTION ISOLATION LEVEL REPEATABLE READ;
SET TRANSACTION ISOLATION LEVEL SERIALIZABLE;
SET TRANSACTION ISOLATION LEVEL SNAPSHOT;
```

| Level | Dirty Read | Non-Repeatable Read | Phantom Read | Performance |
|-------|-----------|--------------------|--------------| ------------|
| READ UNCOMMITTED | Yes | Yes | Yes | Fastest |
| READ COMMITTED | No | Yes | Yes | Default |
| REPEATABLE READ | No | No | Yes | Moderate |
| SERIALIZABLE | No | No | No | Slowest |
| SNAPSHOT | No | No | No | Good (uses row versioning) |

## READ COMMITTED SNAPSHOT (Recommended)

Reduces blocking by using row versioning instead of shared locks for reads.

```sql
-- Enable at database level (one-time)
ALTER DATABASE ShopDB SET READ_COMMITTED_SNAPSHOT ON;

-- Now default READ COMMITTED uses row versions
-- Readers don't block writers, writers don't block readers
```

## Explicit Locking Hints

```sql
-- Pessimistic locking
BEGIN TRANSACTION;
    SELECT Stock FROM dbo.Products WITH (UPDLOCK, ROWLOCK)
    WHERE ProductId = 1;

    -- Stock is locked — other transactions wait
    UPDATE dbo.Products SET Stock = Stock - 1 WHERE ProductId = 1;
COMMIT;

-- Hold lock for duration of transaction
SELECT * FROM dbo.Orders WITH (HOLDLOCK) WHERE CustomerId = 42;

-- No lock (dirty read — use with caution)
SELECT * FROM dbo.Products WITH (NOLOCK) WHERE Category = N'electronics';

-- Optimistic locking with row version
SELECT ProductId, Name, Stock, RowVersion
FROM dbo.Products WHERE ProductId = 1;
-- RowVersion column: TIMESTAMP or ROWVERSION type
```

## Optimistic Concurrency

```sql
-- Add rowversion column for optimistic concurrency
ALTER TABLE dbo.Products ADD RowVersion ROWVERSION;

-- Application reads with version
DECLARE @Version ROWVERSION;
SELECT @Version = RowVersion FROM dbo.Products WHERE ProductId = 1;

-- Update only if version unchanged
UPDATE dbo.Products
SET Price = 24.99, Stock = Stock - 1
WHERE ProductId = 1 AND RowVersion = @Version;

IF @@ROWCOUNT = 0
    THROW 50001, 'Concurrency conflict — record was modified', 1;
```

## Deadlock Handling

```sql
-- SQL Server automatically detects deadlocks and kills one transaction
-- Error 1205: Transaction was deadlocked

-- Application retry pattern (C#)
async Task ExecuteWithRetry(Func<Task> action, int maxRetries = 3)
{
    for (int i = 0; i < maxRetries; i++)
    {
        try
        {
            await action();
            return;
        }
        catch (SqlException ex) when (ex.Number == 1205)
        {
            if (i == maxRetries - 1) throw;
            await Task.Delay(100 * (i + 1));
        }
    }
}

-- Prevent deadlocks: access tables in consistent order
-- Transaction A: Products → Orders
-- Transaction B: Products → Orders (same order — no deadlock)
```

## Monitoring Locks and Blocks

```sql
-- Current blocking chains
SELECT
    blocking.session_id AS BlockingSession,
    blocked.session_id AS BlockedSession,
    blocked.wait_type,
    blocked.wait_time / 1000.0 AS WaitSeconds,
    blocked_sql.text AS BlockedQuery,
    blocking_sql.text AS BlockingQuery
FROM sys.dm_exec_requests blocked
JOIN sys.dm_exec_requests blocking ON blocked.blocking_session_id = blocking.session_id
CROSS APPLY sys.dm_exec_sql_text(blocked.sql_handle) blocked_sql
CROSS APPLY sys.dm_exec_sql_text(blocking.sql_handle) blocking_sql;

-- Active locks
SELECT
    l.request_session_id,
    l.resource_type,
    l.resource_description,
    l.request_mode,
    l.request_status
FROM sys.dm_tran_locks l
WHERE l.resource_database_id = DB_ID();
```

## When to Use Each Isolation Level

| Scenario | Isolation Level |
|----------|----------------|
| General OLTP (default) | READ COMMITTED SNAPSHOT |
| Financial calculations | REPEATABLE READ or SERIALIZABLE |
| Reporting (tolerate dirty reads) | READ UNCOMMITTED (NOLOCK) |
| Long-running read reports | SNAPSHOT |
| High-concurrency inventory | READ COMMITTED SNAPSHOT + optimistic concurrency |

## Production Tips

1. **Enable READ COMMITTED SNAPSHOT** — reduces blocking without code changes.
2. **Keep transactions short** — long transactions hold locks and increase deadlock risk.
3. **Access tables in consistent order** — prevents deadlocks in multi-table transactions.
4. **Use rowversion for optimistic concurrency** — better than pessimistic locks for web apps.
5. **Retry on deadlock (error 1205)** — SQL Server already picked the victim; just retry.
6. **Avoid user interactions inside transactions** — don't BEGIN TRAN, prompt user, COMMIT.
7. **Monitor blocking** — alert on waits > 30 seconds.
8. **Use appropriate isolation** — don't default to SERIALIZABLE for everything.

```sql
-- Check if RCSI is enabled
SELECT is_read_committed_snapshot_on
FROM sys.databases WHERE name = 'ShopDB';
```

## Common Transaction Mistakes

| Mistake | Impact | Fix |
|---------|--------|-----|
| Long-running transactions | Blocking, log growth | Keep transactions short |
| NOLOCK in production | Dirty reads, inconsistent data | Use READ COMMITTED SNAPSHOT |
| No deadlock retry logic | User-facing errors | Retry on error 1205 |
| Serializable for all queries | Excessive locking | Use appropriate level |
| Nested transactions without care | Partial commits | Use TRY/CATCH with single COMMIT |
