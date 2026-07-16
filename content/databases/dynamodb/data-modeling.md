---
title: "DynamoDB Data Modeling"
description: "Single-table design, GSIs, LSIs, access-pattern driven modeling, and adjacency lists."
difficulty: advanced
tags: ["dynamodb", "data-modeling"]
order: 3
---

# DynamoDB Data Modeling

DynamoDB modeling starts from **access patterns**, not entities. Single-table design stores multiple entity types under carefully chosen partition and sort keys so related data can be fetched in one Query.

## Access-Pattern First

1. List every read/write the application needs.
2. Assign PK/SK shapes that answer those queries.
3. Add GSIs only for patterns the base table cannot serve.
4. Estimate item size, RCU/WCU, and hot-key risk.

| Access Pattern | Key Design |
|----------------|------------|
| Get user profile | `PK=USER#42`, `SK=PROFILE` |
| List user's orders | `PK=USER#42`, `SK=ORDER#<ts>#<id>` |
| Get order by id | GSI: `GSI1PK=ORDER#id`, `GSI1SK=USER#42` |
| List open orders by status | Sparse GSI on status |

## Single-Table Example

```javascript
// User profile
{ PK: "USER#42", SK: "PROFILE", entityType: "user", email: "a@x.com", name: "Ada" }

// Order under user
{ PK: "USER#42", SK: "ORDER#2025-07-15#ord-9", entityType: "order", total: 99.5, status: "OPEN" }

// Order item
{ PK: "USER#42", SK: "ORDER#2025-07-15#ord-9#ITEM#sku-1", entityType: "orderItem", qty: 2 }

// One query loads profile + recent orders
// PK = USER#42 AND begins_with(SK, "ORDER#")
```

```javascript
await docClient.send(new QueryCommand({
  TableName: "App",
  KeyConditionExpression: "PK = :pk AND begins_with(SK, :prefix)",
  ExpressionAttributeValues: { ":pk": "USER#42", ":prefix": "ORDER#" },
  ScanIndexForward: false,
  Limit: 20,
}));
```

## Composite Keys and Hierarchies

```
SK patterns:
  PROFILE
  ORDER#<ISO-date>#<orderId>
  ORDER#<ISO-date>#<orderId>#ITEM#<sku>
  #METADATA
```

`begins_with` and `BETWEEN` on sort keys model 1:N hierarchies without joins.

## GSI and LSI in Modeling

### Local Secondary Index (LSI)

- Same partition key as base table, different sort key.
- Must be defined at table creation.
- Strongly consistent reads available.
- Shares partition capacity with base table.

```javascript
// Base: PK=userId, SK=orderId
// LSI:  PK=userId, SK=createdAt  → query orders by time in same user partition
```

### Global Secondary Index (GSI)

- Different PK (and optional SK).
- Can be added later.
- Eventually consistent only.
- Has its own RCU/WCU (or on-demand billing).

```javascript
{
  PK: "USER#42",
  SK: "ORDER#ord-9",
  GSI1PK: "STATUS#OPEN",
  GSI1SK: "2025-07-15T10:00:00Z#ord-9",
  status: "OPEN",
}
```

## Sparse Indexes

Omit GSI attributes on items that should not appear in the index.

```javascript
// Only open orders project into OpenOrdersIndex
{ PK: "USER#42", SK: "ORDER#ord-9", openStatus: "OPEN", ... }
// When closed, REMOVE openStatus → item disappears from sparse GSI
```

## Adjacency List (Many-to-Many)

```javascript
// User follows tag
{ PK: "USER#42", SK: "TAG#aws", entityType: "edge" }
{ PK: "TAG#aws", SK: "USER#42", entityType: "edge" }

// Query: tags for user → PK=USER#42 begins_with TAG#
// Query: users for tag → PK=TAG#aws begins_with USER#
```

## Write Sharding for Hot Keys

```javascript
// Shard popular partition keys
PK: `PRODUCT#widget#${shard}`  // shard = random 0..N-1 on write
// Reads fan out across shards and merge
```

## Production Tips

1. **Document every access pattern** in a matrix before creating tables.
2. **Prefer one table** for tightly related entities; split when domains diverge.
3. **Encode entity types** in PK/SK prefixes for clarity and evolution.
4. **Use sparse GSIs** for filtered lists instead of Scan + Filter.
5. **Avoid hot partitions** — high-traffic keys need sharding or redesign.
6. **Keep item collections queryable** with sort key prefixes, not giant nested blobs.
7. **Version attributes** when evolving item shapes (`schemaVersion`).

## Anti-Patterns

| Anti-Pattern | Problem | Fix |
|--------------|---------|-----|
| One table per entity blindly | Extra round trips | Single-table for related queries |
| Low-cardinality PK (`status`) | Hot partition | Composite / inverted keys |
| Giant documents in one item | 400 KB limit, write amp | Split items under same PK |
| GSI for every column | Cost and lag | Only index needed patterns |
| Relational joins in app loops | Latency N+1 | Denormalize into query items |
