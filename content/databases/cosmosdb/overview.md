---
title: "Azure Cosmos DB Overview"
description: "Introduction to Azure Cosmos DB multi-model database, APIs, SLAs, and when to choose it."
difficulty: beginner
tags: ["cosmosdb", "overview"]
order: 1
---

# Azure Cosmos DB Overview

Azure Cosmos DB is a globally distributed, multi-model database service designed for low-latency, high-availability applications at any scale. It offers single-digit millisecond reads and writes at the 99th percentile anywhere in the world.

## Core Capabilities

| Feature | Description |
|---------|-------------|
| **Global distribution** | Replicate data to any Azure region with one click |
| **Multi-model APIs** | SQL, MongoDB, Cassandra, Gremlin, Table |
| **SLA-backed** | 99.999% availability, < 10ms P99 latency |
| **Elastic scale** | Independent throughput and storage scaling |
| **Five consistency levels** | Tunable consistency from strong to eventual |
| **Serverless option** | Pay-per-request for intermittent workloads |

## API Options

| API | Query Language | Best For |
|-----|---------------|----------|
| **NoSQL (Core/SQL)** | SQL-like queries on JSON | New projects, flexible schema |
| **MongoDB** | MongoDB query language | MongoDB migration, existing drivers |
| **Cassandra** | CQL | Wide-column, time-series |
| **Gremlin** | Gremlin graph traversal | Relationship-heavy data |
| **Table** | Azure Table Storage API | Key-value, simple entity storage |

## Basic Operations (SQL API)

```sql
-- Create database and container
-- (Typically done via Azure Portal, ARM, or SDK)

-- Insert document
INSERT INTO Products (id, name, category, price, tags)
VALUES ("prod-42", "Wireless Mouse", "electronics", 29.99, ["wireless", "peripheral"])

-- Query documents
SELECT c.id, c.name, c.price
FROM Products c
WHERE c.category = "electronics"
  AND c.price < 50

-- Point read (most efficient — uses id + partition key)
SELECT * FROM Products c WHERE c.id = "prod-42" AND c.category = "electronics"

-- Update
UPDATE Products SET price = 24.99 WHERE id = "prod-42" AND category = "electronics"

-- Delete
DELETE FROM Products WHERE id = "prod-42" AND category = "electronics"
```

## SDK Example (C#)

```csharp
var client = new CosmosClient(connectionString);
var container = client.GetContainer("ShopDB", "Products");

// Point read — 1 RU minimum
var response = await container.ReadItemAsync<Product>(
    "prod-42",
    new PartitionKey("electronics")
);

// Query with parameters
var query = new QueryDefinition(
    "SELECT * FROM c WHERE c.category = @cat AND c.price < @max")
    .WithParameter("@cat", "electronics")
    .WithParameter("@max", 50);

await foreach (var item in container.GetItemQueryIterator<Product>(query))
{
  // Process results
}
```

## Request Units (RUs)

Cosmos DB measures throughput in Request Units (RUs). Every operation consumes RUs based on data size, indexing, and consistency level.

| Operation | Typical RU Cost |
|-----------|----------------|
| Point read (1 KB doc) | ~1 RU |
| Query (10 docs, indexed) | ~3-5 RUs |
| Write (1 KB doc) | ~5-10 RUs |
| Query (scan, no index) | High — proportional to data scanned |

```sql
-- Check RU charge in SDK response
-- response.RequestCharge → 2.87 RUs
```

## When to Use Cosmos DB

**Good fit:**
- Globally distributed applications needing low latency worldwide
- Multi-region active-active deployments
- Applications requiring SLA-backed availability (99.999%)
- Variable or unpredictable traffic (serverless tier)
- IoT telemetry, gaming leaderboards, retail catalogs
- Migrating from MongoDB, Cassandra, or Azure Table Storage

**Consider alternatives when:**
- Single-region deployment with predictable traffic (Azure SQL may be cheaper)
- Complex relational queries with many joins
- Cost-sensitive workloads with large datasets and high throughput
- Team lacks NoSQL/data modeling experience

## Production Tips

1. **Choose partition key carefully** — it cannot be changed after container creation.
2. **Use point reads** (`ReadItemAsync`) whenever possible — cheapest and fastest operation.
3. **Start with session consistency** — best balance of performance and consistency for most apps.
4. **Enable autoscale** for variable workloads — scales between 10-100% of max RU/s.
5. **Use bulk executor** for high-volume ingestion — batches operations efficiently.
6. **Monitor RU consumption** — set alerts at 70-80% of provisioned throughput.
7. **Index selectively** — default indexing on all properties can increase write RU costs.
8. **Use TTL** for automatic document expiration — reduces storage costs.

```sql
-- Enable TTL on container (default 30 days)
-- Set per-document: { "id": "...", "ttl": 2592000, ... }
```

## Deployment Models

| Model | Description |
|-------|-------------|
| **Provisioned throughput** | Fixed or autoscale RU/s per container/database |
| **Serverless** | Pay per request, no minimum RU/s |
| **Dedicated Gateway** | Compute layer for connection pooling (preview) |

## Key Takeaways

Cosmos DB trades cost for global scale, low latency, and operational simplicity. Success depends on proper partition key design, consistency level selection, and RU optimization.
