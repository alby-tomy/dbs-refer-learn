---
title: "MongoDB Transactions"
description: "Multi-document ACID transactions, session management, and transactional patterns in MongoDB."
difficulty: advanced
tags: ["mongodb", "transactions"]
order: 6
---

# MongoDB Transactions

MongoDB supports multi-document ACID transactions on replica sets and sharded clusters (since version 4.0). Transactions provide atomicity across multiple documents, collections, and databases.

## Prerequisites

- **Replica set or sharded cluster** — transactions are not supported on standalone instances.
- **WiredTiger storage engine** (default since 3.2).
- Transactions have a **default 60-second lifetime** (configurable).

## Basic Transaction (Shell)

```javascript
const session = db.getMongo().startSession()
session.startTransaction()

try {
  const orders = session.getDatabase("shop").orders
  const inventory = session.getDatabase("shop").inventory

  // Deduct inventory
  const result = inventory.updateOne(
    { sku: "ABC-123", quantity: { $gte: 2 } },
    { $inc: { quantity: -2 } },
    { session }
  )

  if (result.modifiedCount === 0) {
    throw new Error("Insufficient inventory")
  }

  // Create order
  orders.insertOne({
    customerId: "cust-42",
    items: [{ sku: "ABC-123", quantity: 2, price: 19.99 }],
    total: 39.98,
    status: "confirmed",
    createdAt: new Date()
  }, { session })

  session.commitTransaction()
} catch (error) {
  session.abortTransaction()
  print("Transaction aborted:", error.message)
} finally {
  session.endSession()
}
```

## Transaction Options

```javascript
session.startTransaction({
  readConcern: { level: "snapshot" },
  writeConcern: { w: "majority" },
  readPreference: "primary",
  maxCommitTimeMS: 30000
})
```

## Driver Example (Python)

```python
from pymongo import MongoClient

client = MongoClient("mongodb://localhost:27017")

with client.start_session() as session:
    with session.start_transaction():
        db = client.shop
        result = db.inventory.update_one(
            {"sku": "ABC-123", "quantity": {"$gte": 2}},
            {"$inc": {"quantity": -2}},
            session=session
        )
        if result.modified_count == 0:
            raise Exception("Insufficient inventory")

        db.orders.insert_one({
            "customerId": "cust-42",
            "items": [{"sku": "ABC-123", "quantity": 2}],
            "status": "confirmed"
        }, session=session)
```

## Single-Document Atomicity

Remember: **single-document operations are always atomic**. Transactions are only needed when multiple documents must succeed or fail together.

```javascript
// This is atomic without a transaction
db.accounts.updateOne(
  { _id: "account-1" },
  { $inc: { balance: -100 }, $push: { transactions: { amount: -100, date: new Date() } } }
)
```

## Common Transactional Patterns

### Transfer Between Accounts

```javascript
function transfer(fromId, toId, amount) {
  const session = db.getMongo().startSession()
  session.startTransaction()
  try {
    const accounts = session.getDatabase("bank").accounts
    const debit = accounts.updateOne(
      { _id: fromId, balance: { $gte: amount } },
      { $inc: { balance: -amount } },
      { session }
    )
    if (debit.modifiedCount === 0) throw new Error("Insufficient funds")

    accounts.updateOne(
      { _id: toId },
      { $inc: { balance: amount } },
      { session }
    )
    session.commitTransaction()
  } catch (e) {
    session.abortTransaction()
    throw e
  } finally {
    session.endSession()
  }
}
```

### Saga Pattern (Alternative)

For long-running workflows, consider the **saga pattern** with compensating transactions instead of holding a MongoDB transaction open.

```javascript
// Step 1: Reserve inventory (compensate: release reservation)
// Step 2: Charge payment (compensate: refund)
// Step 3: Create shipment (compensate: cancel shipment)
```

## When to Use Transactions

| Scenario | Use Transactions? |
|----------|-------------------|
| Single document update | No — already atomic |
| Order + inventory deduction | Yes |
| Financial transfers | Yes |
| Multi-collection consistency | Yes |
| Long-running batch jobs | No — use saga or idempotent steps |
| High-throughput writes | Avoid — transactions add overhead |

## Production Tips

1. **Keep transactions short** — long transactions hold locks and increase conflict rates.
2. **Design to minimize transactions** — embed related data when possible to use single-document atomicity.
3. **Handle transient errors** — retry on `TransientTransactionError` and `UnknownTransactionCommitResult`.
4. **Use appropriate write concern** — `w: "majority"` for durability guarantees.
5. **Monitor `transactions.totalPrepared`** and `transactions.currentActive` server metrics.
6. **Avoid transactions on secondaries** — all transactional reads/writes go to the primary.
7. **Test abort paths** — ensure your application correctly handles and logs aborted transactions.

```javascript
// Retry logic for transient errors (driver pseudocode)
async function withRetry(fn, maxRetries = 3) {
  for (let i = 0; i < maxRetries; i++) {
    try {
      return await fn()
    } catch (e) {
      if (!e.hasErrorLabel("TransientTransactionError")) throw e
    }
  }
}
```

## Performance Considerations

- Transactions add ~15-30% overhead compared to non-transactional writes.
- Oplog entries are generated for each operation within the transaction.
- On sharded clusters, transactions involving multiple shards use two-phase commit.
- Document-level locking can cause write conflicts under high concurrency on the same documents.

## Limitations

- Maximum transaction time: 60 seconds (default).
- Maximum transaction size: 16 MB of changes.
- Cannot create/drop collections or indexes within a transaction.
- Cannot use `$out` or `$merge` in aggregation within a transaction.
