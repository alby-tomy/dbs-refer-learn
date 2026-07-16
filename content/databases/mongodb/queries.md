---
title: "MongoDB Queries"
description: "Query operators, projections, sorting, pagination, and text search patterns for MongoDB collections."
difficulty: beginner
tags: ["mongodb", "queries"]
order: 2
---

# MongoDB Queries

MongoDB provides a rich query language through the `find()` method, aggregation stages, and specialized operators. Understanding query patterns is essential for performance and correctness.

## Basic Find Operations

```javascript
use shop

// Equality
db.orders.find({ status: "shipped" })

// Comparison operators
db.orders.find({ total: { $gte: 100, $lte: 500 } })

// Logical operators
db.orders.find({
  $and: [
    { status: "pending" },
    { $or: [{ priority: "high" }, { total: { $gt: 1000 } }] }
  ]
})

// Element operators
db.orders.find({ trackingNumber: { $exists: true, $ne: null } })
db.orders.find({ notes: { $type: "string" } })
```

## Array Queries

```javascript
// Match array element
db.products.find({ tags: "sale" })

// Match all elements
db.products.find({ tags: { $all: ["electronics", "featured"] } })

// Array size
db.products.find({ variants: { $size: 3 } })

// Element match (objects in arrays)
db.orders.find({
  items: { $elemMatch: { sku: "ABC-123", quantity: { $gt: 1 } } }
})
```

## Projections

Return only the fields you need to reduce network transfer and memory usage.

```javascript
// Include specific fields (_id included by default)
db.users.find(
  { active: true },
  { projection: { email: 1, name: 1, _id: 0 } }
)

// Exclude fields
db.users.find({}, { projection: { passwordHash: 0, internalNotes: 0 } })
```

## Sorting and Pagination

```javascript
// Sort descending by createdAt
db.orders.find({ status: "open" })
  .sort({ createdAt: -1 })
  .limit(20)
  .skip(40)  // page 3 with page size 20

// Cursor-based pagination (preferred for large datasets)
const lastId = ObjectId("507f1f77bcf86cd799439011")
db.orders.find({ _id: { $gt: lastId } })
  .sort({ _id: 1 })
  .limit(20)
```

## Update Operators

```javascript
// Set, increment, push to array
db.carts.updateOne(
  { userId: "user-42" },
  {
    $set: { updatedAt: new Date() },
    $inc: { itemCount: 1 },
    $push: { items: { sku: "SKU-99", qty: 2 } }
  }
)

// Upsert — insert if not found
db.sessions.updateOne(
  { sessionId: "sess-abc" },
  { $set: { lastActive: new Date() }, $setOnInsert: { createdAt: new Date() } },
  { upsert: true }
)

// Array filters for targeted updates
db.orders.updateOne(
  { _id: ObjectId("...") },
  { $set: { "items.$[elem].shipped": true } },
  { arrayFilters: [{ "elem.sku": "ABC-123" }] }
)
```

## Text Search

```javascript
// Requires text index: db.articles.createIndex({ title: "text", body: "text" })
db.articles.find(
  { $text: { $search: "mongodb indexing performance" } },
  { score: { $meta: "textScore" } }
).sort({ score: { $meta: "textScore" } })
```

## Explain Plans

Always verify query performance with `explain()`.

```javascript
db.orders.find({ customerId: "cust-100", status: "open" }).explain("executionStats")

// Look for:
// - winningPlan.stage: "IXSCAN" (good) vs "COLLSCAN" (bad at scale)
// - totalDocsExamined vs nReturned (should be close)
// - executionTimeMillis
```

## When to Use Each Pattern

| Pattern | Use When |
|---------|----------|
| `find()` with filters | Simple CRUD, point lookups, range scans |
| Cursor pagination | Large result sets, real-time feeds |
| `$elemMatch` | Filtering objects inside arrays |
| Text search | User-facing search on text fields |
| Upsert | Idempotent writes, cache-like documents |

## Production Tips

1. **Always project** — fetching full documents wastes bandwidth on list views.
2. **Prefer cursor pagination** over `skip()` for deep pages; `skip(N)` scans N documents.
3. **Use covered queries** when possible — queries satisfied entirely by an index.
4. **Avoid `$where` and `$regex` without anchors** — they prevent index use.
5. **Set `maxTimeMS`** on long-running queries to prevent runaway operations.
6. **Use read preferences** (`secondaryPreferred`) for analytics queries that tolerate staleness.

```javascript
db.orders.find({ status: "archived" }).maxTimeMS(5000)
```

## Common Pitfalls

- Querying on unindexed fields at scale causes collection scans.
- Case-sensitive regex `/{pattern}/i` still scans unless anchored: `/^prefix/`.
- Storing large arrays that grow unbounded makes documents expensive to update.
