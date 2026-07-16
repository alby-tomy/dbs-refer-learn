---
title: "MongoDB Sharding"
description: "Sharded cluster architecture, shard keys, chunk management, and horizontal scaling strategies."
difficulty: advanced
tags: ["mongodb", "sharding"]
order: 8
---

# MongoDB Sharding

Sharding distributes data across multiple servers (shards) to support datasets and throughput beyond a single machine. MongoDB's sharding is range-based or hash-based, managed automatically by the cluster.

## Architecture

```
         Application
              │
              ▼
      ┌───────────────┐
      │  mongos (s)   │  ← Query router
      └───────┬───────┘
              │
      ┌───────┴───────┐
      │   Config      │  ← Metadata (chunk ranges, shard mapping)
      │   Servers     │
      └───────┬───────┘
              │
    ┌─────────┼─────────┐
    ▼         ▼         ▼
┌───────┐ ┌───────┐ ┌───────┐
│Shard 0│ │Shard 1│ │Shard 2│  ← Each shard is a replica set
│ (rs)  │ │ (rs)  │ │ (rs)  │
└───────┘ └───────┘ └───────┘
```

| Component | Role |
|-----------|------|
| **Shard** | Replica set holding a subset of data |
| **mongos** | Routes queries to correct shard(s) |
| **Config servers** | Store cluster metadata and chunk ranges |

## Enabling Sharding

```javascript
// Connect to mongos
sh.enableSharding("analytics")

// Shard a collection with a shard key
sh.shardCollection(
  "analytics.events",
  { tenantId: 1, timestamp: 1 }  // compound shard key
)

// Check sharding status
sh.status()

// Check chunk distribution
use config
db.chunks.find({ ns: "analytics.events" }).pretty()
```

## Shard Key Selection

The shard key is **immutable** after sharding — choose carefully.

### Hashed Shard Key
Even distribution, good for point lookups, poor for range queries.

```javascript
sh.shardCollection("shop.products", { _id: "hashed" })
```

### Range Shard Key
Supports range queries, risk of hotspot if key is monotonic.

```javascript
// BAD: monotonically increasing _id causes all writes to one shard
sh.shardCollection("shop.orders", { _id: 1 })

// BETTER: compound key with high-cardinality prefix
sh.shardCollection("shop.orders", { customerId: 1, createdAt: 1 })
```

### Zone Sharding
Pin data to specific shards by geographic or tenant boundaries.

```javascript
sh.addShardToZone("shard-us-east", "US-EAST")
sh.addShardToZone("shard-eu-west", "EU-WEST")

sh.updateZoneKeyRange(
  "shop.customers",
  { region: "US-EAST", customerId: MinKey },
  { region: "US-EAST", customerId: MaxKey },
  "US-EAST"
)
```

## Query Routing

```javascript
// Targeted query — hits single shard (efficient)
db.events.find({ tenantId: "tenant-42", timestamp: { $gte: ISODate("2025-07-01") } })

// Scatter-gather — hits all shards (expensive)
db.events.find({ eventType: "click" })

// Check query targeting
db.events.find({ tenantId: "tenant-42" }).explain("executionStats")
// Look for: shards: [{ shardName: "shard-1" }] vs all shards
```

## Chunk Management

Data is divided into chunks (default 128 MB). The balancer migrates chunks between shards to maintain even distribution.

```javascript
// Check balancer status
sh.getBalancerState()
sh.isBalancerRunning()

// Configure chunk size
use config
db.settings.updateOne(
  { _id: "chunksize" },
  { $set: { value: 64 } },
  { upsert: true }
)

// Disable balancer for maintenance
sh.stopBalancer()
// ... perform maintenance ...
sh.startBalancer()
```

## When to Shard

| Indicator | Action |
|-----------|--------|
| Working set exceeds RAM | Shard or add RAM |
| Write throughput exceeds single primary | Shard |
| Storage exceeds single server capacity | Shard |
| Dataset < 200 GB and fits in RAM | Replica set may suffice |
| Predictable growth | Plan shard key before sharding |

**Rule of thumb:** Do not shard prematurely. A well-configured replica set handles terabytes if the working set fits in memory.

## Production Tips

1. **Choose shard key before sharding** — it cannot be changed without collection re-creation.
2. **Include high-cardinality field first** in compound shard keys to avoid hotspots.
3. **Avoid monotonically increasing shard keys** (`_id`, timestamps) — causes write hotspots.
4. **Pre-split chunks** for known data distributions to avoid initial imbalance.
5. **Use `refineCollectionShardKey`** (5.0+) to add suffix fields without re-sharding.
6. **Monitor `chunksTotal` and balancer migrations** — frequent migrations indicate poor key choice.
7. **Deploy config servers as a replica set** (CSRS) — three config server members.
8. **Run multiple mongos instances** behind a load balancer for high availability.

```javascript
// Pre-split chunks for tenant-based sharding
sh.splitAt("analytics.events", { tenantId: "tenant-100", timestamp: MinKey })
sh.splitAt("analytics.events", { tenantId: "tenant-200", timestamp: MinKey })
```

## Resharding (5.0+)

Change the shard key without downtime using the resharding operation.

```javascript
db.adminCommand({
  reshardCollection: "shop.orders",
  key: { region: 1, orderId: 1 }
})
```

## Performance Monitoring

```javascript
// Shard-specific stats
db.events.aggregate([{ $collStats: { storageStats: {} } }])

// Current operations across shards
db.currentOp({ "shard": { $exists: true } })
```

## Common Shard Key Mistakes

| Mistake | Consequence | Fix |
|---------|-------------|-----|
| Low-cardinality shard key | Uneven chunk distribution | Add high-cardinality prefix |
| Monotonic `_id` as key | Write hotspot on one shard | Use hashed `_id` or compound key |
| Shard key not in queries | Scatter-gather on every query | Include shard key in query filters |
| Sharding too early | Operational complexity without benefit | Scale vertically first |
