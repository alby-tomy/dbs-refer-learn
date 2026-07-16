---
title: "MongoDB Replication"
description: "Replica set architecture, elections, read preferences, oplog, and high availability patterns."
difficulty: intermediate
tags: ["mongodb", "replication"]
order: 7
---

# MongoDB Replication

MongoDB replication provides high availability, data redundancy, and read scaling through **replica sets** — groups of `mongod` instances that maintain copies of the same data.

## Replica Set Architecture

```
                    ┌─────────────┐
                    │   Primary   │  ← All writes
                    │  (mongod)   │
                    └──────┬──────┘
                           │ oplog replication
              ┌────────────┼────────────┐
              ▼            ▼            ▼
        ┌──────────┐ ┌──────────┐ ┌──────────┐
        │Secondary │ │Secondary │ │ Arbiter  │
        │ (mongod) │ │ (mongod) │ │ (mongod) │
        └──────────┘ └──────────┘ └──────────┘
              ↑            ↑
         Read scaling   Automatic failover
```

| Member Type | Role |
|-------------|------|
| **Primary** | Receives all writes, records changes in oplog |
| **Secondary** | Replicates oplog, can serve reads |
| **Arbiter** | Participates in elections only (no data) |
| **Hidden** | Secondary not visible to application (backups, analytics) |
| **Delayed** | Secondary lagging by N seconds (point-in-time recovery) |

## Replica Set Configuration

```javascript
// Initialize a 3-member replica set
rs.initiate({
  _id: "rs0",
  members: [
    { _id: 0, host: "mongo1.example.com:27017", priority: 2 },
    { _id: 1, host: "mongo2.example.com:27017", priority: 1 },
    { _id: 2, host: "mongo3.example.com:27017", priority: 1 }
  ]
})

// Check status
rs.status()
rs.conf()

// Add a delayed member (1-hour lag for recovery)
rs.add({ host: "mongo-delayed:27017", priority: 0, hidden: true, slaveDelay: 3600 })
```

## Oplog (Operations Log)

The oplog is a capped collection (`local.oplog.rs`) recording all write operations on the primary. Secondaries tail the oplog to replicate changes.

```javascript
// Check oplog window (how far back you can recover)
use local
db.oplog.rs.stats().maxSize
db.oplog.rs.find().sort({ $natural: -1 }).limit(1)

// Oplog retention depends on size and write volume
// Aim for 24-72 hours of oplog history in production
```

## Read Preferences

```javascript
// Connection string with read preference
mongodb://mongo1,mongo2,mongo3/mydb?replicaSet=rs0&readPreference=secondaryPreferred

// In shell
db.getMongo().setReadPref("secondaryPreferred", [{ dc: "us-east" }])

// Read preference modes:
// primary          — default, all reads from primary
// primaryPreferred — primary if available, else secondary
// secondary        — only secondaries (may return stale data)
// secondaryPreferred — secondary if available, else primary
// nearest          — lowest network latency member
```

## Write Concern

```javascript
// Acknowledge after majority of members persist the write
db.orders.insertOne(
  { customerId: "c-1", total: 99.99 },
  { writeConcern: { w: "majority", wtimeout: 5000, j: true } }
)

// w: 1        — acknowledged by primary only
// w: "majority" — acknowledged by majority of voting members
// j: true     — journaled to disk before acknowledgment
```

## Elections and Failover

When the primary becomes unreachable, secondaries hold an election. The member with the highest priority (that is most up-to-date) becomes the new primary. Typical failover takes 10-30 seconds.

```javascript
// Force step down (maintenance)
rs.stepDown(60)

// Freeze a member from becoming primary
cfg = rs.conf()
cfg.members[1].priority = 0
rs.reconfig(cfg)
```

## When to Use Replica Sets

- **All production deployments** — minimum three data-bearing members (or two + arbiter for dev).
- **Read scaling** — route analytics/reporting queries to secondaries.
- **Geographic distribution** — members in multiple regions for disaster recovery.
- **Backup** — snapshot secondaries without impacting primary performance.

## Production Tips

1. **Use odd number of voting members** — prevents split-brain during network partitions.
2. **Deploy across availability zones** — spread members across AZs within a region.
3. **Set appropriate election priorities** — control which member becomes primary.
4. **Monitor replication lag** — `rs.printSecondaryReplicationInfo()` or `replSetGetStatus`.
5. **Size oplog adequately** — at least 24 hours of history for maintenance windows.
6. **Use hidden/delayed members** for backups and point-in-time recovery.
7. **Never use arbiters in production with data** — prefer three full data-bearing nodes.
8. **Test failover regularly** — verify application reconnection and election behavior.

```javascript
// Check replication lag
rs.printSecondaryReplicationInfo()

// Output shows:
// source: mongo1:27017
//   syncedTo: ...
//   lag: 0 secs
```

## Read Concern Levels

```javascript
// local        — return latest data (may be rolled back)
// available    — no guarantee (sharded clusters)
// majority     — data acknowledged by majority (no rollback)
// linearizable — strongest guarantee (single document, primary only)
// snapshot     — consistent snapshot for transactions

db.collection.find().readConcern("majority")
```

## Connection String Best Practices

```
mongodb+srv://user:pass@cluster0.example.mongodb.net/mydb?retryWrites=true&w=majority&appName=myApp
```

- Use `retryWrites=true` for automatic retry of transient write failures.
- Use `w=majority` for durability.
- List all members or use SRV records for automatic discovery.

## Backup Strategies

| Method | Description |
|--------|-------------|
| `mongodump` | Logical backup from secondary |
| Filesystem snapshot | Block-level snapshot of data directory |
| Cloud Backup (Atlas) | Continuous cloud-native backup with point-in-time restore |
| Oplog replay | Combine snapshot + oplog for point-in-time recovery |
