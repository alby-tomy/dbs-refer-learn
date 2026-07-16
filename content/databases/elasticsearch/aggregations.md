---
title: "Elasticsearch Aggregations"
description: "Metrics and bucket aggregations, nested aggs, pipeline aggregations, and analytics query patterns."
difficulty: intermediate
tags: ["elasticsearch", "aggregations"]
order: 4
---

# Elasticsearch Aggregations

Aggregations compute analytics over query matches — counts, averages, histograms, and multi-dimensional breakdowns — without exporting raw data.

## Metrics Aggregations

```http
GET /orders/_search
{
  "size": 0,
  "query": { "term": { "status": "paid" } },
  "aggs": {
    "revenue": { "sum": { "field": "total" } },
    "avg_order": { "avg": { "field": "total" } },
    "order_count": { "value_count": { "field": "orderId" } },
    "price_stats": { "stats": { "field": "total" } }
  }
}
```

| Metric | Purpose |
|--------|---------|
| `sum` / `avg` / `min` / `max` | Basic measures |
| `stats` / `extended_stats` | Bundle of stats |
| `cardinality` | Approximate distinct count |
| `percentiles` | Latency / distribution tails |
| `top_hits` | Sample documents per bucket |

## Bucket Aggregations

```http
GET /orders/_search
{
  "size": 0,
  "aggs": {
    "by_status": {
      "terms": { "field": "status", "size": 20 },
      "aggs": {
        "revenue": { "sum": { "field": "total" } }
      }
    }
  }
}
```

```http
GET /orders/_search
{
  "size": 0,
  "aggs": {
    "sales_per_day": {
      "date_histogram": {
        "field": "createdAt",
        "calendar_interval": "day",
        "min_doc_count": 0
      },
      "aggs": {
        "revenue": { "sum": { "field": "total" } }
      }
    }
  }
}
```

| Bucket | Use |
|--------|-----|
| `terms` | Top values of a keyword field |
| `date_histogram` | Time series |
| `histogram` | Numeric intervals |
| `range` / `date_range` | Custom ranges |
| `filters` | Named filter buckets |
| `composite` | Paginated multi-bucket scans |

## Nested Aggregation Trees

```http
GET /products/_search
{
  "size": 0,
  "aggs": {
    "by_category": {
      "terms": { "field": "category" },
      "aggs": {
        "price_ranges": {
          "range": {
            "field": "price",
            "ranges": [
              { "to": 25 },
              { "from": 25, "to": 100 },
              { "from": 100 }
            ]
          },
          "aggs": {
            "avg_rating": { "avg": { "field": "rating" } }
          }
        }
      }
    }
  }
}
```

## Composite Aggregation (Pagination)

```http
GET /events/_search
{
  "size": 0,
  "aggs": {
    "pages": {
      "composite": {
        "size": 1000,
        "sources": [
          { "user": { "terms": { "field": "userId" } } },
          { "day": { "date_histogram": { "field": "@timestamp", "calendar_interval": "day" } } }
        ]
      }
    }
  }
}
# Pass aggs.pages.after_key on subsequent requests
```

Prefer `composite` over huge `terms` sizes for exporting all buckets.

## Pipeline Aggregations

```http
GET /orders/_search
{
  "size": 0,
  "aggs": {
    "sales_per_day": {
      "date_histogram": { "field": "createdAt", "calendar_interval": "day" },
      "aggs": {
        "revenue": { "sum": { "field": "total" } },
        "revenue_deriv": {
          "derivative": { "buckets_path": "revenue" }
        }
      }
    }
  }
}
```

## Filter Then Aggregate

```http
GET /orders/_search
{
  "size": 0,
  "query": {
    "bool": {
      "filter": [
        { "term": { "country": "US" } },
        { "range": { "createdAt": { "gte": "now-30d/d" } } }
      ]
    }
  },
  "aggs": {
    "by_category": { "terms": { "field": "category" } }
  }
}
```

## Production Tips

1. **Set `size: 0`** when you only need aggregations — skip hit fetching.
2. **Aggregate on `keyword` / numeric fields**, not analyzed `text`.
3. **Bound `terms` size** — high cardinality can explode memory.
4. **Use `composite` for exhaustive bucket export**.
5. **Filter early** to shrink the doc set before heavy aggs.
6. **Watch circuit breakers** — large aggs are a top OOM cause.
7. **Prefer approximate cardinality** (`cardinality`) over exact distinct at scale.

## Common Pitfalls

| Pitfall | Impact | Fix |
|---------|--------|-----|
| Agg on `text` field | Errors / wrong buckets | Use `.keyword` |
| `terms.size: 100000` | Heap pressure | composite / reduce size |
| Returning hits + heavy aggs | Latency | `size: 0` |
| High-cardinality terms on hot path | Slow searches | Pre-aggregate / rollups |
