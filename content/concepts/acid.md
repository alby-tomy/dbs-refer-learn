---
title: "ACID Properties"
description: "Deep dive into Atomicity, Consistency, Isolation, and Durability — the guarantees that make relational databases trustworthy in production."
difficulty: intermediate
tags: ["acid", "transactions", "reliability", "fundamentals"]
order: 1
---

# ACID Properties

ACID is the acronym that describes the four core guarantees most relational database management systems (RDBMS) provide for transactions. Understanding ACID is essential for building applications that handle money, inventory, user accounts, and any data where partial or inconsistent updates would cause real harm.

## Why ACID Matters

Consider transferring $500 from Account A to Account B. Without atomicity, you might debit A but fail before crediting B — money vanishes. Without isolation, two concurrent transfers might read stale balances and overdraw an account. Without durability, a crash after "success" could lose the transfer entirely.

ACID is not a single switch you flip on or off. Each property has nuances, trade-offs, and database-specific implementations. Production engineers must know where guarantees hold and where application logic must compensate.

## Atomicity

**Definition:** A transaction is an all-or-nothing unit of work. Either every statement in the transaction commits, or none of them do.

### How It Works

When you `BEGIN` a transaction and execute multiple statements, the database tracks changes in a transaction log or undo buffer. On `COMMIT`, changes become permanent. On `ROLLBACK` (explicit or due to error), all changes within that transaction are reversed.

```sql
BEGIN;

UPDATE accounts SET balance = balance - 500 WHERE id = 1;
UPDATE accounts SET balance = balance + 500 WHERE id = 2;

-- If either statement fails, ROLLBACK undoes both
COMMIT;
```

### Real-World Use Cases

| Scenario | Why Atomicity Matters |
|----------|----------------------|
| E-commerce checkout | Order row, inventory decrement, and payment must all succeed or fail together |
| User registration | Create user, profile, and default settings as one unit |
| Payroll batch | Thousands of salary credits must not leave half the company paid |

### Production Considerations

- **Implicit transactions:** Some databases auto-commit each statement unless wrapped in `BEGIN`. ORMs may hide this — verify your framework's default behavior.
- **Savepoints:** Nested partial rollbacks (`SAVEPOINT sp1`) allow finer control without abandoning the entire transaction.
- **Distributed atomicity:** ACID atomicity applies within a single database. Cross-service operations require Saga or 2PC patterns.

### Testing Atomicity in Production

```sql
-- Simulate failure mid-transaction in staging
BEGIN;
UPDATE accounts SET balance = balance - 100 WHERE id = 1;
-- Kill connection here (pg_terminate_backend or kill -9)
-- Verify: balance unchanged on id=1 after reconnect
```

### Edge Cases

- **DDL in transactions:** PostgreSQL allows transactional DDL; MySQL historically did not (InnoDB now supports some DDL transactionally). Mixing DDL and DML in one transaction can behave differently across engines.
- **Side effects outside the DB:** Sending an email or publishing to Kafka inside a transaction does not roll back if the transaction fails. Keep side effects after commit or use outbox patterns.

## Consistency

**Definition:** A transaction brings the database from one valid state to another, respecting all defined rules — constraints, triggers, foreign keys, and application invariants.

### Database-Enforced Consistency

```sql
CREATE TABLE orders (
    id          SERIAL PRIMARY KEY,
    total_cents INTEGER NOT NULL CHECK (total_cents >= 0),
    user_id     INTEGER NOT NULL REFERENCES users(id)
);

-- This transaction fails — consistency is preserved
BEGIN;
INSERT INTO orders (total_cents, user_id) VALUES (-100, 42);
COMMIT;  -- rolls back due to CHECK violation
```

### Application-Level Consistency

Not every business rule fits in the schema. "A user cannot have more than 3 active subscriptions" might require application logic or deferred constraints.

| Layer | Examples |
|-------|----------|
| Schema | `NOT NULL`, `UNIQUE`, `FOREIGN KEY`, `CHECK` |
| Triggers | Audit logs, derived column updates |
| Application | Complex pricing rules, authorization checks |

### Production Considerations

- **Eventual consistency elsewhere:** Microservices with separate databases cannot rely on cross-DB foreign keys. You enforce consistency via sagas, idempotency keys, and reconciliation jobs.
- **Read-your-writes:** Consistency from the application's perspective may require reading from the primary, not a replica lagging behind.

## Isolation

**Definition:** Concurrent transactions execute as if they ran sequentially, without interfering with each other's intermediate states.

### Phenomena Isolation Prevents

| Phenomenon | Description | Risk |
|------------|-------------|------|
| Dirty read | Read uncommitted data from another transaction | Decisions based on data that may roll back |
| Non-repeatable read | Same query returns different rows within a transaction | Inconsistent reports mid-transaction |
| Phantom read | New rows appear that match a prior query's criteria | Range scans see shifting data |
| Write skew | Two transactions read overlapping data and write disjoint rows | Invariant violated (e.g., two on-call engineers both think they're alone) |

### Isolation Levels (SQL Standard)

```sql
-- PostgreSQL example
BEGIN TRANSACTION ISOLATION LEVEL REPEATABLE READ;
SELECT balance FROM accounts WHERE id = 1;  -- 1000
-- Another session updates balance to 500 and commits
SELECT balance FROM accounts WHERE id = 1;  -- still 1000 (repeatable)
COMMIT;
```

| Level | Dirty Read | Non-Repeatable | Phantom |
|-------|------------|----------------|---------|
| READ UNCOMMITTED | Possible | Possible | Possible |
| READ COMMITTED | No | Possible | Possible |
| REPEATABLE READ | No | No | Possible* |
| SERIALIZABLE | No | No | No |

*PostgreSQL's REPEATABLE READ also prevents phantoms via MVCC snapshot isolation.

### Real-World Use Cases

- **READ COMMITTED:** Default for most OLTP workloads (PostgreSQL, SQL Server). Good balance of concurrency and correctness.
- **SERIALIZABLE:** Financial reconciliation, seat booking systems where overbooking is unacceptable.
- **READ UNCOMMITTED:** Rarely used; analytics on approximate data where dirty reads are tolerable.

### Production Considerations

- Higher isolation = more locking or serialization conflicts = lower throughput.
- **Retry logic:** `SERIALIZABLE` and optimistic concurrency often require application-level retry on serialization failure (`40001` in PostgreSQL).
- ORMs may not expose isolation level configuration — set it explicitly for critical paths.

## Durability

**Definition:** Once a transaction commits, its effects survive crashes, power loss, and restarts.

### How Durability Is Achieved

1. **Write-Ahead Logging (WAL):** Changes are written to a durable log before in-memory pages are updated.
2. **fsync:** The OS flushes log buffers to disk. `synchronous_commit` settings trade durability for speed.
3. **Replication:** Standby nodes receive WAL streams for redundancy (durability across machines, not just crashes).

```sql
-- PostgreSQL: trade durability for speed (last few ms of commits may be lost on crash)
SET synchronous_commit = OFF;  -- use only when explicitly acceptable

-- Default: wait for WAL flush to disk
SET synchronous_commit = ON;
```

### Real-World Use Cases

- Payment processors require `synchronous_commit = ON` and replicated storage.
- High-throughput logging pipelines may batch commits with controlled risk acceptance.

### Production Considerations

| Setting | Durability | Performance |
|---------|------------|-------------|
| `synchronous_commit = ON` | Full | Slower commits |
| `synchronous_commit = OFF` | Last ~few hundred ms at risk | Faster |
| Async replication | Primary durable; replica may lag | Fast writes, RPO > 0 on primary failure |

### Edge Cases

- **Battery-backed RAID cache:** Hardware can lie about fsync unless caches are protected. Cloud providers usually handle this; on-premise requires verification.
- **"Committed" but not replicated:** If the primary dies before async replica catches up, committed data can be lost. Define RPO (Recovery Point Objective) accordingly.

## ACID vs. BASE (Brief Comparison)

Distributed NoSQL systems often prioritize **BASE** (Basically Available, Soft state, Eventual consistency) over strict ACID for horizontal scale.

| ACID (RDBMS) | BASE (many NoSQL) |
|--------------|-------------------|
| Strong per-transaction guarantees | Availability and partition tolerance |
| Vertical + limited horizontal scale | Massive horizontal scale |
| Complex joins, constraints | Denormalized, application-enforced rules |

Many modern systems blend both: PostgreSQL with read replicas, CockroachDB with distributed ACID, DynamoDB with optional transactions.

## Practical Checklist for Engineers

1. **Wrap multi-step mutations in transactions** — never assume auto-commit behavior.
2. **Define constraints in the schema** — don't rely solely on application validation.
3. **Choose isolation level per use case** — don't default to SERIALIZABLE everywhere.
4. **Understand your durability settings** — especially with async replication.
5. **Test failure scenarios** — kill the process mid-transaction, verify no partial state.
6. **Document invariants** — which rules are DB-enforced vs. application-enforced.

## Summary

ACID is the foundation of trustworthy data storage in relational systems. Atomicity ensures all-or-nothing execution. Consistency preserves valid states. Isolation manages concurrency. Durability survives failures. Mastering these properties — and knowing where they end — is what separates prototype code from production-grade database engineering.
