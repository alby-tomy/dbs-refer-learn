---
title: "MongoDB Overview"
description: "Introduction to MongoDB document database architecture, deployment models, and when to choose it for your application."
difficulty: beginner
tags: ["mongodb", "overview"]
order: 1
---

# MongoDB Overview

MongoDB is a document-oriented NoSQL database that stores data in flexible, JSON-like **BSON** documents. It is designed for horizontal scaling, rich query capabilities, and rapid application development where schemas evolve frequently.

## Core Concepts

| Concept | Description |
|---------|-------------|
| **Database** | Container for collections |
| **Collection** | Group of documents (like a table) |
| **Document** | Single record stored as BSON |
| **Field** | Key-value pair within a document |
| **Index** | Data structure to speed up queries |
| **_id** | Unique identifier (auto-generated if omitted) |

## Basic Operations

```javascript
// Connect and switch database
use ecommerce

// Insert a document
db.products.insertOne({
  name: "Wireless Mouse",
  price: 29.99,
  category: "electronics",
  tags: ["wireless", "peripheral"],
  inventory: { inStock: 150, warehouse: "US-EAST" },
  createdAt: new Date()
})

// Find documents
db.products.find({ category: "electronics", "inventory.inStock": { $gt: 0 } })

// Update with operators
db.products.updateOne(
  { name: "Wireless Mouse" },
  { $set: { price: 24.99 }, $inc: { "inventory.inStock": -1 } }
)

// Delete
db.products.deleteOne({ name: "Wireless Mouse" })
```

## Deployment Models

### Standalone
Single `mongod` process. Suitable for development and low-traffic workloads.

### Replica Set
A group of nodes with one primary and one or more secondaries. Provides **high availability** and **read scaling** via secondary reads.

### Sharded Cluster
Distributes data across multiple shards using a shard key. Required for datasets that exceed single-server capacity.

```javascript
// Check replica set status
rs.status()

// Check sharding status
sh.status()
```

## When to Use MongoDB

**Good fit:**
- Rapidly evolving schemas (content management, catalogs, user profiles)
- Nested or hierarchical data (orders with line items, IoT sensor readings)
- High write throughput with flexible document shapes
- Geospatial queries, full-text search, and aggregation pipelines
- Applications that benefit from horizontal scaling via sharding

**Consider alternatives when:**
- Complex multi-table joins are the primary access pattern (relational DB may be simpler)
- Strict ACID across many entities is required without careful design
- Fixed-schema reporting with heavy analytical joins (consider a warehouse)

## Production Tips

1. **Always use replica sets** in production — even a three-node minimum for HA.
2. **Set write concern** explicitly: `{ w: "majority", j: true }` for durability-critical writes.
3. **Monitor the WiredTiger cache** — it should use most of available RAM minus OS headroom.
4. **Avoid unbounded document growth** — MongoDB has a 16 MB document size limit.
5. **Use connection pooling** — applications should reuse connections via the driver pool.
6. **Enable authentication and TLS** — never expose an open `mongod` to the internet.
7. **Back up with consistent snapshots** — use `mongodump`, Cloud Backup, or filesystem snapshots on secondaries.

## Driver Example (Node.js)

```javascript
const { MongoClient } = require("mongodb");

const client = new MongoClient(process.env.MONGODB_URI, {
  maxPoolSize: 50,
  serverSelectionTimeoutMS: 5000,
});

async function getProduct(db, productId) {
  return db.collection("products").findOne(
    { _id: new ObjectId(productId) },
    { projection: { name: 1, price: 1, inventory: 1 } }
  );
}
```

## Key Takeaways

MongoDB trades rigid relational schemas for document flexibility and scale-out architecture. Success depends on thoughtful schema design, proper indexing, and choosing the right consistency and read preference settings for your workload.
