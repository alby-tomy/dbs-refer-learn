---
title: "Elasticsearch Cluster Management"
description: "Shards, replicas, node roles, allocation, capacity planning, and cluster operations."
difficulty: advanced
tags: ["elasticsearch", "cluster-management"]
order: 6
---

# Elasticsearch Cluster Management

Healthy Elasticsearch clusters depend on deliberate shard strategy, node roles, and operational discipline. Mis-sized shards and mixed node responsibilities are common causes of instability.

## Shards and Replicas

```http
PUT /logs-2025.07.15
{
  "settings": {
    "number_of_shards": 3,
    "number_of_replicas": 1
  }
}
```

| Concept | Guidance |
|---------|----------|
| **Primary shards** | Fixed at index creation (unless reindex/split) |
| **Replicas** | Adjustable anytime; improve HA and read throughput |
| **Shard size** | Often target ~10–50 GB (workload-dependent) |
| **Shard count** | Avoid oversharding — each shard has overhead |

```
total shards ≈ indexes × (primaries × (1 + replicas))
cluster must have capacity to host all shards
```

## Node Roles

```yaml
# elasticsearch.yml examples
node.roles: [master]
node.roles: [data_hot, data_content]
node.roles: [data_warm]
node.roles: [ingest]
node.roles: [ml]
# coordinating-only: node.roles: []
```

| Role | Responsibility |
|------|----------------|
| **master** | Cluster state, allocation decisions |
| **data_*** | Store shards (hot/warm/cold/frozen tiers) |
| **ingest** | Pipeline preprocessing |
| **coordinating** | Route/scatter-gather searches |
| **ml** | Machine learning jobs |

Dedicated masters (3 odd-count) are recommended for larger production clusters.

## Allocation and Awareness

```http
PUT /_cluster/settings
{
  "persistent": {
    "cluster.routing.allocation.awareness.attributes": "availability_zone",
    "cluster.routing.allocation.disk.watermark.low": "85%",
    "cluster.routing.allocation.disk.watermark.high": "90%",
    "cluster.routing.allocation.disk.watermark.flood_stage": "95%"
  }
}
```

Disk watermarks prevent writes / force relocation when disks fill.

## Capacity Planning Checklist

1. Estimate document rate and average size.
2. Choose primary shard count for target shard size at retention end.
3. Add replicas for HA (often 1 in single region).
4. Size heap ≤ ~50% RAM, typically ≤ 32 GB per JVM.
5. Leave filesystem cache for Lucene (often most of remaining RAM).

```bash
GET /_cat/shards?v
GET /_cat/allocation?v
GET /_cluster/stats
GET /_nodes/stats/jvm,fs,os
```

## Index Lifecycle (ILM)

```http
PUT /_ilm/policy/logs-policy
{
  "policy": {
    "phases": {
      "hot": {
        "actions": {
          "rollover": { "max_primary_shard_size": "50gb", "max_age": "1d" }
        }
      },
      "warm": {
        "min_age": "7d",
        "actions": { "shrink": { "number_of_shards": 1 }, "forcemerge": { "max_num_segments": 1 } }
      },
      "delete": {
        "min_age": "30d",
        "actions": { "delete": {} }
      }
    }
  }
}
```

## Rolling Operations

```bash
# Disable allocation before stop (maintenance pattern)
PUT /_cluster/settings
{ "transient": { "cluster.routing.allocation.enable": "primaries" } }

# After node restart
PUT /_cluster/settings
{ "transient": { "cluster.routing.allocation.enable": null } }

GET /_cluster/health?wait_for_status=green&timeout=5m
```

## Production Tips

1. **Use dedicated master nodes** once the cluster leaves “small” size.
2. **Avoid thousands of tiny shards** — merge via ILM rollover/shrink.
3. **Keep replica count ≥ 1** for production indexes that matter.
4. **Monitor disk watermarks and heap pressure** aggressively.
5. **Separate hot/warm tiers** for log workloads with ILM.
6. **Drain nodes properly** before decommission (`cluster.routing.allocation.exclude`).
7. **Snapshot regularly** before upgrades and major mapping changes.

```http
PUT /_cluster/settings
{
  "transient": {
    "cluster.routing.allocation.exclude._name": "node-to-retire"
  }
}
```

## Common Pitfalls

| Pitfall | Impact | Fix |
|---------|--------|-----|
| Oversharding | Master / heap stress | Fewer larger shards |
| Single master-eligible node | Split-brain / outage risk | 3 master-eligible |
| Full disks | Flood stage read-only | Watermarks + retention |
| Mixing heavy search + ingest | Noisy neighbor | Dedicated roles/tiers |
| Yellow forever in single-node | Expected with replicas | Dev-only or zero replicas |
