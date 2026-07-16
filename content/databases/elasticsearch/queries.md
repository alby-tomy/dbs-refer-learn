---
title: "Elasticsearch Queries"
description: "Query DSL fundamentals: match, term, bool, filters, sorting, pagination, and query vs filter context."
difficulty: intermediate
tags: ["elasticsearch", "queries"]
order: 2
---

# Elasticsearch Queries

Elasticsearch Query DSL is a JSON language for full-text and structured retrieval. Understanding `match` vs `term` and query vs filter context is essential for correct results and performance.

## Match Query (Full Text)

Analyzes the input and searches the inverted index.

```http
GET /products/_search
{
  "query": {
    "match": {
      "name": {
        "query": "wireless bluetooth mouse",
        "operator": "and"
      }
    }
  }
}
```

```http
GET /articles/_search
{
  "query": {
    "multi_match": {
      "query": "cassandra consistency",
      "fields": ["title^3", "body"],
      "type": "best_fields"
    }
  }
}
```

## Term Query (Exact Value)

No analysis — use on `keyword`, numeric, boolean, or date fields.

```http
GET /products/_search
{
  "query": {
    "term": { "category": "electronics" }
  }
}

GET /products/_search
{
  "query": {
    "terms": { "category": ["electronics", "accessories"] }
  }
}
```

Do **not** use `term` on analyzed `text` fields unless you intentionally query tokens.

## Bool Query

Compose must / should / must_not / filter clauses.

```http
GET /products/_search
{
  "query": {
    "bool": {
      "must": [
        { "match": { "name": "mouse" } }
      ],
      "filter": [
        { "term": { "category": "electronics" } },
        { "range": { "price": { "gte": 10, "lte": 50 } } }
      ],
      "must_not": [
        { "term": { "discontinued": true } }
      ],
      "should": [
        { "term": { "brand": "Logitech" } }
      ],
      "minimum_should_match": 0
    }
  }
}
```

| Clause | Scoring | Use |
|--------|---------|-----|
| **must** | Yes | Required matches |
| **should** | Yes | Boost / optional relevance |
| **must_not** | No | Exclusions |
| **filter** | No | Exact constraints (cacheable) |

## Query vs Filter Context

```http
# Prefer filters for exact constraints — faster, cacheable, no score
{
  "query": {
    "bool": {
      "must": { "match": { "description": "ergonomic" } },
      "filter": { "term": { "inStock": true } }
    }
  }
}
```

## Sorting and Pagination

```http
GET /orders/_search
{
  "query": { "term": { "userId": "user-42" } },
  "sort": [
    { "createdAt": "desc" },
    { "_id": "asc" }
  ],
  "size": 20,
  "search_after": ["2025-07-15T10:00:00Z", "ord-100"]
}
```

| Pagination | Guidance |
|------------|----------|
| `from` + `size` | OK for shallow pages; costly when deep |
| `search_after` | Preferred for deep pagination |
| Point-in-Time (PIT) | Stable sorting across changing indexes |

## Useful Query Types

```http
# Range
{ "range": { "price": { "gte": 20, "lt": 100 } } }

# Exists
{ "exists": { "field": "discount" } }

# Prefix (keyword)
{ "prefix": { "sku": "ABC-" } }

# IDs
{ "ids": { "values": ["prod-1", "prod-2"] } }
```

## Production Tips

1. **Put exact constraints in `filter`** — reserve `must`/`should` for relevance.
2. **Use `keyword` subfields** for aggregations and exact matches on text.
3. **Prefer `search_after`** over large `from` offsets.
4. **Limit `_source` fields** in heavy traffic queries.
5. **Cap `size`** — huge result windows hurt coordinating nodes.
6. **Validate with `_validate/query` and profile API** when debugging relevance.
7. **Avoid leading-wildcard queries** (`*phone`) on hot paths.

```http
GET /products/_search
{
  "_source": ["name", "price", "category"],
  "query": { "match": { "name": "mouse" } }
}
```

## Common Pitfalls

| Pitfall | Impact | Fix |
|---------|--------|-----|
| `term` on `text` field | Empty/odd results | Use `match` or `.keyword` |
| Scoring filters in `must` | Wasted CPU | Move to `filter` |
| Deep `from: 100000` | High latency | `search_after` / PIT |
| Unbounded size | OOM risk | Paginate |
