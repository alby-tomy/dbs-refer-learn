---
title: "Cosmos DB Partitioning"
description: "Partition key selection, logical partitions, hot partitions, and scaling strategies in Cosmos DB."
difficulty: intermediate
tags: ["cosmosdb", "partitioning"]
order: 3
---

# Cosmos DB Partitioning

Partitioning is the foundation of Cosmos DB's scalability. Every container requires a partition key that determines how data is distributed across physical partitions.

## Partition Hierarchy

```
Container (e.g., "Orders")
  └── Logical Partition (partition key value: "tenant-42")
        └── Physical Partition (up to 20 GB, shared across logical partitions)
              └── Replica Set (copies across availability zones)
```

| Concept | Description |
|---------|-------------|
| **Partition key** | Document property that determines distribution |
| **Logical partition** | All items sharing the same partition key value |
| **Physical partition** | Server infrastructure unit (up to 20 GB storage) |
| **Throughput** | Distributed across all physical partitions |

## Choosing a Partition Key

The partition key is **immutable** after container creation. Choose carefully.

### Good Partition Keys

```json
// High cardinality, even distribution
{ "id": "order-123", "tenantId": "tenant-42", "customerId": "cust-100", ... }
// Partition key: /tenantId

// Composite-like with hierarchical paths
{ "id": "sensor-1", "deviceId": "dev-abc", "timestamp": "2025-07-15T14:00:00Z", ... }
// Partition key: /deviceId
```

### Bad Partition Keys

```json
// Low cardinality — only 3 values, creates 3 logical partitions
{ "id": "...", "status": "active", ... }
// Partition key: /status  ❌

// Monotonically increasing — all writes hit one partition
{ "id": "...", "timestamp": "2025-07-15T14:00:00Z", ... }
// Partition key: /timestamp  ❌

// Frequently updated — causes cross-partition moves
{ "id": "...", "lastModified": "...", ... }
// Partition key: /lastModified  ❌
```

## Partition Key Selection Criteria

1. **High cardinality** — many distinct values (thousands+).
2. **Even distribution** — writes and reads spread across values.
3. **Query patterns** — most queries filter by partition key.
4. **No hot spots** — no single value receives disproportionate traffic.
5. **Immutable** — value does not change after document creation.

## Synthetic Partition Keys

When natural keys lack cardinality, combine values.

```json
// Combine tenant + date for even distribution
{
  "id": "event-12345",
  "tenantId": "tenant-42",
  "eventDate": "2025-07-15",
  "partitionKey": "tenant-42_2025-07-15",
  "data": { ... }
}
// Partition key: /partitionKey
```

```csharp
// Application generates synthetic key
var partitionKey = $"{tenantId}_{DateTime.UtcNow:yyyy-MM-dd}";
var doc = new Event { Id = id, PartitionKey = partitionKey, ... };
await container.CreateItemAsync(doc, new PartitionKey(partitionKey));
```

## Hierarchical Partition Keys (Preview)

Multi-level partition keys for improved distribution.

```json
// Two-level hierarchy: /tenantId/region
{
  "id": "order-123",
  "tenantId": "tenant-42",
  "region": "us-east",
  "total": 99.99
}
// Partition key paths: ["/tenantId", "/region"]
```

## Query Patterns and Partitioning

```sql
-- Efficient: single-partition query (lowest RU)
SELECT * FROM Orders o
WHERE o.tenantId = "tenant-42" AND o.status = "open"

-- Cross-partition query: scans all partitions (higher RU)
SELECT * FROM Orders o
WHERE o.status = "open"

-- Point read: most efficient (1 RU for 1 KB doc)
-- Requires both id and partition key
SELECT * FROM Orders o
WHERE o.id = "order-123" AND o.tenantId = "tenant-42"
```

```csharp
// Point read — always prefer this
await container.ReadItemAsync<Order>("order-123", new PartitionKey("tenant-42"));

// Single-partition query
var query = new QueryDefinition(
    "SELECT * FROM o WHERE o.tenantId = @tenant AND o.status = @status")
    .WithParameter("@tenant", "tenant-42")
    .WithParameter("@status", "open");

var options = new QueryRequestOptions { PartitionKey = new PartitionKey("tenant-42") };
```

## Hot Partition Detection

A hot partition receives disproportionate throughput, causing 429 (throttled) errors.

```sql
-- Monitor per-partition metrics in Azure Portal
-- Metrics: PartitionKeyRangeId, Total Request Units

-- Signs of hot partition:
-- - 429 errors on specific partition key values
-- - One logical partition consuming > 10% of total RU/s
-- - Uneven storage distribution
```

### Fixing Hot Partitions

```json
// Before: all users in one tenant
{ "tenantId": "big-tenant", "userId": "user-1", ... }

// After: sub-partition by userId prefix
{
  "tenantId": "big-tenant",
  "userId": "user-1",
  "subPartition": "user-1".substring(0, 3),
  ...
}
// Partition key: /subPartition (higher cardinality)
```

## When to Use Each Strategy

| Data Pattern | Partition Key Strategy |
|-------------|----------------------|
| Multi-tenant SaaS | `/tenantId` |
| IoT telemetry | `/deviceId` |
| E-commerce orders | `/customerId` or `/tenantId` |
| Time-series (high volume) | Synthetic: `/deviceId_date` |
| User-generated content | `/userId` |
| Global catalog | `/categoryId` |

## Production Tips

1. **Plan partition key before creating container** — it cannot be changed.
2. **Include partition key in every query** when possible — avoids expensive cross-partition scans.
3. **Monitor partition storage** — logical partitions exceeding 20 GB trigger splits.
4. **Use synthetic keys** for time-series data to prevent write hotspots.
5. **Test with production-like data distribution** — verify even RU consumption across partitions.
6. **Set partition key in point reads** — `ReadItemAsync` requires both id and partition key.
7. **Avoid cross-partition transactions** — they cost 2x RUs and have higher latency.
8. **Use bulk operations within same partition** — more efficient than cross-partition bulk.

```csharp
// Bulk insert within same partition
var batch = container.CreateTransactionalBatch(new PartitionKey("tenant-42"));
batch.CreateItem(order1);
batch.CreateItem(order2);
batch.UpsertItem(order3);
var response = await batch.ExecuteAsync();
// All operations in single partition — atomic and efficient
```
