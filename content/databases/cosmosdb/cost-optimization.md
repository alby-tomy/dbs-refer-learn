---
title: "Cosmos DB Cost Optimization"
description: "RU provisioning, autoscale, serverless tier, indexing optimization, and cost reduction strategies."
difficulty: advanced
tags: ["cosmosdb", "cost-optimization"]
order: 7
---

# Cosmos DB Cost Optimization

Cosmos DB pricing is based on provisioned throughput (RU/s), storage, and multi-region replication. Without careful planning, costs can escalate quickly. This guide covers strategies to optimize spending.

## Cost Components

| Component | Pricing Model |
|-----------|--------------|
| **Provisioned throughput** | RU/s per hour (per region) |
| **Autoscale throughput** | RU/s scaled between 10-100% of max |
| **Serverless** | Per-request RU consumption |
| **Storage** | Per GB/month (per region) |
| **Multi-region** | Full RU/s + storage in each region |
| **Backup** | Periodic backup included; continuous backup extra |

## Provisioned vs Autoscale vs Serverless

| Tier | Best For | Cost Profile |
|------|----------|-------------|
| **Provisioned (manual)** | Steady, predictable traffic | Fixed hourly cost |
| **Autoscale** | Variable traffic with peaks | Pay for peak usage only |
| **Serverless** | Dev/test, intermittent workloads | Pay per request, no minimum |

```csharp
// Provisioned: 400 RU/s fixed
var throughput = ThroughputProperties.CreateManualThroughput(400);

// Autoscale: 100-1000 RU/s
var autoscale = ThroughputProperties.CreateAutoscaleThroughput(maxAutoscaleThroughput: 1000);

// Serverless: no throughput setting needed (account-level choice)
```

## Right-Sizing Throughput

```sql
-- Monitor actual consumption vs provisioned
-- Azure Portal → Metrics → Normalized RU Consumption
-- Target: 60-80% utilization during peak hours

-- If consistently below 30%: reduce provisioned RU/s
-- If hitting 100% (429 errors): increase or enable autoscale
```

### Calculating Required RU/s

```
Required RU/s = (Operations per second) × (RU per operation)

Example:
- 100 reads/sec × 3 RU = 300 RU/s
- 20 writes/sec × 8 RU = 160 RU/s
- Total: ~460 RU/s → provision 500-600 RU/s
```

## Autoscale Configuration

```json
{
  "autoscaleSettings": {
    "maxThroughput": 4000
  }
}
// Scales between 400-4000 RU/s based on demand
// Billed at highest RU/s reached in each hour
```

**Tips:**
- Set max to 5-10x your baseline for burst handling.
- Autoscale has a 10 RU/s minimum (scales down to 10% of max).
- More cost-effective than over-provisioning fixed RU/s.

## Serverless Tier

```json
// Account-level configuration (cannot be changed after creation)
{
  "capabilities": [{ "name": "EnableServerless" }]
}
```

| Aspect | Serverless | Provisioned |
|--------|-----------|-------------|
| Min cost | $0 (pay per request) | ~$24/month (400 RU/s) |
| Max throughput | 5000 RU/s burst | Unlimited |
| Max storage | 50 GB per container | Unlimited |
| Multi-region | Not supported | Supported |
| Best for | Dev, staging, low-traffic | Production |

## Reducing RU Consumption

### 1. Optimize Queries

```sql
-- Expensive: cross-partition scan
SELECT c.name FROM Products c WHERE c.price < 50

-- Cheap: single-partition with index
SELECT c.name FROM Products c
WHERE c.category = "electronics" AND c.price < 50
-- Include partition key + indexed fields
```

### 2. Use Point Reads

```csharp
// 1 RU for 1 KB document
await container.ReadItemAsync<Product>(id, partitionKey);

// vs 3-5 RU for equivalent query
await container.GetItemQueryIterator<Product>(query).ReadNextAsync();
```

### 3. Optimize Indexing

```json
// Exclude large, unqueried properties
{
  "excludedPaths": [
    { "path": "/description/*" },
    { "path": "/attachments/*" },
    { "path": "/auditTrail/*" }
  ]
}
// Reduces write RU by 20-50% for documents with large excluded fields
```

### 4. Use TTL for Data Expiration

```json
{ "id": "event-123", "ttl": 2592000, "data": { ... } }
```

## Multi-Region Cost Management

| Strategy | Savings |
|----------|---------|
| Single write region + read regions | Read regions at lower RU/s than write |
| Remove unused regions | Full RU/s + storage savings per region |
| Use session consistency | Avoid 2-3x read RU multiplier of strong |
| Regional autoscale | Scale read regions independently |

```json
// Write region: 1000 RU/s autoscale
// Read regions: 400 RU/s autoscale (read-heavy, lower write volume)
```

## Reserved Capacity

```
1-year reserved: ~20% savings
3-year reserved: ~35% savings
Applies to provisioned throughput (not serverless)
```

## When to Use Each Tier

| Workload | Recommended Tier |
|----------|-----------------|
| Production, steady traffic | Provisioned with autoscale |
| Production, predictable traffic | Provisioned (manual) |
| Development / staging | Serverless |
| Batch processing / ETL | Provisioned, scale up during job |
| Proof of concept | Serverless |
| Global production | Provisioned + multi-region autoscale |

## Production Tips

1. **Start with autoscale** — avoids both over-provisioning and throttling.
2. **Monitor RU consumption weekly** — right-size based on actual usage patterns.
3. **Use serverless for non-production** — significant savings for dev/test.
4. **Optimize before scaling** — query and index tuning is cheaper than more RU/s.
5. **Set TTL on transient data** — IoT events, sessions, logs that expire.
6. **Use reserved capacity** for steady production workloads — 20-35% savings.

## Common Cost Mistakes

| Mistake | Cost Impact | Fix |
|---------|------------|-----|
| Over-provisioned RU/s | Paying for unused capacity | Use autoscale or right-size |
| Default indexing on all fields | 2x write RU cost | Exclude unqueried properties |
| Cross-partition queries | 10-100x query RU cost | Include partition key |
| Too many regions | Linear cost increase per region | Only add regions with users |
| No TTL on transient data | Growing storage costs | Set TTL on expiring data |
| Serverless for production | Throttling at 5000 RU/s | Switch to provisioned |
