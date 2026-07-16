---
title: "DynamoDB Transactions"
description: "TransactWriteItems, TransactGetItems, conditional writes, idempotency, and ACID limits in DynamoDB."
difficulty: advanced
tags: ["dynamodb", "transactions"]
order: 5
---

# DynamoDB Transactions

DynamoDB supports ACID transactions across multiple items and tables within a single AWS account and Region. Use them when multi-item atomicity matters; prefer single-item conditional writes when one item is enough.

## Conditional Writes

Optimistic concurrency without a full transaction.

```javascript
import { UpdateCommand } from "@aws-sdk/lib-dynamodb";

await docClient.send(new UpdateCommand({
  TableName: "Accounts",
  Key: { accountId: "acc-1" },
  UpdateExpression: "SET balance = balance - :amt",
  ConditionExpression: "balance >= :amt",
  ExpressionAttributeValues: { ":amt": 50 },
}));
```

```javascript
// Create-only insert
await docClient.send(new PutCommand({
  TableName: "Users",
  Item: { userId: "u-1", email: "a@x.com" },
  ConditionExpression: "attribute_not_exists(userId)",
}));
```

| Condition | Use |
|-----------|-----|
| `attribute_not_exists(pk)` | Idempotent create |
| `version = :v` | Optimistic locking |
| `balance >= :amt` | Guarded decrement |
| `attribute_exists(sk)` | Update-only |

## TransactWriteItems

All-or-nothing writes: up to **100 actions** across items (Put, Update, Delete, ConditionCheck).

```javascript
import { TransactWriteCommand } from "@aws-sdk/lib-dynamodb";

await docClient.send(new TransactWriteCommand({
  TransactItems: [
    {
      ConditionCheck: {
        TableName: "Accounts",
        Key: { accountId: "acc-from" },
        ConditionExpression: "balance >= :amt",
        ExpressionAttributeValues: { ":amt": 100 },
      },
    },
    {
      Update: {
        TableName: "Accounts",
        Key: { accountId: "acc-from" },
        UpdateExpression: "SET balance = balance - :amt",
        ExpressionAttributeValues: { ":amt": 100 },
      },
    },
    {
      Update: {
        TableName: "Accounts",
        Key: { accountId: "acc-to" },
        UpdateExpression: "SET balance = balance + :amt",
        ExpressionAttributeValues: { ":amt": 100 },
      },
    },
    {
      Put: {
        TableName: "Ledger",
        Item: {
          txId: "tx-9",
          from: "acc-from",
          to: "acc-to",
          amount: 100,
          createdAt: new Date().toISOString(),
        },
        ConditionExpression: "attribute_not_exists(txId)",
      },
    },
  ],
}));
```

## TransactGetItems

Atomic strongly consistent reads of multiple items.

```javascript
import { TransactGetCommand } from "@aws-sdk/lib-dynamodb";

const { Responses } = await docClient.send(new TransactGetCommand({
  TransactItems: [
    { Get: { TableName: "Accounts", Key: { accountId: "acc-1" } } },
    { Get: { TableName: "Accounts", Key: { accountId: "acc-2" } } },
  ],
}));
```

## Idempotency with ClientRequestToken

```javascript
await docClient.send(new TransactWriteCommand({
  ClientRequestToken: "idempotency-key-abc-123", // valid ~10 minutes
  TransactItems: [/* ... */],
}));
```

Retries with the same token are safe — DynamoDB returns the original outcome.

## Limits and Cost

| Constraint | Value |
|------------|-------|
| Max actions | 100 per transaction |
| Max data | 4 MB total |
| Same item twice | Not allowed in one transaction |
| Cross-Region | Not supported |
| Cost | 2x WCU/RCU vs non-transactional |

## Error Handling

```javascript
try {
  await docClient.send(new TransactWriteCommand({ TransactItems }));
} catch (err) {
  if (err.name === "TransactionCanceledException") {
    // Inspect CancellationReasons for ConditionCheckFailed, etc.
  }
  throw err;
}
```

| Reason | Meaning |
|--------|---------|
| `ConditionalCheckFailed` | Condition not met |
| `TransactionConflict` | Concurrent transaction overlap |
| `ValidationError` | Bad request shape |

## When to Use What

| Scenario | Approach |
|----------|----------|
| Single-item guard | Conditional write |
| Money transfer / multi-item invariants | TransactWrite |
| Duplicate submit protection | ClientRequestToken + unique Put |
| High-throughput independent items | Avoid transactions |

## Production Tips

1. **Prefer single-item conditionals** when possible — cheaper and faster.
2. **Always set `ClientRequestToken`** for user-facing multi-step commits.
3. **Design for conflicts** — retries and backoff are normal under contention.
4. **Keep transactions small** — fewer items means fewer conflicts.
5. **Don't update the same item twice** in one TransactWrite.
6. **Budget 2x capacity** for transactional APIs.
7. **Log cancellation reasons** — essential for diagnosing production failures.

## Common Pitfalls

| Pitfall | Impact | Fix |
|---------|--------|-----|
| Transaction for every write | Latency / cost | Narrow to true multi-item needs |
| Missing idempotency token | Double apply on retry | ClientRequestToken |
| Hot item contention | Frequent conflicts | Shard or serialize |
| Assuming cross-Region atomicity | Impossible | Per-Region design |
