---
title: "DynamoDB Overview"
description: "Introduction to Amazon DynamoDB architecture, core concepts, capacity modes, and when to choose it."
difficulty: beginner
tags: ["dynamodb", "overview"]
order: 1
---

# DynamoDB Overview

Amazon DynamoDB is a fully managed NoSQL key-value and document database built for single-digit millisecond performance at any scale. AWS handles partitioning, replication, and infrastructure so teams focus on access patterns and capacity.

## Core Concepts

| Concept | Description |
|---------|-------------|
| **Table** | Collection of items |
| **Item** | JSON-like record (up to 400 KB) |
| **Attribute** | Field on an item |
| **Partition key (PK)** | Required; determines partition placement |
| **Sort key (SK)** | Optional; enables ranges within a partition |
| **GSI / LSI** | Secondary indexes for alternate queries |
| **RCU / WCU** | Read/Write capacity units |

## Basic Operations (AWS CLI)

```bash
aws dynamodb create-table \
  --table-name Products \
  --attribute-definitions \
    AttributeName=category,AttributeType=S \
    AttributeName=productId,AttributeType=S \
  --key-schema \
    AttributeName=category,KeyType=HASH \
    AttributeName=productId,KeyType=RANGE \
  --billing-mode PAY_PER_REQUEST

aws dynamodb put-item \
  --table-name Products \
  --item '{
    "category": {"S": "electronics"},
    "productId": {"S": "prod-42"},
    "name": {"S": "Wireless Mouse"},
    "price": {"N": "29.99"}
  }'

aws dynamodb get-item \
  --table-name Products \
  --key '{"category":{"S":"electronics"},"productId":{"S":"prod-42"}}'
```

## SDK Example (Node.js)

```javascript
import { DynamoDBClient } from "@aws-sdk/client-dynamodb";
import { DynamoDBDocumentClient, GetCommand, PutCommand } from "@aws-sdk/lib-dynamodb";

const client = DynamoDBDocumentClient.from(new DynamoDBClient({ region: "us-east-1" }));

await client.send(new PutCommand({
  TableName: "Products",
  Item: {
    category: "electronics",
    productId: "prod-42",
    name: "Wireless Mouse",
    price: 29.99,
  },
}));

const { Item } = await client.send(new GetCommand({
  TableName: "Products",
  Key: { category: "electronics", productId: "prod-42" },
}));
```

## Capacity Modes

| Mode | Description | Best For |
|------|-------------|----------|
| **On-demand** | Pay per request | Spiky / unpredictable traffic |
| **Provisioned** | Reserved RCU/WCU (+ autoscaling) | Steady, predictable workloads |

```
1 RCU  = 1 strongly consistent read of ≤4 KB/s
         (or 2 eventually consistent reads)
1 WCU  = 1 write of ≤1 KB/s
```

## Architecture Highlights

- Data is partitioned by hash of the partition key across storage nodes.
- Each item is replicated across multiple Availability Zones.
- No servers to patch; scaling is horizontal and automatic (with design limits).

## When to Use DynamoDB

**Good fit:**
- High-scale OLTP with known access patterns
- Serverless apps (Lambda + API Gateway)
- Session stores, user profiles, gaming, IoT metadata
- Workloads needing predictable low latency

**Consider alternatives when:**
- Ad-hoc analytics and flexible joins dominate
- Multi-item relational integrity is complex without transactions
- Teams need rich SQL reporting without pipelines to warehouses

## Production Tips

1. **Design for access patterns first** — DynamoDB is not schema-flexible for arbitrary queries.
2. **Choose partition keys with high cardinality** to avoid hot partitions.
3. **Start on-demand** if traffic is unknown; switch to provisioned when stable.
4. **Use the Document Client** to avoid manual type descriptors.
5. **Enable Point-in-Time Recovery (PITR)** for production tables.
6. **Monitor `ConsumedReadCapacityUnits` / throttling** in CloudWatch.
7. **Keep items well under 400 KB** — large items amplify cost and latency.

## Key Takeaways

DynamoDB trades query flexibility for operational simplicity and scale. Success depends on single-table (or carefully partitioned multi-table) design aligned to real access patterns, plus disciplined capacity and cost monitoring.
