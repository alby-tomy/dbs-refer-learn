---
title: "MySQL Transactions"
description: "ACID transactions, isolation levels, locking, and InnoDB concurrency for correct data handling."
difficulty: advanced
tags: ["mysql", "transactions"]
order: 4
---

# MySQL Transactions

InnoDB provides full ACID transactions with row-level locking and MVCC. Understanding isolation levels and locking behavior prevents data corruption and performance bottlenecks in concurrent applications.

## Transaction Basics

```sql
-- Explicit transaction
START TRANSACTION;
UPDATE accounts SET balance = balance - 100 WHERE id = 1;
UPDATE accounts SET balance = balance + 100 WHERE id = 2;
COMMIT;

-- Rollback on failure
START TRANSACTION;
UPDATE inventory SET stock = stock - 1 WHERE product_id = 99;
-- Application detects insufficient stock
ROLLBACK;

-- Autocommit (default: ON) — each statement is its own transaction
SET autocommit = 0;
-- Now statements require explicit COMMIT
```

```sql
SHOW VARIABLES LIKE 'autocommit';
SHOW VARIABLES LIKE 'transaction_isolation';
```

## ACID in InnoDB

| Property | Implementation |
|----------|---------------|
| Atomicity | Undo log reverts uncommitted changes on rollback |
| Consistency | Constraints, foreign keys checked per statement |
| Isolation | MVCC + locks; configurable isolation level |
| Durability | Redo log flushed to disk (`innodb_flush_log_at_trx_commit`) |

## Isolation Levels

```sql
-- Set for session
SET SESSION TRANSACTION ISOLATION LEVEL READ COMMITTED;
SET SESSION TRANSACTION ISOLATION LEVEL REPEATABLE READ;  -- InnoDB default
SET SESSION TRANSACTION ISOLATION LEVEL SERIALIZABLE;
```

MySQL also supports `READ UNCOMMITTED` (essentially unprotected reads — avoid in production).

### READ UNCOMMITTED

Dirty reads possible. InnoDB rarely performs true dirty reads even at this level due to MVCC, but don't rely on it.

### READ COMMITTED

Each statement sees the latest committed data. Non-repeatable reads and phantom reads possible.

```sql
-- Session A                         -- Session B
SET SESSION TRANSACTION ISOLATION LEVEL READ COMMITTED;
START TRANSACTION;                    START TRANSACTION;
SELECT balance FROM accounts
WHERE id = 1;  -- 500
                                      UPDATE accounts SET balance = 400 WHERE id = 1;
                                      COMMIT;
SELECT balance FROM accounts
WHERE id = 1;  -- 400 (non-repeatable read)
COMMIT;
```

**Oracle-style databases default here.** Some applications switch to READ COMMITTED to reduce gap lock contention.

### REPEATABLE READ (InnoDB Default)

Consistent snapshot for the entire transaction. InnoDB's implementation also prevents phantom reads in most cases through next-key locking.

```sql
-- Session A                              -- Session B
SET SESSION TRANSACTION ISOLATION LEVEL REPEATABLE READ;
START TRANSACTION;                         START TRANSACTION;
SELECT COUNT(*) FROM orders
WHERE status = 'pending';  -- 10
                                           INSERT INTO orders (status) VALUES ('pending');
                                           COMMIT;
SELECT COUNT(*) FROM orders
WHERE status = 'pending';  -- still 10
COMMIT;
```

### SERIALIZABLE

Strictest level. All reads become `SELECT ... LOCK IN SHARE MODE`. Highest safety, highest lock contention.

```sql
SET SESSION TRANSACTION ISOLATION LEVEL SERIALIZABLE;
START TRANSACTION;
SELECT * FROM accounts WHERE id = 1;  -- acquires shared lock
-- Other transactions cannot modify locked rows
COMMIT;
```

## Lock Types

### Row-Level Locks

| Lock | Set By | Blocks |
|------|--------|--------|
| Shared (S) | `SELECT ... LOCK IN SHARE MODE` / `FOR SHARE` | Exclusive locks on same row |
| Exclusive (X) | `UPDATE`, `DELETE`, `SELECT ... FOR UPDATE` | All other locks on same row |

```sql
-- Pessimistic locking
START TRANSACTION;
SELECT * FROM orders WHERE id = 1 FOR UPDATE;
-- Row locked until COMMIT/ROLLBACK
UPDATE orders SET status = 'processing' WHERE id = 1;
COMMIT;

-- Non-blocking attempt
SELECT * FROM orders WHERE id = 1 FOR UPDATE NOWAIT;  -- MySQL 8.0.1+

-- Skip locked rows (job queue pattern)
SELECT * FROM jobs
WHERE status = 'pending'
ORDER BY created_at
LIMIT 1
FOR UPDATE SKIP LOCKED;
```

### Gap Locks and Next-Key Locks

InnoDB uses **next-key locks** (record lock + gap lock) in REPEATABLE READ to prevent phantom reads:

```sql
-- Locks the range between existing id values
SELECT * FROM orders WHERE id BETWEEN 10 AND 20 FOR UPDATE;
-- Inserts with id 11-19 from other sessions will block
```

**Production tip:** Gap locks cause unexpected deadlocks in high-concurrency INSERT workloads. Switch to READ COMMITTED to disable gap locks:

```sql
SET GLOBAL transaction_isolation = 'READ-COMMITTED';
```

### Intention Locks

Table-level intent locks (IS, IX) signal row-level lock intent. Enable efficient lock compatibility checks without scanning all rows.

## Deadlocks

InnoDB automatically detects deadlocks and rolls back the smaller transaction:

```
ERROR 1213 (40001): Deadlock found when trying to get lock; try restarting transaction
```

```sql
-- Monitor deadlocks
SHOW ENGINE INNODB STATUS\G
-- Look for LATEST DETECTED DEADLOCK section

-- Enable deadlock logging to error log
SET GLOBAL innodb_print_all_deadlocks = ON;
```

**Prevention:**
1. Access rows in consistent order
2. Keep transactions short
3. Use lower isolation level if gap locks aren't needed
4. Index columns used in `WHERE` — locks on unindexed columns escalate to table scans

```sql
-- Acquire locks upfront in consistent order
START TRANSACTION;
SELECT * FROM accounts WHERE id IN (1, 2) ORDER BY id FOR UPDATE;
UPDATE accounts SET balance = balance - 100 WHERE id = 1;
UPDATE accounts SET balance = balance + 100 WHERE id = 2;
COMMIT;
```

## SAVEPOINT

```sql
START TRANSACTION;
UPDATE accounts SET balance = balance - 100 WHERE id = 1;
SAVEPOINT sp1;
UPDATE accounts SET balance = balance + 100 WHERE id = 999;  -- fails
ROLLBACK TO SAVEPOINT sp1;
UPDATE accounts SET balance = balance + 100 WHERE id = 2;
COMMIT;
```

## Auto-Commit and ORM Pitfalls

```sql
-- Common ORM mistake: multiple round trips without transaction
UPDATE inventory SET stock = stock - 1 WHERE id = 1;  -- autocommit
-- network latency
UPDATE orders SET status = 'confirmed' WHERE id = 100;  -- autocommit
-- If second fails, inventory already decremented
```

Wrap related operations in explicit transactions at the application level.

## Lock Monitoring

```sql
-- MySQL 8.0 performance_schema
SELECT
    r.trx_id waiting_trx,
    r.trx_mysql_thread_id waiting_thread,
    LEFT(r.trx_query, 80) waiting_query,
    b.trx_id blocking_trx,
    b.trx_mysql_thread_id blocking_thread,
    LEFT(b.trx_query, 80) blocking_query
FROM performance_schema.data_locks dl
JOIN information_schema.innodb_trx r ON r.trx_id = dl.engine_transaction_id
JOIN information_schema.innodb_trx b ON ... ;
-- Simplified: use sys schema

SELECT * FROM sys.innodb_lock_waits\G

-- Long-running transactions
SELECT * FROM information_schema.innodb_trx
ORDER BY trx_started;
```

## Durability Configuration

```ini
# my.cnf
innodb_flush_log_at_trx_commit = 1   # Full ACID (default, recommended)
# = 2: flush to OS cache each commit, disk flush every second (faster, less safe)
# = 0: flush every second only (not recommended for production)

sync_binlog = 1  # Sync binary log on every commit (replication safety)
```

**Trade-off:** `innodb_flush_log_at_trx_commit = 2` improves write throughput but may lose ~1 second of transactions on OS crash.

## Distributed Transactions (XA)

MySQL supports XA transactions for two-phase commit across resources:

```sql
XA START 'xaid1';
UPDATE accounts SET balance = balance - 100 WHERE id = 1;
XA END 'xaid1';
XA PREPARE 'xaid1';
XA COMMIT 'xaid1';
```

Rarely used directly — application-level sagas or outbox patterns are more common.

## Production Guidelines

1. **Use InnoDB exclusively** — MyISAM has table-level locks, no transactions
2. **Keep transactions short** — long transactions hold locks and block undo purge
3. **Implement deadlock retry** — catch error 1213, exponential backoff, retry
4. **Match isolation level to workload** — REPEATABLE READ for consistency; READ COMMITTED for high-write concurrency
5. **Never mix storage engines** in a single transaction
6. **Set `lock_wait_timeout`** to fail fast instead of blocking indefinitely:

```sql
SET SESSION innodb_lock_wait_timeout = 10;  -- seconds
```

## Edge Cases

- **DDL is not transactional in MySQL** — `ALTER TABLE` commits any open transaction and causes implicit commit
- **`TRUNCATE` is DDL** — cannot roll back (unlike `DELETE FROM`)
- **Implicit commits:** `START TRANSACTION` after errors, most DDL, and some admin statements
- **Consistent reads vs locking reads:** Regular `SELECT` in REPEATABLE READ uses MVCC snapshot; `FOR UPDATE` breaks snapshot for locked rows
- **Metadata locks:** `ALTER TABLE` acquires metadata locks that block all access to the table — use online DDL or `gh-ost`

```sql
-- Check metadata locks
SELECT * FROM performance_schema.metadata_locks
WHERE OBJECT_SCHEMA = 'app_production';
```

Transactions are the foundation of data integrity. Pair correct isolation levels with proper indexing to minimize lock contention.
