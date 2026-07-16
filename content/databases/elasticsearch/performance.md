---
title: "Elasticsearch Performance"
description: "Bulk indexing, refresh/flush tuning, caching, circuit breakers, slow logs, and search performance tactics."
difficulty: advanced
tags: ["elasticsearch", "performance"]
order: 7
---

# Elasticsearch Performance

Elasticsearch performance splits into indexing throughput and search latency. Tune each with different levers: bulk size, refresh interval, shard layout, caches, and query shape.

## Bulk Indexing

```javascript
const BULK_SIZE = 2000;
const operations = [];

for (const doc of documents) {
  operations.push({ index: { _index: "events", _id: doc.id } });
  operations.push(doc);
  if (operations.length >= BULK_SIZE * 2) {
    await client.bulk({ operations, refresh: false });
    operations.length = 0;
  }
}
```

| Lever | Guidance |
|-------|----------|
| Bulk size | Often 5–15 MB per request (test empirically) |
| Parallel bulk workers | Scale with indexing nodes / I/O |
| `refresh` | Keep `false` during ingest |
| `refresh_interval` | Raise during heavy load (e.g. `30s`) |

```http
PUT /events/_settings
{
  "index": {
    "refresh_interval": "30s",
    "number_of_replicas": 0
  }
}
# After load: restore replicas + refresh_interval
```

## Refresh, Flush, Merge

```
Index buffer → refresh → searchable segments → flush → Lucene commit → merge
```

```http
POST /events/_refresh
POST /events/_forcemerge?max_num_segments=1  # only on read-only indices
```

Force-merge writable hot indexes can hurt ingest — reserve for warm/cold.

## Search Performance

```http
GET /products/_search
{
  "_source": ["name", "price"],
  "query": {
    "bool": {
      "must": { "match": { "name": "mouse" } },
      "filter": [
        { "term": { "category": "electronics" } },
        { "range": { "price": { "lte": 50 } } }
      ]
    }
  },
  "size": 20,
  "timeout": "2s"
}
```

| Tactic | Why |
|--------|-----|
| Filter context | Cacheable, no scoring |
| Slim `_source` | Less network/CPU |
| Avoid deep `from` | Use `search_after` |
| Keyword fields for aggs | Prevent fielddata blowups |
| Request cache | Repeated expensive searches/aggs |

```http
PUT /products/_settings
{
  "index": {
    "requests.cache.enable": true
  }
}
```

## Caching Layers

| Cache | Caches |
|-------|--------|
| **Node query cache** | Filter bits |
| **Shard request cache** | Full search responses (size 0 + aggs) |
| **Fielddata** | Text aggs (avoid — use `keyword` / doc_values) |
| **OS page cache** | Lucene files (critical) |

Leave ample RAM outside the JVM heap for filesystem cache.

## Slow Logs

```http
PUT /products/_settings
{
  "index.search.slowlog.threshold.query.warn": "2s",
  "index.search.slowlog.threshold.query.info": "1s",
  "index.search.slowlog.threshold.fetch.warn": "1s",
  "index.indexing.slowlog.threshold.index.warn": "2s"
}
```

```bash
GET /_nodes/stats/indices/search,indexing,query_cache,request_cache
GET /products/_search
{
  "profile": true,
  "query": { "match": { "name": "mouse" } }
}
```

## Circuit Breakers and Limits

```http
GET /_nodes/stats/breaker
```

| Breaker | Protects Against |
|---------|------------------|
| Parent / request | Oversized aggregations |
| Fielddata | Text fielddata explosion |
| In-flight requests | Coordinator overload |

Tune queries before raising breaker limits blindly.

## Production Tips

1. **Bulk ingest with replicas temporarily at 0**, then restore.
2. **Raise `refresh_interval` during heavy indexing**.
3. **Keep heap ≤ ~32 GB** and leave RAM for page cache.
4. **Profile slow queries** before adding hardware.
5. **Enable slow logs** in staging and production with sane thresholds.
6. **Prefer filters + doc_values fields** for analytics.
7. **Watch merge / indexing pressure** metrics during spikes.

```bash
GET /_cluster/health
GET /_nodes/stats/jvm,fs,indices/merges,indices/indexing
GET /_cat/thread_pool/search,write?v
```

## Performance Symptom Matrix

| Symptom | Likely Cause | Fix |
|---------|--------------|-----|
| Slow ingest | Refresh/replicas/merges | Bulk tune, refresh_interval |
| High search latency | Heavy aggs / deep pagination | Filter, composite, search_after |
| Frequent circuit breaks | Huge aggs / fielddata | Narrow aggs, keyword fields |
| GC thrashing | Heap too large / pressure | Right-size heap, reduce shards |
| Yellow/red under load | Disk / allocation | Free disk, fix watermarks |
