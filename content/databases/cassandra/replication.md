---
title: "Cassandra Replication"
description: "Ring topology, replication strategies, multi-datacenter setups, hinted handoff, and repair."
difficulty: advanced
tags: ["cassandra", "replication"]
order: 6
---

# Cassandra Replication

Cassandra replicates data across nodes for durability and availability. Understanding the token ring, replication strategies, and repair is essential for healthy multi-node clusters.

## Ring Topology

Each node owns one or more **token ranges**. Partition keys are hashed (Murmur3) to a token; the primary replica is the node owning that token range. Additional replicas are placed according to the replication strategy.

```
Token ring:  [N1]──[N2]──[N3]──[N4]──[N5]──[N6]
RF=3:        primary + next 2 nodes clockwise (SimpleStrategy)
```

```bash
nodetool ring
nodetool status
nodetool describering ecommerce
```

## Replication Strategies

### SimpleStrategy

```sql
CREATE KEYSPACE demo
WITH replication = {
  'class': 'SimpleStrategy',
  'replication_factor': 3
};
```

Places replicas on consecutive ring nodes. **Not for multi-DC production.**

### NetworkTopologyStrategy

```sql
CREATE KEYSPACE ecommerce
WITH replication = {
  'class': 'NetworkTopologyStrategy',
  'dc1': 3,
  'dc2': 3
};
```

Places replicas within each datacenter using rack awareness (when snitches provide rack info), improving fault isolation.

| Setting | Guidance |
|---------|----------|
| RF per DC | Typically 3 |
| Racks | Spread replicas across racks |
| Snitch | `GossipingPropertyFileSnitch` or cloud snitch |

## Multi-Datacenter Design

```
DC1 (us-east): RF=3     DC2 (eu-west): RF=3
    ↕ async replication via Cassandra streaming / gossip
Clients use LOCAL_QUORUM for local low latency
```

```sql
-- Expand keyspace to a new DC
ALTER KEYSPACE ecommerce
WITH replication = {
  'class': 'NetworkTopologyStrategy',
  'us-east': 3,
  'eu-west': 3
};

-- Then rebuild nodes in the new DC
-- nodetool rebuild us-east
```

## Snitches

Snitches tell Cassandra about topology (DC and rack).

| Snitch | Use |
|--------|-----|
| `SimpleSnitch` | Single DC / dev only |
| `GossipingPropertyFileSnitch` | Most on-prem multi-DC |
| `Ec2Snitch` / `Ec2MultiRegionSnitch` | AWS |
| `GoogleCloudSnitch` | GCP |

```properties
# cassandra-rackdc.properties
dc=dc1
rack=rack1
```

## Hinted Handoff

If a replica is down, the coordinator may store a **hint** and replay it when the node recovers. Hints help short outages but are not a substitute for repair.

```yaml
# cassandra.yaml (concepts)
hinted_handoff_enabled: true
max_hint_window_in_ms: 10800000  # 3 hours
```

## Repair

Anti-entropy **repair** compares replica data and streams missing ranges.

```bash
# Incremental repair (preferred on modern versions)
nodetool repair -pr ecommerce

# Full repair (heavier)
nodetool repair ecommerce

# Status
nodetool repair_admin list
```

| Type | Notes |
|------|-------|
| **Incremental** | Marks repaired SSTables; lower overhead when routine |
| **Full** | Compares all data; use carefully on large clusters |
| **Subrange** | Target specific tokens for large tables |

## Production Tips

1. **Always use `NetworkTopologyStrategy`** in production.
2. **RF ≥ 3 per DC** for meaningful quorum availability.
3. **Schedule regular repairs** — consistency drifts without them.
4. **Configure snitches correctly before adding nodes** — wrong topology causes bad placement.
5. **Use `nodetool rebuild`** when adding a datacenter, not only repair.
6. **Monitor pending hints and streaming sessions** during outages and expansions.
7. **Keep seed nodes stable** — they bootstrap gossip for new nodes.

```bash
# Streaming / compaction health during replication work
nodetool netstats
nodetool compactionstats
nodetool tpstats
```

## Common Pitfalls

| Pitfall | Impact | Fix |
|---------|--------|-----|
| SimpleStrategy in multi-DC | Uneven / unsafe placement | Switch to NTS |
| Skipping repair for months | Silent data divergence | Incremental repair cadence |
| RF=2 with QUORUM | Fragile availability | RF=3 |
| Adding DC without rebuild | Empty / incomplete replicas | `nodetool rebuild` |
| Changing snitch carelessly | Misplaced replicas | Plan topology changes |
