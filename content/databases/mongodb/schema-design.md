---
title: "MongoDB Schema Design"
description: "Embedding vs referencing, schema patterns, data modeling best practices, and anti-patterns for MongoDB."
difficulty: intermediate
tags: ["mongodb", "schema-design"]
order: 5
---

# MongoDB Schema Design

Schema design in MongoDB is application-driven. Unlike relational databases, there is no fixed schema — but design decisions dramatically affect performance, consistency, and maintainability.

## Embedding vs Referencing

### Embedding (Denormalization)
Store related data in the same document.

```javascript
// Order with embedded line items — good when items are always accessed with the order
{
  _id: ObjectId("..."),
  customerId: "cust-42",
  status: "shipped",
  items: [
    { sku: "ABC-123", name: "Widget", price: 19.99, quantity: 2 },
    { sku: "DEF-456", name: "Gadget", price: 49.99, quantity: 1 }
  ],
  shippingAddress: {
    street: "123 Main St",
    city: "Boston",
    zip: "02101"
  },
  createdAt: ISODate("2025-07-01")
}
```

### Referencing (Normalization)
Store IDs and join via `$lookup` or application-level queries.

```javascript
// Product catalog — referenced because products are shared across orders
{ _id: ObjectId("prod-1"), sku: "ABC-123", name: "Widget", price: 19.99, category: "tools" }

// Order references product IDs
{
  _id: ObjectId("order-1"),
  items: [
    { productId: ObjectId("prod-1"), quantity: 2, priceAtPurchase: 19.99 }
  ]
}
```

## Decision Framework

| Factor | Embed | Reference |
|--------|-------|-----------|
| Data accessed together | Yes | No |
| One-to-few relationship | Yes | — |
| One-to-many (unbounded) | — | Yes |
| Many-to-many | — | Yes |
| Data changes independently | — | Yes |
| Child data grows unbounded | — | Yes |
| Need atomic updates on parent+child | Yes | Harder |

## Common Patterns

### Subset Pattern
Embed frequently accessed fields; reference the rest.

```javascript
{
  _id: ObjectId("user-1"),
  name: "Jane Doe",
  email: "jane@example.com",
  // Embedded: last 5 orders for quick dashboard display
  recentOrders: [
    { orderId: ObjectId("..."), total: 99.99, date: ISODate("2025-07-10") }
  ]
}
```

### Bucket Pattern
Group time-series data into fixed-size buckets.

```javascript
{
  _id: { sensorId: "temp-01", hour: ISODate("2025-07-15T14:00:00Z") },
  readings: [
    { ts: ISODate("2025-07-15T14:00:01Z"), value: 22.5 },
    { ts: ISODate("2025-07-15T14:00:02Z"), value: 22.6 }
    // ... up to N readings per bucket
  ],
  count: 3600,
  avg: 22.55
}
```

### Attribute Pattern
Handle polymorphic or dynamic attributes.

```javascript
{
  _id: ObjectId("vehicle-1"),
  type: "car",
  attributes: [
    { key: "make", value: "Toyota" },
    { key: "model", value: "Camry" },
    { key: "year", value: 2024 }
  ]
}
// Index: db.vehicles.createIndex({ "attributes.key": 1, "attributes.value": 1 })
```

### Extended Reference Pattern
Store a snapshot of referenced data to avoid joins.

```javascript
{
  _id: ObjectId("review-1"),
  productId: ObjectId("prod-1"),
  productName: "Widget",       // snapshot at review time
  productImage: "/img/widget.jpg",
  rating: 5,
  comment: "Great product!"
}
```

## Schema Validation

Enforce structure at the collection level with JSON Schema validation.

```javascript
db.createCollection("users", {
  validator: {
    $jsonSchema: {
      bsonType: "object",
      required: ["email", "name", "createdAt"],
      properties: {
        email: { bsonType: "string", pattern: "^.+@.+$" },
        name: { bsonType: "string", minLength: 1 },
        age: { bsonType: "int", minimum: 0 },
        role: { enum: ["user", "admin", "moderator"] }
      }
    }
  },
  validationLevel: "moderate",  // validate inserts and updates
  validationAction: "error"
})
```

## When to Use Each Pattern

- **Embed** for one-to-few, tightly coupled data accessed atomically.
- **Reference** for shared entities, unbounded growth, or independent lifecycles.
- **Bucket** for high-volume time-series (IoT, logs, metrics).
- **Subset** for read-heavy dashboards needing fast access to recent data.
- **Extended reference** when referenced data changes but historical accuracy matters.

## Production Tips

1. **Design for your queries** — model data around read patterns, not theoretical normalization.
2. **Keep documents under 16 MB** — MongoDB's hard limit per document.
3. **Avoid unbounded array growth** — use bucketing or referencing for arrays that grow indefinitely.
4. **Pre-allocate document structure** when possible to reduce fragmentation from growing documents.
5. **Use schema validation** in production to catch application bugs early.
6. **Consider write amplification** — updating one field in a large embedded array rewrites the entire document.
7. **Version your schema** — add a `schemaVersion` field for migration tracking.

```javascript
{ _id: ObjectId("..."), schemaVersion: 2, /* ... */ }
```

## Anti-Patterns

| Anti-Pattern | Problem | Fix |
|--------------|---------|-----|
| Massive embedded arrays | Document bloat, write contention | Bucket or reference pattern |
| Same data in 10 collections | Update anomalies | Single source of truth with references |
| Deep nesting (5+ levels) | Hard to query and update | Flatten or reference |
| Storing blobs in documents | 16 MB limit, memory pressure | GridFS or object storage (S3) |
| Ignoring index implications | Slow queries on nested fields | Index embedded field paths explicitly |
