---
title: "PostgreSQL Transactions"
description: "MVCC, isolation levels, deadlocks, and advisory locks for correct concurrent data access."
difficulty: advanced
tags: ["postgresql", "transactions"]
order: 4
---

# PostgreSQL Transactions

PostgreSQL provides full ACID transactions through MVCC, allowing high read concurrency without read locks. Understanding transaction semantics is essential for building correct multi-user applications.

## ACID and MVCC

| Property | PostgreSQL Implementation |
|----------|--------------------------|
| Atomicity | All statements in a transaction commit or roll back together |
| Consistency | Constraints checked at statement end; deferred constraints at commit |
| Isolation | MVCC snapshots; configurable isolation levels |
| Durability | WAL flushed to disk on commit (`synchronous_commit`) |

**MVCC (Multi-Version Concurrency Control):** Each transaction sees a snapshot of the database as of its start. Updates create new row versions; old versions remain until vacuumed. Readers never block writers; writers never block readers.

```sql
-- Basic transaction
BEGIN;
UPDATE accounts SET balance = balance - 100 WHERE id = 1;
UPDATE accounts SET balance = balance + 100 WHERE id = 2;
COMMIT;

-- Rollback on error
BEGIN;
UPDATE inventory SET quantity = quantity - 1 WHERE product_id = 99;
-- application detects insufficient stock
ROLLBACK;
```

## Isolation Levels

PostgreSQL supports three isolation levels (READ UNCOMMITTED behaves as READ COMMITTED):

```sql
BEGIN ISOLATION LEVEL READ COMMITTED;   -- default
BEGIN ISOLATION LEVEL REPEATABLE READ;
BEGIN ISOLATION LEVEL SERIALIZABLE;
```

### READ COMMITTED (Default)

Each statement sees a fresh snapshot. Another transaction's committed changes are visible to subsequent statements in the same transaction.

```sql
-- Session A                    -- Session B
BEGIN;                          BEGIN;
SELECT balance FROM accounts
WHERE id = 1;  -- returns 500
                                UPDATE accounts SET balance = 400 WHERE id = 1;
                                COMMIT;
SELECT balance FROM accounts
WHERE id = 1;  -- returns 400 (non-repeatable read)
COMMIT;
```

**Anomaly prevented:** Dirty reads. **Possible:** Non-repeatable reads, phantom reads.

### REPEATABLE READ

Snapshot taken at transaction start. All reads see the same data. PostgreSQL also prevents phantom reads at this level (stricter than SQL standard minimum).

```sql
-- Session A                         -- Session B
BEGIN ISOLATION LEVEL REPEATABLE READ;
SELECT COUNT(*) FROM orders
WHERE status = 'pending';  -- 10
                                     INSERT INTO orders (status) VALUES ('pending');
                                     COMMIT;
SELECT COUNT(*) FROM orders
WHERE status = 'pending';  -- still 10
COMMIT;
```

**Serialization failure:** Concurrent updates to the same row may cause:

```
ERROR: could not serialize access due to concurrent update
```

Application must retry the transaction.

### SERIALIZABLE

Strictest level. Uses SSI (Serializable Snapshot Isolation) to detect read/write dependencies. Highest correctness, highest conflict rate.

```sql
BEGIN ISOLATION LEVEL SERIALIZABLE;
-- complex read-then-write logic
COMMIT;  -- may fail with serialization_error — retry required
```

**Production tip:** Use READ COMMITTED for most OLTP. Use SERIALIZABLE only when correctness demands it (financial invariants, inventory) and implement retry logic.

## Savepoints

```sql
BEGIN;
UPDATE accounts SET balance = balance - 100 WHERE id = 1;
SAVEPOINT transfer_step;
UPDATE accounts SET balance = balance + 100 WHERE id = 999;  -- invalid account
ROLLBACK TO SAVEPOINT transfer_step;
UPDATE accounts SET balance = balance + 100 WHERE id = 2;
COMMIT;
```

Savepoints add overhead. Use for partial rollback within batch operations, not as a general error-handling mechanism.

## Deadlocks

Deadlocks occur when transactions lock resources in conflicting order:

```sql
-- Session A                    -- Session B
BEGIN;                          BEGIN;
UPDATE accounts SET balance = balance - 1
WHERE id = 1;  -- locks row 1
                                UPDATE accounts SET balance = balance - 1
                                WHERE id = 2;  -- locks row 2
UPDATE accounts SET balance = balance - 1
WHERE id = 2;  -- waits for B
                                UPDATE accounts SET balance = balance - 1
                                WHERE id = 1;  -- deadlock!
```

PostgreSQL detects deadlocks automatically (~1 second) and aborts one transaction:

```
ERROR: deadlock detected
DETAIL: Process 12345 waits for ShareLock on transaction 67890...
```

**Prevention strategies:**
1. Lock rows in consistent order (always `id ASC`).
2. Keep transactions short.
3. Use `SELECT ... FOR UPDATE` early to acquire locks upfront.

```sql
BEGIN;
SELECT * FROM accounts WHERE id IN (1, 2) ORDER BY id FOR UPDATE;
-- now safe to update in any order
UPDATE accounts SET balance = balance - 100 WHERE id = 1;
UPDATE accounts SET balance = balance + 100 WHERE id = 2;
COMMIT;
```

## Row-Level Locking Modes

```sql
SELECT * FROM orders WHERE id = 1 FOR UPDATE;           -- exclusive, waits
SELECT * FROM orders WHERE id = 1 FOR UPDATE NOWAIT;  -- fail immediately if locked
SELECT * FROM orders WHERE id = 1 FOR UPDATE SKIP LOCKED;  -- skip locked rows

SELECT * FROM orders WHERE id = 1 FOR SHARE;          -- shared lock (others can read, not write)
```

`FOR UPDATE SKIP LOCKED` is the pattern for job queues:

```sql
UPDATE jobs
SET status = 'processing', worker_id = $1
WHERE id = (
    SELECT id FROM jobs
    WHERE status = 'pending'
    ORDER BY created_at
    FOR UPDATE SKIP LOCKED
    LIMIT 1
)
RETURNING *;
```

## Advisory Locks

Application-level locks using 64-bit integers or two 32-bit keys — no table row required:

```sql
-- Session-level lock (released on disconnect or explicit unlock)
SELECT pg_advisory_lock(12345);
SELECT pg_advisory_unlock(12345);

-- Transaction-level lock (released on COMMIT/ROLLBACK)
SELECT pg_advisory_xact_lock(12345);

-- Try lock without blocking
SELECT pg_try_advisory_lock(12345);  -- returns true/false

-- Two-key variant (namespace + resource id)
SELECT pg_advisory_xact_lock(1, 42);  -- namespace 1, resource 42
```

**Use cases:**
- Distributed cron job deduplication
- Migrating data while preventing concurrent writes
- Cross-table coordination without locking rows

```sql
-- Ensure only one instance runs a nightly batch
BEGIN;
SELECT pg_advisory_xact_lock(hashtext('nightly_batch'));
-- run batch logic
COMMIT;
```

## Deferred Constraints

```sql
CREATE TABLE tree (
    id INT PRIMARY KEY,
    parent_id INT REFERENCES tree(id) DEFERRABLE INITIALLY DEFERRED
);

BEGIN;
INSERT INTO tree VALUES (1, 2);  -- parent doesn't exist yet
INSERT INTO tree VALUES (2, NULL); -- now valid
COMMIT;  -- constraint checked here
```

## Monitoring Transactions

```sql
-- Long-running transactions (block vacuum, hold back xmin)
SELECT pid, usename, state, xact_start, query
FROM pg_stat_activity
WHERE state != 'idle'
  AND xact_start < NOW() - INTERVAL '5 minutes'
ORDER BY xact_start;

-- Lock waits
SELECT
    blocked.pid AS blocked_pid,
    blocking.pid AS blocking_pid,
    blocked.query AS blocked_query
FROM pg_stat_activity blocked
JOIN pg_locks bl ON bl.pid = blocked.pid AND NOT bl.granted
JOIN pg_locks blk ON blk.locktype = bl.locktype
    AND blk.database IS NOT DISTINCT FROM bl.database
    AND blk.relation IS NOT DISTINCT FROM bl.relation
    AND blk.pid != bl.pid
JOIN pg_stat_activity blocking ON blocking.pid = blk.pid AND blk.granted;
```

## Production Guidelines

1. **Keep transactions short** — long transactions prevent vacuum from reclaiming dead tuples and bloat tables.
2. **Implement retry logic** for serialization failures and deadlocks (exponential backoff).
3. **Never hold transactions open during HTTP calls** — acquire locks, do DB work, commit, then call external services.
4. **Use connection pooling** with transaction mode awareness (PgBouncer transaction pooling breaks session-level advisory locks).
5. **Set `idle_in_transaction_session_timeout`** to kill abandoned transactions:

```sql
ALTER SYSTEM SET idle_in_transaction_session_timeout = '60s';
SELECT pg_reload_conf();
```

## Edge Cases

- **DDL is transactional** in PostgreSQL — `BEGIN; CREATE TABLE ...; ROLLBACK;` undoes the CREATE.
- **`TRUNCATE` cannot run inside a transaction block with other tables** if foreign keys reference it without `CASCADE`.
- **Read-only transactions** can still block vacuum if they hold an old snapshot — monitor `pg_stat_activity.xact_start`.
