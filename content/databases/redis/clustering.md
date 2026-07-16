---
title: "Redis Clustering"
description: "Redis Cluster architecture, hash slots, sharding, Sentinel failover, and scaling strategies."
difficulty: advanced
tags: ["redis", "clustering"]
order: 6
---

# Redis Clustering

Redis offers two clustering mechanisms: **Redis Sentinel** for high availability of standalone/replica deployments, and **Redis Cluster** for horizontal data sharding across multiple nodes.

## Redis Sentinel (High Availability)

Sentinel monitors primary and replica instances, performs automatic failover, and acts as a configuration provider for clients.

```
┌──────────┐  ┌──────────┐  ┌──────────┐
│Sentinel 1│  │Sentinel 2│  │Sentinel 3│  ← Monitor & elect
└────┬─────┘  └────┬─────┘  └────┬─────┘
     │              │              │
     ▼              ▼              ▼
┌──────────┐  ┌──────────┐
│ Primary  │→ │ Replica  │  ← Data replication
└──────────┘  └──────────┘
```

### Sentinel Configuration

```conf
# sentinel.conf
port 26379
sentinel monitor mymaster 127.0.0.1 6379 2
sentinel down-after-milliseconds mymaster 5000
sentinel failover-timeout mymaster 60000
sentinel parallel-syncs mymaster 1
```

```redis
# Sentinel CLI
redis-cli -p 26379
SENTINEL masters
SENTINEL replicas mymaster
SENTINEL get-master-addr-by-name mymaster
SENTINEL failover mymaster
```

## Redis Cluster (Sharding)

Redis Cluster partitions data across 16,384 hash slots distributed among master nodes. Each master can have replicas for HA.

```
┌─────────────┐  ┌─────────────┐  ┌─────────────┐
│ Master 1    │  │ Master 2    │  │ Master 3    │
│ Slots 0-5460│  │ Slots 5461- │  │ Slots 10923-│
│             │  │ 10922       │  │ 16383       │
├─────────────┤  ├─────────────┤  ├─────────────┤
│ Replica 1   │  │ Replica 2   │  │ Replica 3   │
└─────────────┘  └─────────────┘  └─────────────┘
```

### Creating a Cluster

```bash
# Create 6 nodes (3 masters + 3 replicas)
redis-cli --cluster create \
  127.0.0.1:7000 127.0.0.1:7001 127.0.0.1:7002 \
  127.0.0.1:7003 127.0.0.1:7004 127.0.0.1:7005 \
  --cluster-replicas 1
```

```redis
# Cluster commands
CLUSTER INFO
CLUSTER NODES
CLUSTER SLOTS
CLUSTER KEYSLOT mykey
CLUSTER GETKEYSINSLOT 1234 10
```

## Hash Slots and Key Distribution

Keys are mapped to slots via `CRC16(key) mod 16384`.

```redis
# Check which slot a key belongs to
CLUSTER KEYSLOT user:1001
# (integer) 12539

# Hash tags — force keys to same slot
CLUSTER KEYSLOT {user:1001}:profile
CLUSTER KEYSLOT {user:1001}:sessions
# Both map to same slot due to {user:1001} tag
```

## Multi-Key Operations in Cluster

Operations touching multiple keys require all keys to be in the same slot.

```redis
# These work (same hash tag):
MGET {user:1001}:name {user:1001}:email
MULTI
  HSET {order:42}:items sku "ABC" qty 2
  HSET {order:42}:meta status "pending"
EXEC

# This fails (different slots):
MGET user:1001 user:1002
# CROSSSLOT error
```

## Cluster Failover

When a master fails, replicas promote automatically if a majority of masters agree.

```redis
# Manual failover (planned maintenance)
CLUSTER FAILOVER

# Check cluster health
CLUSTER INFO
# cluster_state:ok
# cluster_slots_assigned:16384
# cluster_known_nodes:6
```

## Resharding

Move slots between nodes to rebalance data.

```bash
# Move slots 0-1000 from node A to node B
redis-cli --cluster reshard 127.0.0.1:7000 \
  --cluster-from <source-node-id> \
  --cluster-to <target-node-id> \
  --cluster-slots 1001
```

## When to Use Each

| Scenario | Solution |
|----------|----------|
| HA for single dataset (< RAM) | Sentinel + Primary/Replica |
| Dataset exceeds single server RAM | Redis Cluster |
| Read scaling | Add replicas (Sentinel or Cluster) |
| Multi-region | Active-active with CRDT (Redis Enterprise) or regional clusters |
| Development/testing | Standalone (no clustering) |

## Production Tips

1. **Minimum 3 Sentinel instances** — prevents split-brain during failover decisions.
2. **Minimum 3 master nodes in Cluster** — quorum for failover decisions.
3. **Use hash tags** for related keys that need multi-key operations.
4. **Use cluster-aware clients** — `ioredis`, `lettuce`, `redis-py` with cluster support handle MOVED/ASK redirects.
5. **Monitor slot coverage** — all 16,384 slots must be assigned (`cluster_slots_assigned:16384`).
6. **Plan for resharding** — adding nodes requires slot migration; plan during low traffic.
7. **Set `cluster-require-full-coverage no`** only if you understand the risk of partial data unavailability.
8. **Replicas are not read scaling in Cluster by default** — use `READONLY` command on replicas.

```redis
# Read from replica in cluster
READONLY
GET user:1001
```

## Client Configuration

```javascript
const Redis = require("ioredis");

const cluster = new Redis.Cluster([
  { host: "10.0.0.1", port: 7000 },
  { host: "10.0.0.2", port: 7001 },
  { host: "10.0.0.3", port: 7002 },
], {
  redisOptions: { password: process.env.REDIS_PASSWORD },
  scaleReads: "slave",
});
```

## Limitations

- Multi-key transactions limited to same slot (use hash tags).
- Lua scripts must access keys in the same slot.
- Cluster supports only database `db 0`.
