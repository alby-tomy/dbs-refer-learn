---
title: "Cassandra Consistency"
description: "Tunable consistency levels, QUORUM, ONE, LOCAL_QUORUM, and consistency vs availability trade-offs."
difficulty: intermediate
tags: ["cassandra", "consistency"]
order: 5
---

# Cassandra Consistency

Cassandra offers **tunable consistency**: each read and write specifies how many replicas must acknowledge the operation. You trade latency and availability against stronger consistency guarantees.

## Consistency Levels

| Level | Meaning |
|-------|---------|
| **ANY** | Write succeeds if any node (including hinted handoff) accepts it |
| **ONE** | One replica acknowledges |
| **TWO / THREE** | Two / three replicas acknowledge |
| **QUORUM** | Majority of replicas across the cluster: `(RF/2)+1` |
| **LOCAL_ONE** | One replica in the local datacenter |
| **LOCAL_QUORUM** | Quorum of replicas in the local datacenter |
| **EACH_QUORUM** | Quorum in every datacenter |
| **ALL** | All replicas must respond |

```sql
-- cqlsh session default
CONSISTENCY LOCAL_QUORUM;

INSERT INTO orders (user_id, order_id, status)
VALUES ('user-42', uuid(), 'pending');

SELECT * FROM orders WHERE user_id = 'user-42';
```

## Strong Consistency Formula

```
R + W > RF  →  strong consistency for a given key
```

| RF | Read | Write | Result |
|----|------|-------|--------|
| 3 | QUORUM (2) | QUORUM (2) | Strong |
| 3 | ONE (1) | ALL (3) | Strong |
| 3 | ONE (1) | ONE (1) | Eventual |
| 3 | LOCAL_QUORUM | LOCAL_QUORUM | Strong within DC |

```python
from cassandra import ConsistencyLevel
from cassandra.query import SimpleStatement

write = SimpleStatement(
    "INSERT INTO sessions (session_id, user_id) VALUES (%s, %s)",
    consistency_level=ConsistencyLevel.LOCAL_QUORUM,
)
read = SimpleStatement(
    "SELECT * FROM sessions WHERE session_id = %s",
    consistency_level=ConsistencyLevel.LOCAL_QUORUM,
)
```

## LOCAL_* Levels for Multi-DC

Prefer local levels to avoid cross-datacenter round trips.

```
Client in DC1
  WRITE LOCAL_QUORUM → replicas in DC1 only
  async replication → DC2
```

| Scenario | Recommended |
|----------|-------------|
| Single DC production | `QUORUM` / `LOCAL_QUORUM` |
| Multi-DC, low latency | `LOCAL_QUORUM` reads/writes |
| Analytics tolerating staleness | `LOCAL_ONE` reads |
| Critical config / inventory | `QUORUM` or LWT |
| Maximum durability | `ALL` (hurts availability) |

## Read Repair and Digests

On reads with consistency > ONE, the coordinator compares digests from replicas and may trigger **read repair** for mismatches. Background **anti-entropy repair** (`nodetool repair`) remains required for long-term consistency.

```bash
# Force digest read behavior via consistency choice
# LOCAL_QUORUM compares multiple local replicas
```

## Lightweight Transactions (LWT)

LWTs provide compare-and-set semantics via Paxos for linearizable updates on a partition.

```sql
INSERT INTO users (user_id, email)
VALUES ('u-1', 'a@example.com')
IF NOT EXISTS;

UPDATE inventory SET qty = 4 WHERE sku = 'ABC' IF qty = 5;
```

Use LWTs sparingly — higher latency and contention under load.

## Production Tips

1. **Default to `LOCAL_QUORUM`** for most multi-DC production workloads.
2. **Match read and write levels** so `R + W > RF` when you need strong consistency.
3. **Avoid `ALL`** for routine traffic — one down replica blocks the operation.
4. **Use `LOCAL_ONE` for latency-sensitive, stale-OK reads** (feeds, caches).
5. **Never mix consistency randomly per call** without documenting the contract.
6. **Monitor read repair and coordinator timeouts** when raising consistency.
7. **Prefer application retries with idempotent writes** over blindly raising to ALL.

## Failure Behavior

| Level | Node down impact |
|-------|------------------|
| ONE | Survives most replica failures |
| LOCAL_QUORUM | Survives minority local replica loss |
| EACH_QUORUM | Fails if any DC lacks quorum |
| ALL | Fails if any replica is unreachable |

## Common Pitfalls

| Pitfall | Impact | Fix |
|---------|--------|-----|
| RF=3 with ONE/ONE | Stale reads common | Raise to QUORUM |
| EACH_QUORUM for UX traffic | Cross-DC outages cascade | LOCAL_QUORUM |
| LWT on hot partitions | Timeouts / contention | Redesign or serialize at app |
| Ignoring repair | Silent divergence | Schedule incremental repair |
| Assuming SQL isolation | Wrong mental model | Document per-query CL |
