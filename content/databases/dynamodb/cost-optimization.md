---
title: "DynamoDB Cost Optimization"
description: "On-demand vs provisioned capacity, autoscaling, DAX, item size tactics, and cost-control best practices."
difficulty: intermediate
tags: ["dynamodb", "cost-optimization"]
order: 7
---

# DynamoDB Cost Optimization

DynamoDB pricing is driven mainly by reads, writes, storage, indexes, streams, backups, and optional accelerators like DAX. Most savings come from access-pattern design, not only capacity mode choice.

## On-Demand vs Provisioned

| Mode | Pricing | Best For |
|------|---------|----------|
| **On-demand** | Per request | Spiky, unpredictable, new workloads |
| **Provisioned** | Reserved RCU/WCU (+ autoscaling) | Steady traffic, cost predictability |
| **Provisioned + reserved capacity** | Commit discount | Long-lived stable baselines |

```bash
# Switch to on-demand
aws dynamodb update-table \
  --table-name Orders \
  --billing-mode PAY_PER_REQUEST

# Switch to provisioned with autoscaling (conceptually)
aws dynamodb update-table \
  --table-name Orders \
  --billing-mode PROVISIONED \
  --provisioned-throughput ReadCapacityUnits=100,WriteCapacityUnits=50
```

**Rule of thumb:** start on-demand; move to provisioned when you can forecast a stable baseline and utilization stays high.

## Capacity Math

```
RCU: strongly consistent read of 4 KB = 1 RCU
     eventually consistent                 = 0.5 RCU
WCU: write of 1 KB                         = 1 WCU
Transactional read/write                   = 2x
```

```javascript
// Prefer eventually consistent when possible
await docClient.send(new GetCommand({
  TableName: "Products",
  Key: { category: "electronics", productId: "p1" },
  ConsistentRead: false,
}));
```

## Reduce Read/Write Waste

| Tactic | Savings |
|--------|---------|
| ProjectionExpression | Smaller payloads |
| Narrow GSIs (KEYS_ONLY / INCLUDE) | Less index WCU |
| Sparse GSIs | Fewer indexed items |
| Avoid Scan | Huge RCU reduction |
| Compress / split large attributes | Lower WCU per write |
| BatchGet / BatchWrite | Fewer round trips (not always cheaper) |

```javascript
await docClient.send(new QueryCommand({
  TableName: "Orders",
  KeyConditionExpression: "userId = :u",
  ProjectionExpression: "orderId, #s, total",
  ExpressionAttributeNames: { "#s": "status" },
  ExpressionAttributeValues: { ":u": "user-42" },
}));
```

## DAX (DynamoDB Accelerator)

In-memory cache for eventually consistent reads (microsecond latency).

```javascript
import { DynamoDBDocumentClient } from "@aws-sdk/lib-dynamodb";
// Configure Document client to use DAX endpoint for read-heavy paths
```

| Use DAX when | Avoid DAX when |
|--------------|----------------|
| Hot keys / read-heavy | Mostly writes |
| Microsecond cache needed | Strong consistency required |
| Repeated GetItem/Query | Rare unique keys |

DAX adds cluster cost — ensure cache hit rate justifies it versus application caching (ElastiCache).

## Storage and TTL

```javascript
await docClient.send(new UpdateCommand({
  TableName: "Sessions",
  Key: { sessionId: "s-1" },
  UpdateExpression: "SET #ttl = :exp, payload = :p",
  ExpressionAttributeNames: { "#ttl": "ttl" },
  ExpressionAttributeValues: {
    ":exp": Math.floor(Date.now() / 1000) + 86400,
    ":p": { userId: "u-1" },
  },
}));
```

Enable TTL to drop ephemeral items automatically and reduce storage + GSI size.

## Observability for Cost

| Metric | Why |
|--------|-----|
| `ConsumedReadCapacityUnits` | Spot wasteful reads |
| `ConsumedWriteCapacityUnits` | Spot write amplification |
| `ThrottledRequests` | Under-provisioning / hot keys |
| `SuccessfulRequestLatency` | Performance regressions |

Tag tables by service/environment and review Cost Explorer by usage type (`ReadRequestUnits`, `WriteRequestUnits`, storage).

## Production Tips

1. **Default to eventually consistent reads** unless correctness requires otherwise.
2. **Cull unused GSIs** — each write can pay for every index.
3. **Use TTL** for sessions, temp tokens, and time-bound records.
4. **Right-size item attributes** — don't store blobs DynamoDB doesn't need to query.
5. **Consider Standard-IA table class** for infrequently accessed data.
6. **Evaluate DAX only with measured hot-key read traffic**.
7. **Autoscaling targets ~70% utilization** on provisioned tables to absorb spikes.

## Cost Anti-Patterns

| Anti-Pattern | Impact | Fix |
|--------------|--------|-----|
| Scan-heavy APIs | Runaway RCU | Query + GSI redesign |
| Projection ALL GSIs | High WCU | INCLUDE / KEYS_ONLY |
| Strong reads everywhere | 2x read cost | Eventual where safe |
| Over-provisioned 24/7 | Idle spend | On-demand or autoscaling |
| Large items with frequent updates | Write amplification | Split cold attributes |
