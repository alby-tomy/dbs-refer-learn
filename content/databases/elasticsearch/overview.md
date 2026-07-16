---
title: "Elasticsearch Overview"
description: "Introduction to Elasticsearch architecture, indexes, documents, REST APIs, and when to choose it."
difficulty: beginner
tags: ["elasticsearch", "overview"]
order: 1
---

# Elasticsearch Overview

Elasticsearch is a distributed search and analytics engine built on Apache Lucene. It stores JSON documents, indexes them for fast full-text search, and scales horizontally across shards and replicas.

## Core Concepts

| Concept | Description |
|---------|-------------|
| **Cluster** | One or more nodes working together |
| **Node** | Single Elasticsearch instance |
| **Index** | Collection of documents (like a database table) |
| **Document** | JSON object stored in an index |
| **Shard** | Horizontal slice of an index |
| **Replica** | Copy of a primary shard for HA and read scale |
| **Mapping** | Schema defining field types and analyzers |

## Basic Operations

```http
PUT /products
{
  "settings": {
    "number_of_shards": 3,
    "number_of_replicas": 1
  },
  "mappings": {
    "properties": {
      "name": { "type": "text" },
      "category": { "type": "keyword" },
      "price": { "type": "float" },
      "createdAt": { "type": "date" }
    }
  }
}

POST /products/_doc/prod-42
{
  "name": "Wireless Mouse",
  "category": "electronics",
  "price": 29.99,
  "createdAt": "2025-07-15T10:00:00Z"
}

GET /products/_doc/prod-42

GET /products/_search
{
  "query": {
    "match": { "name": "wireless mouse" }
  }
}
```

## Cluster Health

```bash
GET /_cluster/health
GET /_cat/indices?v
GET /_cat/nodes?v
```

| Status | Meaning |
|--------|---------|
| **green** | All primary and replica shards allocated |
| **yellow** | Primaries OK; some replicas unassigned |
| **red** | At least one primary missing |

## Architecture Snapshot

```
Client → Coordinating node → Query primary/replica shards → Merge hits → Response
```

Documents are routed to primary shards (default: hash of `_id`), then replicated asynchronously to replica shards.

## When to Use Elasticsearch

**Good fit:**
- Full-text search, autocomplete, relevance ranking
- Log and metrics analytics (ELK / Elastic Stack)
- Product catalogs and content discovery
- Near real-time search over large document sets

**Consider alternatives when:**
- Primary need is transactional OLTP with strong relational integrity
- Simple key-value lookups (DynamoDB / Redis may suffice)
- Exact analytical warehouse SQL is the main workload (consider a warehouse)

## Client Example (Node.js)

```javascript
import { Client } from "@elastic/elasticsearch";

const client = new Client({ node: process.env.ELASTICSEARCH_URL });

await client.index({
  index: "products",
  id: "prod-42",
  document: {
    name: "Wireless Mouse",
    category: "electronics",
    price: 29.99,
  },
  refresh: true, // wait for search visibility (slower writes)
});

const result = await client.search({
  index: "products",
  query: { match: { name: "mouse" } },
});
```

## Production Tips

1. **Define mappings explicitly** — dynamic mapping surprises hurt later.
2. **Separate hot data indexes** with ILM for logs and time-series.
3. **Never expose Elasticsearch to the public internet** without auth/TLS.
4. **Monitor heap, disk watermarks, and cluster status** continuously.
5. **Use `refresh` sparingly** — forcing refresh on every write kills throughput.
6. **Size shards thoughtfully** — prefer tens of GB per shard, not thousands of tiny shards.
7. **Back up with snapshots** to object storage (S3, GCS, Azure Blob).

## Key Takeaways

Elasticsearch excels at search and analytics over documents, not as a general-purpose primary database. Treat mappings, shard strategy, and cluster operations as first-class design concerns.
