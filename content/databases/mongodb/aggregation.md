---
title: "MongoDB Aggregation"
description: "Aggregation pipeline stages, grouping, lookups, and analytics patterns for MongoDB data processing."
difficulty: intermediate
tags: ["mongodb", "aggregation"]
order: 4
---

# MongoDB Aggregation

The aggregation framework processes documents through a pipeline of stages, transforming and analyzing data server-side. It is MongoDB's equivalent of SQL `GROUP BY`, `JOIN`, and window functions.

## Pipeline Basics

```javascript
use ecommerce

db.orders.aggregate([
  // Stage 1: Filter
  { $match: { status: "completed", createdAt: { $gte: ISODate("2025-01-01") } } },

  // Stage 2: Unwind array into individual documents
  { $unwind: "$items" },

  // Stage 3: Group and aggregate
  {
    $group: {
      _id: "$items.category",
      totalRevenue: { $sum: { $multiply: ["$items.price", "$items.quantity"] } },
      orderCount: { $sum: 1 },
      avgItemPrice: { $avg: "$items.price" }
    }
  },

  // Stage 4: Sort results
  { $sort: { totalRevenue: -1 } },

  // Stage 5: Limit
  { $limit: 10 }
])
```

## Common Stages

| Stage | Purpose |
|-------|---------|
| `$match` | Filter documents (place early to reduce work) |
| `$project` | Reshape fields, compute expressions |
| `$group` | Aggregate by key |
| `$sort` | Order results |
| `$limit` / `$skip` | Pagination |
| `$unwind` | Deconstruct arrays |
| `$lookup` | Left outer join with another collection |
| `$addFields` | Add computed fields without removing others |
| `$facet` | Multiple pipelines in parallel |

## $lookup (Join)

```javascript
db.orders.aggregate([
  { $match: { status: "completed" } },
  {
    $lookup: {
      from: "customers",
      localField: "customerId",
      foreignField: "_id",
      as: "customer"
    }
  },
  { $unwind: "$customer" },
  {
    $project: {
      orderId: "$_id",
      customerName: "$customer.name",
      total: 1,
      itemCount: { $size: "$items" }
    }
  }
])
```

## $group Accumulators

```javascript
db.events.aggregate([
  {
    $group: {
      _id: { userId: "$userId", day: { $dateToString: { format: "%Y-%m-%d", date: "$timestamp" } } },
      eventCount: { $sum: 1 },
      uniquePages: { $addToSet: "$page" },
      firstEvent: { $min: "$timestamp" },
      lastEvent: { $max: "$timestamp" },
      events: { $push: { type: "$type", page: "$page" } }
    }
  }
])
```

## $facet for Multi-Dimensional Reports

```javascript
db.products.aggregate([
  { $match: { active: true } },
  {
    $facet: {
      byCategory: [
        { $group: { _id: "$category", count: { $sum: 1 }, avgPrice: { $avg: "$price" } } },
        { $sort: { count: -1 } }
      ],
      priceRanges: [
        {
          $bucket: {
            groupBy: "$price",
            boundaries: [0, 25, 50, 100, 500],
            default: "500+",
            output: { count: { $sum: 1 } }
          }
        }
      ],
      topRated: [
        { $sort: { rating: -1 } },
        { $limit: 5 },
        { $project: { name: 1, rating: 1, price: 1 } }
      ]
    }
  }
])
```

## Time-Series Aggregation

```javascript
db.metrics.aggregate([
  {
    $match: {
      sensorId: "temp-01",
      timestamp: { $gte: ISODate("2025-06-01"), $lt: ISODate("2025-07-01") }
    }
  },
  {
    $group: {
      _id: {
        $dateTrunc: { date: "$timestamp", unit: "hour" }
      },
      avgTemp: { $avg: "$value" },
      maxTemp: { $max: "$value" },
      minTemp: { $min: "$value" },
      readings: { $sum: 1 }
    }
  },
  { $sort: { _id: 1 } }
])
```

## When to Use Aggregation

| Use Case | Approach |
|----------|----------|
| Dashboard metrics | `$match` → `$group` → `$sort` |
| Denormalized reports | `$lookup` to join related collections |
| Data transformation for export | `$project` + `$out` or `$merge` |
| Faceted search results | `$facet` for parallel aggregations |
| Time-series rollups | `$dateTrunc` or `$dateToString` grouping |

## Production Tips

1. **Place `$match` first** — reduces documents flowing through the pipeline.
2. **Index fields used in `$match` and `$sort`** — aggregation benefits from indexes just like `find()`.
3. **Use `allowDiskUse: true`** for pipelines exceeding 100 MB memory limit.
4. **Prefer `$merge` over `$out`** for incremental upserts into target collections.
5. **Avoid `$unwind` on large arrays** without prior `$match` — it multiplies document count.
6. **Use `$lookup` with pipeline syntax** for correlated subqueries and filtered joins.
7. **Monitor with `explain("executionStats")`** on aggregation pipelines.

```javascript
db.orders.aggregate([...], { allowDiskUse: true })
```

## $merge for Incremental Updates

```javascript
db.dailySales.aggregate([
  { $match: { date: ISODate("2025-07-15") } },
  { $group: { _id: "$productId", unitsSold: { $sum: "$quantity" }, revenue: { $sum: "$amount" } } },
  {
    $merge: {
      into: "productSalesSummary",
      on: "_id",
      whenMatched: "merge",
      whenNotMatched: "insert"
    }
  }
])
```

## Aggregation vs. Map-Reduce

Aggregation pipelines have replaced Map-Reduce for virtually all use cases. Map-Reduce is deprecated — use aggregation or `$function` for custom JavaScript logic.
