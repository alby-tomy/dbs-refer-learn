---
title: "Redis Caching Patterns"
description: "Cache-aside, write-through, write-behind patterns, TTL strategies, and cache invalidation."
difficulty: intermediate
tags: ["redis", "caching"]
order: 3
---

# Redis Caching Patterns

Caching is Redis's most common use case. Effective caching reduces database load, improves response times, and increases application throughput.

## Cache-Aside (Lazy Loading)

The application manages the cache. On a read miss, load from the database and populate the cache.

```redis
# Application logic (pseudocode):
# 1. GET cache:product:42
# 2. If miss → query database
# 3. SET cache:product:42 <json> EX 300

GET cache:product:42
# Returns (nil) — cache miss

SET cache:product:42 '{"name":"Widget","price":19.99}' EX 300
GET cache:product:42
```

```javascript
async function getProduct(id) {
  const key = `cache:product:${id}`;
  let data = await redis.get(key);
  if (data) return JSON.parse(data);

  data = await db.products.findById(id);
  if (data) {
    await redis.set(key, JSON.stringify(data), "EX", 300);
  }
  return data;
}
```

## Write-Through

Writes go to cache and database simultaneously. Cache is always consistent but adds write latency.

```javascript
async function updateProduct(id, updates) {
  const product = await db.products.update(id, updates);
  await redis.set(`cache:product:${id}`, JSON.stringify(product), "EX", 300);
  return product;
}
```

## Write-Behind (Write-Back)

Writes go to cache first; cache asynchronously flushes to the database. Highest performance but risk of data loss.

```redis
# Cache updated immediately
HSET cache:product:42 price "24.99" _dirty "1"

# Background worker periodically syncs dirty keys to database
# SCAN for _dirty flag, batch write to DB, clear flag
```

## Read-Through

Cache sits between application and database. Cache provider handles miss logic (used by managed cache services).

## Cache Invalidation Strategies

### TTL-Based Expiration

```redis
SET cache:user:1001 <data> EX 600        # Fixed TTL: 10 minutes
SET cache:session:abc <data> EXAT 1721034000  # Expire at timestamp

# Jitter to prevent thundering herd
# Application: TTL = baseTTL + random(0, 60)
```

### Event-Driven Invalidation

```redis
# On product update in database:
DEL cache:product:42
DEL cache:products:category:tools    # Invalidate related list cache

# Pattern-based invalidation (use SCAN, not KEYS)
# SCAN 0 MATCH cache:product:* COUNT 100
```

### Versioned Cache Keys

```redis
# Include version in key — invalidate by incrementing version
SET cache:v3:product:42 <data> EX 3600

# On schema change or bulk invalidation:
INCR cache:version:products    # Now use v4:product:42
```

## Preventing Cache Problems

### Cache Stampede (Thundering Herd)

Multiple requests hit a cold cache simultaneously, overwhelming the database.

```redis
# Solution 1: Lock-based recomputation
SET lock:product:42 "1" NX EX 10
# Only the lock holder queries DB and sets cache
# Others wait and retry GET

# Solution 2: Stale-while-revalidate
# Return stale data immediately, refresh async in background
```

```javascript
async function getProductWithLock(id) {
  const cacheKey = `cache:product:${id}`;
  const lockKey = `lock:product:${id}`;

  let data = await redis.get(cacheKey);
  if (data) return JSON.parse(data);

  const acquired = await redis.set(lockKey, "1", "NX", "EX", 10);
  if (acquired) {
    try {
      data = await db.products.findById(id);
      await redis.set(cacheKey, JSON.stringify(data), "EX", 300);
      return data;
    } finally {
      await redis.del(lockKey);
    }
  }
  await sleep(50);
  return getProductWithLock(id);
}
```

### Cache Penetration

Queries for non-existent keys bypass cache repeatedly.

```redis
# Cache null results with short TTL
SET cache:product:99999 "null" EX 60

# Bloom filter to check existence first
BF.EXISTS products:bloom 99999
```

## Rate Limiting with Cache

```redis
# Fixed window counter
INCR rate:api:user:1001:2025-07-15T14:30
EXPIRE rate:api:user:1001:2025-07-15T14:30 60
# If count > 100 → reject

# Sliding window with sorted set
ZADD rate:sliding:user:1001 1721030400 "req-1"
ZREMRANGEBYSCORE rate:sliding:user:1001 0 (1721030400 - 60)
ZCARD rate:sliding:user:1001
EXPIRE rate:sliding:user:1001 120
```

## When to Use Each Pattern

| Pattern | Use When |
|---------|----------|
| Cache-aside | General-purpose caching, read-heavy workloads |
| Write-through | Consistency between cache and DB is critical |
| Write-behind | Extreme write performance, tolerable data loss risk |
| TTL expiration | Data can be slightly stale, simple invalidation |
| Event invalidation | Immediate consistency required on updates |
| Versioned keys | Bulk invalidation without scanning keys |

## Production Tips

1. **Always set TTLs** — unbounded caches eventually exhaust memory.
2. **Add TTL jitter** — prevent synchronized expirations causing stampedes.
3. **Cache at the right granularity** — cache rendered pages, query results, or entities based on invalidation needs.
4. **Monitor hit rate** — `INFO stats` → `keyspace_hits` / (`keyspace_hits` + `keyspace_misses`).
5. **Size values appropriately** — large cached objects increase memory pressure and serialization cost.
6. **Use hash tags in cluster mode** — `{user:1001}:profile` and `{user:1001}:sessions` land on same slot.
7. **Set `maxmemory-policy`** — `allkeys-lru` for pure cache, `volatile-lru` when mixing persistent keys.

```redis
INFO stats
CONFIG GET maxmemory-policy
```
