---
title: "DynamoDB Streams"
description: "DynamoDB Streams, stream view types, Lambda triggers, shard iteration, and change-data-capture patterns."
difficulty: intermediate
tags: ["dynamodb", "streams"]
order: 6
---

# DynamoDB Streams

DynamoDB Streams capture item-level changes in near real time as an ordered flow of stream records per shard. Common uses include materialized views, search indexing, cache invalidation, and cross-table fan-out.

## Enabling Streams

```bash
aws dynamodb update-table \
  --table-name Orders \
  --stream-specification StreamEnabled=true,StreamViewType=NEW_AND_OLD_IMAGES
```

| StreamViewType | Payload |
|----------------|---------|
| **KEYS_ONLY** | Only key attributes |
| **NEW_IMAGE** | Item after change |
| **OLD_IMAGE** | Item before change |
| **NEW_AND_OLD_IMAGES** | Both (best for diffs) |

Streams retain records for **24 hours**.

## Stream Record Shape

```json
{
  "eventID": "c4ca...",
  "eventName": "MODIFY",
  "eventSource": "aws:dynamodb",
  "dynamodb": {
    "Keys": { "userId": { "S": "user-42" }, "orderId": { "S": "ord-1" } },
    "NewImage": { "status": { "S": "SHIPPED" }, "total": { "N": "99.5" } },
    "OldImage": { "status": { "S": "OPEN" }, "total": { "N": "99.5" } },
    "SequenceNumber": "111",
    "StreamViewType": "NEW_AND_OLD_IMAGES"
  }
}
```

`eventName` is `INSERT`, `MODIFY`, or `REMOVE`.

## Lambda Trigger Pattern

```javascript
export const handler = async (event) => {
  for (const record of event.Records) {
    const name = record.eventName;
    const keys = record.dynamodb.Keys;
    const neu = record.dynamodb.NewImage;
    const old = record.dynamodb.OldImage;

    if (name === "INSERT" || name === "MODIFY") {
      await indexToOpenSearch(neu);
    } else if (name === "REMOVE") {
      await deleteFromOpenSearch(keys);
    }
  }
};
```

Wire the event source mapping with parallelization and batch size tuned to downstream capacity.

```bash
aws lambda create-event-source-mapping \
  --function-name OrderIndexer \
  --event-source-arn arn:aws:dynamodb:us-east-1:123:table/Orders/stream/2025-07-01T00:00:00.000 \
  --starting-position LATEST \
  --batch-size 100 \
  --maximum-retry-attempts 3
```

## Ordering and Shards

- Records for the **same partition key** are ordered within a shard.
- There is **no global order** across the whole table.
- Shard splits occur as throughput grows; consumers must follow parent/child shards.

```javascript
// Low-level Kinesis-style iteration (usually prefer Lambda)
import {
  DescribeStreamCommand,
  GetShardIteratorCommand,
  GetRecordsCommand,
} from "@aws-sdk/client-dynamodb-streams";
```

## Common Use Cases

| Pattern | Approach |
|---------|----------|
| Sync to Elasticsearch / OpenSearch | Lambda writes on INSERT/MODIFY/REMOVE |
| Invalidate Redis cache | Delete keys on MODIFY/REMOVE |
| Aggregate counters | Stream → Lambda → UpdateItem |
| Cross-table denormalization | Dual-write via stream consumer |
| Audit / event bus | Stream → EventBridge / Kinesis |

## Idempotent Consumers

At-least-once delivery means duplicates happen.

```javascript
await docClient.send(new PutCommand({
  TableName: "ProcessedEvents",
  Item: { eventId: record.eventID, ttl: expireAt },
  ConditionExpression: "attribute_not_exists(eventId)",
}));
// If conditional fails, skip — already processed
```

## Production Tips

1. **Use `NEW_AND_OLD_IMAGES`** when you need diffs or selective updates.
2. **Make Lambda handlers idempotent** — duplicates are expected.
3. **Tune batch size and parallelization** to avoid overwhelming downstream systems.
4. **Handle partial batch failures** with `ReportBatchItemFailures` where supported.
5. **Monitor iterator age** — growing lag means consumers are behind.
6. **Remember 24-hour retention** — outages longer than that risk data loss for consumers.
7. **Don't use streams as a queue replacement** for long workflows — fan out to SQS/Step Functions.

## Common Pitfalls

| Pitfall | Impact | Fix |
|---------|--------|-----|
| Non-idempotent consumer | Duplicate side effects | Dedupe on eventID |
| Assuming global order | Incorrect aggregates | Partition-key scoped logic |
| Heavy sync work in Lambda | Timeouts / lag | Async fan-out to SQS |
| KEYS_ONLY when needing body | Extra GetItem storm | NEW_IMAGE / BOTH |
| Ignoring REMOVE events | Stale search/cache | Handle deletes |
