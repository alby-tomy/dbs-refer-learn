---
title: "Redis Overview"
description: "Introduction to Redis in-memory data store, architecture, deployment models, and use cases."
difficulty: beginner
tags: ["redis", "overview"]
order: 1
---

# Redis Overview

Redis (Remote Dictionary Server) is an open-source, in-memory data structure store used as a database, cache, message broker, and streaming engine. It supports sub-millisecond latency for read and write operations.

## Core Characteristics

| Feature | Description |
|---------|-------------|
| **In-memory** | Primary data stored in RAM for speed |
| **Data structures** | Strings, hashes, lists, sets, sorted sets, streams, and more |
| **Persistence** | Optional RDB snapshots and AOF logging |
| **Replication** | Primary-replica async replication |
| **Clustering** | Automatic sharding across nodes (Redis Cluster) |
| **Single-threaded** | One command processor per core (I/O threads in 6.0+) |

## Basic Commands

```redis
# Connection and info
PING
INFO server
SELECT 0

# String operations
SET user:1001:name "Alice"
GET user:1001:name
SET session:abc123 "data" EX 3600 NX   # Set with 1-hour TTL, only if not exists
INCR page:views:homepage
MSET config:timeout 30 config:retries 3

# Key management
KEYS user:*          # Avoid in production — use SCAN instead
TTL session:abc123
EXPIRE cache:product:42 300
DEL user:1001:name
EXISTS user:1001:name
```

## Data Structure Overview

```redis
# Hash — object/record storage
HSET user:1001 name "Alice" email "alice@example.com" age 30
HGET user:1001 name
HGETALL user:1001

# List — ordered collection
LPUSH queue:tasks "task-1" "task-2"
RPOP queue:tasks

# Set — unique unordered members
SADD tags:article:42 "redis" "caching" "performance"
SMEMBERS tags:article:42

# Sorted Set — ranked data
ZADD leaderboard 1500 "player1" 2200 "player2"
ZREVRANGE leaderboard 0 9 WITHSCORES
```

## Deployment Models

### Standalone
Single Redis instance. Simple, suitable for development and caching with acceptable data loss risk.

### Primary-Replica (Sentinel)
One primary handles writes; replicas serve reads and provide failover via Redis Sentinel.

### Redis Cluster
Data automatically partitioned across up to 16,384 hash slots. Supports horizontal scaling beyond single-server memory.

## When to Use Redis

**Good fit:**
- Application caching (session data, API responses, database query results)
- Real-time leaderboards and rankings (sorted sets)
- Rate limiting and throttling
- Pub/Sub messaging and real-time notifications
- Job queues and task distribution
- Distributed locks and coordination
- Geospatial queries and hyperloglog cardinality estimation

**Consider alternatives when:**
- Primary data store with complex queries (use PostgreSQL, MongoDB)
- Large datasets that don't fit in memory cost-effectively
- Multi-key ACID transactions across unrelated keys
- Long-term archival storage

## Production Tips

1. **Set `maxmemory` and an eviction policy** — prevent OOM kills.
2. **Use `SCAN` instead of `KEYS`** — `KEYS` blocks the server on large datasets.
3. **Enable persistence** if data loss is unacceptable — RDB + AOF for durability.
4. **Use connection pooling** — avoid creating new connections per request.
5. **Set TTLs on cache keys** — prevent unbounded memory growth.
6. **Monitor memory usage** — `INFO memory` and `used_memory_rss`.
7. **Use Redis 7+ with ACLs** — restrict commands per user/application.
8. **Avoid large keys** — split big hashes/lists; monitor with `MEMORY USAGE key`.

```redis
CONFIG SET maxmemory 2gb
CONFIG SET maxmemory-policy allkeys-lru
```

## Client Example (Node.js)

```javascript
const Redis = require("ioredis");

const redis = new Redis({
  host: process.env.REDIS_HOST,
  port: 6379,
  maxRetriesPerRequest: 3,
  lazyConnect: true,
});

async function getCachedUser(userId) {
  const cached = await redis.get(`user:${userId}`);
  if (cached) return JSON.parse(cached);

  const user = await db.users.findById(userId);
  await redis.set(`user:${userId}`, JSON.stringify(user), "EX", 300);
  return user;
}
```

## Key Takeaways

Redis excels as a speed layer in front of slower data stores. Its power comes from choosing the right data structure for each use case and understanding the trade-offs between performance, persistence, and consistency.
