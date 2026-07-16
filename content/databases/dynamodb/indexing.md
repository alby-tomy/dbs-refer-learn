---
title: "DynamoDB Indexing"
description: "Global secondary indexes, local secondary indexes, sparse indexes, projections, and index design trade-offs."
difficulty: intermediate
tags: ["dynamodb", "indexing"]
order: 4
---

# DynamoDB Indexing

Secondary indexes let you query by attributes other than the base table primary key. Every index adds storage and write cost — design them deliberately around access patterns.

## Local Secondary Index (LSI)

```javascript
// Table: PK=userId, SK=orderId
// LSI:   PK=userId, SK=createdAt

await docClient.send(new QueryCommand({
  TableName: "Orders",
  IndexName: "OrdersByCreatedAt",
  KeyConditionExpression: "userId = :u AND createdAt BETWEEN :start AND :end",
  ExpressionAttributeValues: {
    ":u": "user-42",
    ":start": "2025-07-01T00:00:00Z",
    ":end": "2025-07-31T23:59:59Z",
  },
}));
```

| LSI trait | Detail |
|-----------|--------|
| Same PK as base | Required |
| Alternate SK | Different sort order / attributes |
| Create time | Table creation only |
| Consistency | Can use strong reads |
| Capacity | Shared with base table partition |
| Limit | Max 5 LSIs; 10 GB per partition key |

## Global Secondary Index (GSI)

```javascript
await docClient.send(new CreateTableCommand({
  TableName: "Orders",
  AttributeDefinitions: [
    { AttributeName: "userId", AttributeType: "S" },
    { AttributeName: "orderId", AttributeType: "S" },
    { AttributeName: "status", AttributeType: "S" },
    { AttributeName: "createdAt", AttributeType: "S" },
  ],
  KeySchema: [
    { AttributeName: "userId", KeyType: "HASH" },
    { AttributeName: "orderId", KeyType: "RANGE" },
  ],
  GlobalSecondaryIndexes: [{
    IndexName: "OrdersByStatus",
    KeySchema: [
      { AttributeName: "status", KeyType: "HASH" },
      { AttributeName: "createdAt", KeyType: "RANGE" },
    ],
    Projection: { ProjectionType: "INCLUDE", NonKeyAttributes: ["total", "userId"] },
  }],
  BillingMode: "PAY_PER_REQUEST",
}));
```

| GSI trait | Detail |
|-----------|--------|
| Alternate PK/SK | Any attributes |
| Create time | Can add/remove later |
| Consistency | Eventually consistent only |
| Capacity | Separate (provisioned) or on-demand |
| Limit | Max 20 GSIs per table (soft limits vary) |

## Projection Types

| Type | Projects | Use When |
|------|----------|----------|
| **KEYS_ONLY** | Index + table keys | Smallest storage; GetItem for rest |
| **INCLUDE** | Keys + specified attrs | Cover common queries |
| **ALL** | Entire item | Avoid extra base fetches; higher write cost |

```javascript
Projection: {
  ProjectionType: "INCLUDE",
  NonKeyAttributes: ["email", "name"],
}
```

## Sparse Indexes

Items appear in a GSI only if both index key attributes exist.

```javascript
// Write: only open tickets get gsi1 keys
{
  PK: "TICKET#100",
  SK: "META",
  assignee: "agent-7",
  GSI1PK: "OPEN",          // remove when closed
  GSI1SK: "2025-07-15#100",
}

// Query open tickets efficiently
KeyConditionExpression: "GSI1PK = :open"
```

Sparse indexes are ideal for small subsets (open orders, unpaid invoices, flagged users).

## Overloading Indexes

Reuse one GSI for multiple access patterns with prefixed keys.

```javascript
// Pattern A: email lookup
GSI1PK = "EMAIL#ada@x.com", GSI1SK = "USER"

// Pattern B: org members
GSI1PK = "ORG#acme", GSI1SK = "USER#42"

// Same physical GSI, different logical partitions
```

## Index Write Amplification

Every base write that touches indexed attributes updates each affected GSI.

```
Base write cost + Σ GSI write costs (item size on each index)
```

Prefer KEYS_ONLY / INCLUDE projections and sparse keys to control cost.

## Production Tips

1. **Create indexes only for measured access patterns** — unused GSIs waste money.
2. **Prefer sparse GSIs** for filtered subsets instead of Query + Filter.
3. **Watch GSI throttling separately** — provisioned GSIs can throttle independently.
4. **Expect replication lag** on GSIs — never require strong consistency from them.
5. **Use INCLUDE projections** to cover list views without projecting ALL.
6. **Avoid low-cardinality GSI partition keys** (`status=ACTIVE` alone) — shard or composite.
7. **Plan LSI needs at table creation** — you cannot add LSIs later.

## Common Mistakes

| Mistake | Impact | Fix |
|---------|--------|-----|
| GSI PK = status only | Hot partition | `STATUS#OPEN#SHARD` or composite |
| Projection ALL on wide items | High WCU | INCLUDE needed fields |
| Using GSI for strong read needs | Impossible | Model on base table / LSI |
| Too many GSIs | Write latency & cost | Overload one GSI |
| Ignoring backfilling time | Incomplete queries after create | Wait for index ACTIVE |
