---
title: "MongoDB vs Azure Cosmos DB"
description: "Compare MongoDB and Azure Cosmos DB across API compatibility, consistency models, global distribution, pricing, and enterprise deployment."
difficulty: advanced
tags: ["mongodb", "cosmosdb", "azure", "nosql", "comparison"]
order: 3
---

# MongoDB vs Azure Cosmos DB

MongoDB and Azure Cosmos DB both serve document-oriented workloads, but they occupy different positions in the ecosystem. MongoDB is an open-source database you can run anywhere; Cosmos DB is a fully managed, globally distributed multi-model database on Azure with a MongoDB-compatible API. Understanding where they overlap and diverge is critical for cloud architecture decisions.

## Overview

| Dimension | MongoDB | Azure Cosmos DB (MongoDB API) |
|-----------|---------|-------------------------------|
| Deployment | Self-hosted, Atlas (managed), anywhere | Azure-managed only |
| API | Native MongoDB wire protocol | MongoDB API (compatibility layer) |
| Data model | BSON documents | JSON documents (stored as AtomRecordTrees) |
| Consistency | Configurable per read (primary default) | Five explicit consistency levels |
| Global distribution | Atlas Global Clusters, zone sharding | Turnkey multi-region writes (multi-master) |
| Pricing model | Cluster size + storage (Atlas) or infra cost | Request Units (RU/s) + storage |
| Open source | SSPL license (server) | Proprietary Azure service |
| Max document size | 16 MB | 2 MB (MongoDB API) |

## API Compatibility

Cosmos DB's MongoDB API aims for compatibility but is not a byte-for-byte MongoDB clone. Most CRUD operations work identically; advanced features may differ.

```javascript
// Code that works on both (basic CRUD)
const { MongoClient } = require('mongodb');

const client = new MongoClient(connectionString);
await client.connect();
const db = client.db('ecommerce');
const products = db.collection('products');

await products.insertOne({
  name: 'Wireless Headphones',
  price: 79.99,
  category: 'electronics',
  tags: ['audio', 'wireless', 'bluetooth'],
  inventory: { warehouse_a: 150, warehouse_b: 75 }
});

const result = await products.find({
  category: 'electronics',
  price: { $lt: 100 }
}).sort({ price: 1 }).limit(10).toArray();
```

### Compatibility Gaps to Watch

| Feature | MongoDB | Cosmos DB MongoDB API |
|---------|---------|----------------------|
| Aggregation `$lookup` | Full pipeline support | Limited / some stages unsupported |
| `$merge` and `$out` | Supported | Not supported |
| Change streams | Supported | Supported (with limitations) |
| Transactions | Multi-document ACID | Supported (within account) |
| Text search | `$text` with text indexes | Not supported (use Azure AI Search) |
| GridFS | Supported | Not supported |
| `$where` / `$function` | Supported | Not supported (security) |
| Capped collections | Supported | Not supported |
| Document size | 16 MB | 2 MB |

Always validate your specific query patterns against [Cosmos DB MongoDB feature support](https://learn.microsoft.com/en-us/azure/cosmos-db/mongodb/feature-support-42) before committing.

## Consistency Models

This is Cosmos DB's most distinctive architectural feature.

### MongoDB Consistency

MongoDB defaults to reading from the primary with strong consistency. Secondary reads can be configured with read preferences and concern levels:

```javascript
// MongoDB: read concern and write concern
await collection.insertOne(
  { orderId: 'ORD-1234', status: 'confirmed' },
  { writeConcern: { w: 'majority', j: true } }
);

const order = await collection.findOne(
  { orderId: 'ORD-1234' },
  { readConcern: { level: 'majority' } }
);
```

### Cosmos DB Consistency Levels

Cosmos DB offers five tunable consistency levels per request:

| Level | Description | Latency | Use Case |
|-------|-------------|---------|----------|
| Strong | Linearizable reads | Highest | Financial transactions |
| Bounded Staleness | Consistent prefix with lag bound | Moderate | Geo-distributed apps with SLA |
| Session | Consistent within a session | Low | User-facing applications |
| Consistent Prefix | Reads see writes in order | Low | Social feeds, messaging |
| Eventual | No ordering guarantee | Lowest | Metrics, non-critical reads |

```javascript
// Cosmos DB: consistency via connection string or request option
// Connection string: ...&consistencyLevel=Session
const client = new MongoClient(
  'mongodb://account:key@host:10255/?ssl=true&replicaSet=globaldb&consistencyLevel=BoundedStaleness'
);
```

## Partitioning and Scaling

### MongoDB Sharding

MongoDB uses shard keys to distribute data across shards. Choosing a good shard key is critical and irreversible without migration:

```javascript
// MongoDB: enable sharding with a compound shard key
sh.enableSharding('ecommerce');
sh.shardCollection('ecommerce.orders', { customerId: 1, orderDate: 1 });

// Bad shard key: monotonically increasing _id (hot shard)
// Good shard key: high cardinality + frequently queried prefix
```

### Cosmos DB Partitioning

Cosmos DB requires a partition key at collection creation. Every document includes this key, and RU/s are allocated per physical partition:

```javascript
// Cosmos DB: partition key is mandatory
// Partition key: /customerId ensures even distribution
await database.createCollection('orders', {
  shardKey: { customerId: 1 }  // MongoDB API uses shardKey terminology
});

// All queries should include partition key for efficiency
await collection.find({ customerId: 'cust_123', status: 'pending' });
// Cross-partition queries cost more RUs
```

| Partitioning Aspect | MongoDB | Cosmos DB |
|---------------------|---------|-----------|
| Key selection | Flexible, can reshard (MongoDB 5.0+) | Immutable after creation |
| Hot partition risk | Poor shard key choice | Poor partition key + uneven access |
| Auto-balancing | Config server manages chunks | Automatic behind the scenes |
| Query without partition key | Scatter-gather (slower) | Cross-partition query (expensive RUs) |

## Request Units and Pricing

Cosmos DB's Request Unit (RU) model is fundamentally different from MongoDB's resource-based pricing.

```
1 RU = 1 KB document point read
Write costs ~5x read for same document size
Cross-partition queries multiply RU consumption
```

| Workload Pattern | MongoDB Atlas Cost Driver | Cosmos DB Cost Driver |
|------------------|--------------------------|----------------------|
| Steady read load | Instance size (M30, M40) | Provisioned RU/s |
| Burst traffic | Cluster autoscaling | Autoscale RU/s (max 10x base) |
| Idle periods | Pay for running cluster | Pay for minimum provisioned RU/s |
| Storage | Included per GB pricing | Per GB/month separately |
| Global distribution | Additional cluster regions | RU/s multiplied per region |

```javascript
// Cosmos DB: estimate RU cost with query metrics
const result = await collection.find({ category: 'electronics' }).toArray();
// Check response headers: x-ms-request-charge
// If charge is 50 RUs and you provisioned 400 RU/s, this query uses 12.5% of throughput
```

### Cost Optimization Tips for Cosmos DB

- Always include partition key in queries
- Use point reads (`findOne` by id + partition key) instead of scans
- Right-size provisioned RU/s using Azure Monitor metrics
- Use autoscale for variable workloads
- Consider serverless tier for dev/test or intermittent workloads

## Global Distribution

### MongoDB Atlas Global Clusters

Atlas Global Clusters place data in specific geographic zones based on shard key prefixes. Reads are local; writes go to the owning zone:

```
Zone: US     → shards 0-2 (customerId hash 0-33%)
Zone: EU     → shards 3-5 (customerId hash 34-66%)
Zone: APAC   → shards 6-8 (customerId hash 67-100%)
```

### Cosmos DB Multi-Region Writes

Cosmos DB supports active-active multi-region writes out of the box. Every region accepts writes, and the backend resolves conflicts using **last-writer-wins** by default:

```
┌──────────┐    ┌──────────┐    ┌──────────┐
│ West US  │    │ West EU  │    │ East AS  │
│ (write)  │    │ (write)  │    │ (write)  │
└────┬─────┘    └────┬─────┘    └────┬─────┘
     │               │               │
     └───────────────┼───────────────┘
                     │
              ┌──────┴──────┐
              │  Cosmos DB  │
              │  (conflict  │
              │  resolution)│
              └─────────────┘
```

| Global Feature | MongoDB Atlas | Cosmos DB |
|----------------|---------------|-----------|
| Multi-region reads | Yes (nearest replica) | Yes (any region) |
| Multi-region writes | Zone-based (not all regions) | All regions (multi-master) |
| Conflict resolution | Application-level for zones | Last-writer-wins (configurable) |
| Failover | Manual or automated | Automatic (99.999% SLA) |
| Latency | < 100ms reads locally | < 10ms reads at 99th percentile (claimed) |

## Indexing

### MongoDB Indexes

MongoDB supports single-field, compound, multikey (arrays), text, geospatial, wildcard, and TTL indexes:

```javascript
// MongoDB: rich indexing options
await collection.createIndex({ category: 1, price: -1 });
await collection.createIndex({ location: '2dsphere' });
await collection.createIndex({ description: 'text' });
await collection.createIndex({ 'metadata.tags': 1 });
await collection.createIndex({ createdAt: 1 }, { expireAfterSeconds: 86400 });
```

### Cosmos DB Indexing

Cosmos DB indexes all properties by default (consistent indexing mode). You can customize included/excluded paths:

```javascript
// Cosmos DB: indexing policy (set at collection level via Azure SDK/portal)
{
  "indexingMode": "consistent",
  "includedPaths": [{ "path": "/*" }],
  "excludedPaths": [{ "path": "/largeBlob/*" }]
}
```

Cosmos DB does not support MongoDB text indexes — integrate Azure AI Search for full-text needs.

## Real-World Scenarios

### Scenario 1: Greenfield Azure-Native Application

**Choose Cosmos DB** when you are all-in on Azure, need global distribution with minimal ops, and want SLA-backed availability. The MongoDB API lets your team use familiar drivers and tools.

### Scenario 2: Multi-Cloud or On-Premises Deployment

**Choose MongoDB** (self-hosted or Atlas). Cosmos DB locks you into Azure. MongoDB runs on AWS, GCP, Azure, and your own data centers.

### Scenario 3: Existing MongoDB Application Migrating to Azure

**Evaluate Cosmos DB MongoDB API** carefully. Run compatibility tests on aggregation pipelines, indexes, and document sizes. Applications with simple CRUD patterns migrate easily; those using advanced MongoDB features may hit blockers.

### Scenario 4: Gaming Leaderboard with Global Players

**Choose Cosmos DB** for multi-region writes with session consistency. Players worldwide see low-latency reads and writes without managing shard zones.

**Choose MongoDB** if you need complex aggregation for leaderboard computation or documents larger than 2 MB.

### Scenario 5: IoT Telemetry Ingestion

**Choose Cosmos DB serverless** for bursty, unpredictable ingestion with per-request pricing.

**Choose MongoDB Atlas** with time-series collections if you need MongoDB's native time-series features and 16 MB documents.

## Security and Compliance

| Feature | MongoDB Atlas | Cosmos DB |
|---------|---------------|-----------|
| Encryption at rest | Yes | Yes (service-managed or CMK) |
| Encryption in transit | TLS | TLS |
| Network isolation | VPC peering, PrivateLink | VNet integration, Private Endpoint |
| RBAC | Built-in role-based access | Azure AD + MongoDB roles |
| Compliance | SOC2, HIPAA, PCI (varies by tier) | Extensive Azure compliance portfolio |
| Audit logging | Atlas audit logs | Diagnostic logs to Azure Monitor |

## When to Choose MongoDB

- You need full MongoDB feature support (aggregation, GridFS, text search)
- Multi-cloud or on-premises deployment is required
- Documents may exceed 2 MB
- You want open-source flexibility without vendor lock-in
- Your team has deep MongoDB expertise and existing tooling
- Complex aggregation pipelines are core to your application

## When to Choose Azure Cosmos DB

- Your infrastructure is Azure-centric
- You need turnkey global distribution with multi-region writes
- SLA-backed availability (99.999%) is a business requirement
- You want zero database operations (patching, failover, scaling)
- Tunable consistency levels matter for your application
- Variable or unpredictable traffic suits serverless or autoscale RU pricing

## When to Choose Neither

- **Relational data with complex JOINs** — use PostgreSQL or Azure SQL
- **Pure caching** — use Azure Cache for Redis or Redis
- **Graph relationships** — use Cosmos DB Gremlin API or Neo4j
- **Full-text search at scale** — use Elasticsearch or Azure AI Search alongside your database

## Migration Path

### MongoDB to Cosmos DB

1. Assess API compatibility (aggregation pipelines, indexes, document sizes)
2. Choose partition key carefully — it cannot be changed
3. Use Azure Database Migration Service or `mongomirror`
4. Load test with production-like RU patterns
5. Update connection strings and consistency level settings

### Cosmos DB to MongoDB

1. Export data using `mongodump` or Azure Data Factory
2. Recreate indexes natively in MongoDB
3. Refactor queries that relied on Cosmos-specific consistency headers
4. Resize any documents exceeding 2 MB
5. Implement features previously handled by Cosmos (e.g., text search)

## Key Takeaways

- Cosmos DB's MongoDB API is compatible for common patterns but not feature-complete
- Cosmos DB excels at global distribution, managed operations, and tunable consistency
- MongoDB excels at feature richness, deployment flexibility, and ecosystem maturity
- Cosmos DB's RU pricing model requires different performance testing than MongoDB
- Partition/shard key selection is critical and largely immutable in both systems
- For Azure-native teams with global ambitions, Cosmos DB is compelling; for everyone else, MongoDB Atlas remains the default
