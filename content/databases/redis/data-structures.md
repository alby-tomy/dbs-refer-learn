---
title: "Redis Data Structures"
description: "Deep dive into Redis strings, hashes, lists, sets, sorted sets, streams, and specialized types."
difficulty: beginner
tags: ["redis", "data-structures"]
order: 2
---

# Redis Data Structures

Redis is not just a key-value store — its native data structures enable efficient patterns for caching, queuing, ranking, and real-time analytics.

## Strings

The simplest type. Redis strings are binary-safe and can store up to 512 MB.

```redis
SET counter:visits 0
INCR counter:visits
INCRBY counter:visits 10
DECR counter:visits

# Atomic compare-and-set
SET lock:resource "owner-1" NX EX 30

# Bitmaps (string as bit array)
SETBIT user:online:2025-07-15 1001 1
GETBIT user:online:2025-07-15 1001
BITCOUNT user:online:2025-07-15

# Batch operations
MGET user:1:name user:2:name user:3:name
APPEND log:app "new entry\n"
STRLEN log:app
```

## Hashes

Ideal for storing objects with field-level access.

```redis
HSET product:42 name "Widget" price "19.99" stock 150 category "tools"
HGET product:42 price
HMGET product:42 name price stock
HINCRBY product:42 stock -1
HSETNX product:42 sku "WDG-042"

# Get all fields
HGETALL product:42
HKEYS product:42
HVALS product:42
HLEN product:42

# Conditional field update
HGET product:42 stock
# Application checks stock > 0, then:
HINCRBY product:42 stock -1
```

## Lists

Doubly-linked lists for queues, stacks, and activity feeds.

```redis
# Queue pattern (FIFO)
LPUSH work:queue "job-1" "job-2" "job-3"
BRPOP work:queue 30          # Blocking pop, 30s timeout

# Stack pattern (LIFO)
LPUSH undo:stack "action-1"
LPOP undo:stack

# Recent items (capped list)
LPUSH feed:user:1001 "post-99"
LTRIM feed:user:1001 0 49    # Keep only 50 most recent

# List operations
LLEN work:queue
LRANGE feed:user:1001 0 9    # First 10 items
LINDEX feed:user:1001 0      # Most recent
```

## Sets

Unordered collections of unique members.

```redis
SADD article:42:tags "redis" "database" "nosql"
SADD article:43:tags "redis" "caching" "performance"

# Set operations
SINTER article:42:tags article:43:tags    # Common tags
SUNION article:42:tags article:43:tags    # All tags
SDIFF article:42:tags article:43:tags     # Tags only in 42

# Membership and random
SISMEMBER article:42:tags "redis"
SRANDMEMBER article:42:tags 2
SCARD article:42:tags

# Unique visitors
SADD visitors:2025-07-15 "user:1001" "user:1002"
SCARD visitors:2025-07-15
```

## Sorted Sets (ZSET)

Sets with a score for each member — perfect for rankings and time-series.

```redis
ZADD leaderboard 1500 "player1" 2200 "player2" 1800 "player3"
ZREVRANK leaderboard "player2"          # Rank (0-based, highest first)
ZSCORE leaderboard "player2"          # Score
ZREVRANGE leaderboard 0 9 WITHSCORES  # Top 10

# Range by score
ZRANGEBYSCORE leaderboard 1000 2000 WITHSCORES
ZCOUNT leaderboard 1000 2000

# Increment score atomically
ZINCRBY leaderboard 50 "player1"

# Time-series with timestamp as score
ZADD events:temp 1721030400 "reading-1"
ZREVRANGEBYSCORE events:temp +inf -inf LIMIT 0 100
```

## Streams

Append-only log for event sourcing and consumer groups.

```redis
# Add entries
XADD orders:stream * customerId "c-42" total "99.99" status "created"
XADD orders:stream * customerId "c-43" total "149.99" status "created"

# Read entries
XREAD COUNT 10 STREAMS orders:stream 0
XRANGE orders:stream - + COUNT 5

# Consumer groups
XGROUP CREATE orders:stream processors $ MKSTREAM
XREADGROUP GROUP processors consumer-1 COUNT 5 STREAMS orders:stream >
XACK orders:stream processors <message-id>
```

## Specialized Types

```redis
# HyperLogLog — approximate unique count
PFADD visitors:page:home "user-1" "user-2" "user-3"
PFCOUNT visitors:page:home

# Geospatial
GEOADD stores -73.97 40.77 "store-nyc" -118.24 34.05 "store-la"
GEORADIUS stores -73.98 40.78 10 km WITHDIST ASC

# Bloom filter (RedisBloom module)
BF.ADD users:seen "user-1001"
BF.EXISTS users:seen "user-1001"
```

## When to Use Each Structure

| Structure | Best For |
|-----------|----------|
| String | Counters, flags, simple cache, distributed locks |
| Hash | Objects with field-level updates (user profiles, product details) |
| List | Queues, stacks, recent activity feeds |
| Set | Unique collections, tags, intersections/unions |
| Sorted Set | Leaderboards, priority queues, time-series by score |
| Stream | Event logs, message queues with consumer groups |
| HyperLogLog | Approximate unique counts (millions of items, ~12 KB) |

## Production Tips

1. **Choose the right structure** — a hash is more memory-efficient than a JSON string for objects.
2. **Use `HSCAN`/`SSCAN`/`ZSCAN`** for iterating large collections without blocking.
3. **Cap list sizes** with `LTRIM` to prevent unbounded growth.
4. **Use sorted sets for time-windowed data** — score = Unix timestamp, prune with `ZREMRANGEBYSCORE`.
5. **Streams over Pub/Sub** when you need message persistence and consumer groups.
6. **Monitor key sizes** — `MEMORY USAGE key` and `redis-cli --bigkeys`.
7. **Avoid storing large blobs in strings** — use external object storage for files/images.

```redis
# Memory-efficient user object
HSET user:1001 name "Alice" email "alice@example.com"
# vs less efficient:
SET user:1001 '{"name":"Alice","email":"alice@example.com"}'
```
