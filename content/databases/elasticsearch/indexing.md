---
title: "Elasticsearch Indexing"
description: "Mappings, analyzers, dynamic templates, reindexing, aliases, and indexing best practices."
difficulty: intermediate
tags: ["elasticsearch", "indexing"]
order: 3
---

# Elasticsearch Indexing

Indexing defines how documents are stored and searched. Explicit mappings and analyzers prevent costly reindexing later and make relevance predictable.

## Mappings

```http
PUT /products
{
  "mappings": {
    "properties": {
      "name": {
        "type": "text",
        "fields": {
          "keyword": { "type": "keyword", "ignore_above": 256 }
        }
      },
      "category": { "type": "keyword" },
      "price": { "type": "scaled_float", "scaling_factor": 100 },
      "tags": { "type": "keyword" },
      "description": { "type": "text", "analyzer": "english" },
      "location": { "type": "geo_point" },
      "createdAt": { "type": "date" }
    }
  }
}
```

| Type | Use |
|------|-----|
| **text** | Full-text search (analyzed) |
| **keyword** | Exact match, sort, aggregations |
| **numeric / date** | Ranges and sorts |
| **boolean / geo_*** | Structured filters |
| **nested / object** | Complex JSON shapes |

## Analyzers

```http
PUT /articles
{
  "settings": {
    "analysis": {
      "analyzer": {
        "product_analyzer": {
          "tokenizer": "standard",
          "filter": ["lowercase", "asciifolding", "product_stemmer"]
        }
      },
      "filter": {
        "product_stemmer": { "type": "stemmer", "language": "english" }
      }
    }
  },
  "mappings": {
    "properties": {
      "title": { "type": "text", "analyzer": "product_analyzer" }
    }
  }
}

POST /articles/_analyze
{
  "analyzer": "product_analyzer",
  "text": "Wireless Mice"
}
```

Index-time analyzer tokens are what queries must match (query-time analyzer should usually align).

## Dynamic Mapping Controls

```http
PUT /events
{
  "mappings": {
    "dynamic": "strict",
    "properties": {
      "eventType": { "type": "keyword" },
      "payload": { "type": "object", "enabled": false }
    }
  }
}
```

| `dynamic` | Behavior |
|-----------|----------|
| `true` | Auto-add fields (default) |
| `runtime` | Runtime fields only |
| `false` | Ignore new fields |
| `strict` | Reject unknown fields |

## Bulk Indexing

```http
POST /_bulk
{ "index": { "_index": "products", "_id": "1" } }
{ "name": "Mouse", "price": 29.99 }
{ "index": { "_index": "products", "_id": "2" } }
{ "name": "Keyboard", "price": 49.99 }
```

```javascript
await client.bulk({
  refresh: false,
  operations: items.flatMap((doc) => [
    { index: { _index: "products", _id: doc.id } },
    doc,
  ]),
});
```

## Reindexing and Aliases

```http
POST /_reindex
{
  "source": { "index": "products_v1" },
  "dest": { "index": "products_v2" }
}

POST /_aliases
{
  "actions": [
    { "remove": { "index": "products_v1", "alias": "products" } },
    { "add": { "index": "products_v2", "alias": "products" } }
  ]
}
```

Always write/read through aliases so mapping changes can blue/green cut over.

## Production Tips

1. **Disable unwanted dynamic mapping** in production indexes (`strict` or templates).
2. **Multi-fields (`text` + `.keyword`)** cover search and aggregations.
3. **Use aliases for zero-downtime reindex** cutovers.
4. **Bulk with refresh disabled**; refresh periodically or rely on default interval.
5. **Set `ignore_above` on keywords** to avoid huge unique terms.
6. **Store large blobs outside ES** — index metadata/pointers only when possible.
7. **Test analyzers with `_analyze`** before shipping relevance changes.

## Common Mistakes

| Mistake | Impact | Fix |
|---------|--------|-----|
| Everything as `text` | Broken aggs/sorts | Add keyword multi-fields |
| Mapping explosion from dynamic | Cluster instability | Templates + strict |
| Reindex without alias | Downtime / dual writes | Alias swap |
| Refresh=true per document | Write collapse | Bulk + default refresh |
| Changing field type in place | Impossible | New index + reindex |
