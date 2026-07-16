---
title: "DynamoDB Queries"
description: "GetItem, Query, Scan, BatchGetItem, filters, pagination, and when to use each API."
difficulty: intermediate
tags: ["dynamodb", "queries"]
order: 2
---

# DynamoDB Queries

DynamoDB provides a small set of read APIs. Choosing the right one is the difference between millisecond lookups and expensive table scans.

## GetItem

Point read by full primary key. Cheapest and fastest read.

```javascript
import { GetCommand } from "@aws-sdk/lib-dynamodb";

const { Item } = await docClient.send(new GetCommand({
  TableName: "Orders",
  Key: { userId: "user-42", orderId: "ord-1001" },
  ProjectionExpression: "orderId, #s, total",
  ExpressionAttributeNames: { "#s": "status" },
  ConsistentRead: true, // strongly consistent (2x RCU)
}));
```

## Query

Reads items that share a partition key, optionally filtered by sort key conditions.

```javascript
import { QueryCommand } from "@aws-sdk/lib-dynamodb";

const result = await docClient.send(new QueryCommand({
  TableName: "Orders",
  KeyConditionExpression: "userId = :u AND begins_with(orderId, :prefix)",
  ExpressionAttributeValues: {
    ":u": "user-42",
    ":prefix": "2025-",
    ":min": 50,
  },
  FilterExpression: "total >= :min", // applied after read — still consumes RCU
  ScanIndexForward: false,           // descending sort key order
  Limit: 25,
}));
```

### Sort Key Conditions

| Operator | Example |
|----------|---------|
| `=` | `sk = :id` |
| `<`, `<=`, `>`, `>=` | `createdAt > :ts` |
| `BETWEEN` | `sk BETWEEN :a AND :b` |
| `begins_with` | `begins_with(sk, :prefix)` |

## Scan

Reads the entire table (or index). Use only for infrequent admin/analytics jobs.

```javascript
import { ScanCommand } from "@aws-sdk/lib-dynamodb";

const result = await docClient.send(new ScanCommand({
  TableName: "Orders",
  FilterExpression: "#s = :pending",
  ExpressionAttributeNames: { "#s": "status" },
  ExpressionAttributeValues: { ":pending": "pending" },
  // Segment / TotalSegments for parallel scan
}));
```

## BatchGetItem

Fetch up to 100 items (16 MB) across one or more tables in one call.

```javascript
import { BatchGetCommand } from "@aws-sdk/lib-dynamodb";

const { Responses, UnprocessedKeys } = await docClient.send(new BatchGetCommand({
  RequestItems: {
    Products: {
      Keys: [
        { category: "electronics", productId: "p1" },
        { category: "electronics", productId: "p2" },
      ],
      ProjectionExpression: "productId, #n, price",
      ExpressionAttributeNames: { "#n": "name" },
    },
  },
}));

// Always retry UnprocessedKeys with backoff
```

## Pagination

```javascript
let ExclusiveStartKey;
const items = [];

do {
  const page = await docClient.send(new QueryCommand({
    TableName: "Orders",
    KeyConditionExpression: "userId = :u",
    ExpressionAttributeValues: { ":u": "user-42" },
    ExclusiveStartKey,
    Limit: 50,
  }));
  items.push(...(page.Items ?? []));
  ExclusiveStartKey = page.LastEvaluatedKey;
} while (ExclusiveStartKey);
```

`Limit` caps items evaluated before filtering — not necessarily items returned.

## API Comparison

| API | Needs PK | Cost Profile | Use When |
|-----|----------|--------------|----------|
| **GetItem** | Full key | Lowest | Single item lookup |
| **Query** | Partition key | Proportional to items read | Lists / ranges in a partition |
| **BatchGetItem** | Full keys | Per item | Fan-in known keys |
| **Scan** | None | Entire table | Rare full exports |

## Production Tips

1. **Prefer GetItem / Query** — redesign if you need Scan on a hot path.
2. **Remember FilterExpression still costs RCU** for items read before filtering.
3. **Retry `UnprocessedKeys`** on batch operations with exponential backoff.
4. **Use projections** to reduce payload size and sometimes cost.
5. **Paginate with `LastEvaluatedKey`** — never assume one call returns everything.
6. **Use eventually consistent reads** when staleness is acceptable (default, cheaper).
7. **Avoid large `IN`-style fan-out** — batch and parallelize thoughtfully.

## Common Pitfalls

| Pitfall | Impact | Fix |
|---------|--------|-----|
| Scan for user-facing lists | Throttling / high cost | GSI or new access pattern |
| Ignoring pagination | Incomplete results | Loop on LastEvaluatedKey |
| Filter instead of key condition | Wasted RCU | Model sort key for the filter |
| Huge BatchGet without retry | Missing items | Handle UnprocessedKeys |
