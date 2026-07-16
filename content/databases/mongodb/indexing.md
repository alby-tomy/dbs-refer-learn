---
title: "MongoDB Indexing"
description: "Index types, compound indexes, partial indexes, and performance tuning strategies for MongoDB."
difficulty: intermediate
tags: ["mongodb", "indexing"]
order: 3
---

# MongoDB Indexing

Indexes are the primary mechanism for query performance in MongoDB. Without appropriate indexes, queries perform collection scans that degrade linearly with data volume.

## Index Types

```javascript
use analytics

// Single-field index
db.events.createIndex({ userId: 1 })

// Compound index (order matters!)
db.events.createIndex({ userId: 1, createdAt: -1 })

// Multikey index (automatic for array fields)
db.events.createIndex({ tags: 1 })

// Unique index
db.users.createIndex({ email: 1 }, { unique: true })

// TTL index — auto-delete expired documents
db.sessions.createIndex(
  { expiresAt: 1 },
  { expireAfterSeconds: 0 }
)

// Partial index — index subset of documents
db.orders.createIndex(
  { status: 1, createdAt: -1 },
  { partialFilterExpression: { status: { $in: ["open", "pending"] } } }
)

// Sparse index (legacy — prefer partial indexes)
db.profiles.createIndex({ phoneNumber: 1 }, { sparse: true })
```

## Compound Index Rules (ESR)

When building compound indexes, follow the **Equality, Sort, Range** guideline:

1. **E**quality filter fields first
2. **S**ort fields next
3. **R**ange filter fields last

```javascript
// Query: { status: "open" }, sort: { createdAt: -1 }, range: { total: { $gt: 100 } }
// Optimal index:
db.orders.createIndex({ status: 1, createdAt: -1, total: 1 })
```

## Covered Queries

A query is **covered** when the index contains all fields needed — no document fetch required.

```javascript
db.users.createIndex({ email: 1, name: 1, status: 1 })

// Covered query
db.users.find(
  { email: "user@example.com" },
  { projection: { email: 1, name: 1, status: 1, _id: 0 } }
)
```

## Text and Geospatial Indexes

```javascript
// Text index (one per collection, can include multiple fields)
db.places.createIndex({ name: "text", description: "text" })

// 2dsphere for GeoJSON
db.stores.createIndex({ location: "2dsphere" })

db.stores.find({
  location: {
    $near: {
      $geometry: { type: "Point", coordinates: [-73.97, 40.77] },
      $maxDistance: 5000
    }
  }
})
```

## Index Management

```javascript
// List indexes
db.orders.getIndexes()

// Drop unused index
db.orders.dropIndex("status_1_createdAt_-1")

// Hide index (test impact before dropping)
db.orders.hideIndex("legacy_field_1")
db.orders.unhideIndex("legacy_field_1")

// Index build options
db.largeCollection.createIndex(
  { field: 1 },
  { background: true }  // Deprecated in 4.2+; builds are non-blocking by default
)
```

## Analyzing Index Usage

```javascript
// Aggregation pipeline for index stats
db.orders.aggregate([{ $indexStats: {} }])

// Explain plan
db.orders.find({ customerId: "c-1", status: "open" })
  .explain("executionStats")
```

## When to Create Indexes

| Scenario | Index Strategy |
|----------|----------------|
| Frequent equality lookups | Single-field index on filter field |
| Filter + sort | Compound index matching ESR order |
| Soft-deleted records | Partial index excluding `deleted: true` |
| Session/token expiry | TTL index on expiration timestamp |
| Full-text search | Text index on searchable fields |
| Location-based queries | 2dsphere index on GeoJSON field |

## Production Tips

1. **Index working set** — keep frequently accessed indexes in RAM; monitor `indexSize` vs available memory.
2. **Limit index count** — each index slows writes; aim for indexes that serve real queries.
3. **Use partial indexes** to reduce index size for filtered workloads.
4. **Monitor index build impact** — large index builds consume I/O; schedule during low traffic.
5. **Review with Atlas Performance Advisor** or `$indexStats` regularly to find unused indexes.
6. **Avoid indexing high-cardinality fields you never query** — indexes have storage and write costs.
7. **Wildcard indexes** (`$**`) are useful for unpredictable schemas but are expensive — use sparingly.

```javascript
// Wildcard index for dynamic schemas
db.sensorReadings.createIndex({ "$**": 1 })
```

## Common Mistakes

- Creating compound indexes in the wrong field order.
- Indexing every field "just in case" — degrades write performance.
- Forgetting that `{ a: 1, b: 1 }` does not efficiently serve queries filtering only on `b`.
- Not including `_id: 0` in projections when trying to achieve covered queries.
