---
title: "Redis Performance"
description: "Memory optimization, pipelining, latency tuning, benchmarking, and production performance strategies."
difficulty: advanced
tags: ["redis", "performance"]
order: 7
---

# Redis Performance

Redis is designed for sub-millisecond latency, but achieving peak performance requires attention to memory management, network efficiency, command selection, and infrastructure configuration.

## Latency Baseline

```redis
# Built-in latency monitoring
LATENCY DOCTOR
LATENCY GRAPH command
LATENCY HISTORY command

# Slow log
CONFIG SET slowlog-log-slower-than 10000   # 10ms threshold
CONFIG SET slowlog-max-len 128
SLOWLOG GET 10
SLOWLOG RESET
```

## Pipelining

Send multiple commands without waiting for individual responses. Reduces round-trip latency dramatically.

```javascript
// Without pipelining: 3 round trips
await redis.set("key1", "val1");
await redis.set("key2", "val2");
await redis.set("key3", "val3");

// With pipelining: 1 round trip
const pipeline = redis.pipeline();
pipeline.set("key1", "val1");
pipeline.set("key2", "val2");
pipeline.set("key3", "val3");
await pipeline.exec();
```

```redis
# redis-benchmark with pipelining
redis-benchmark -h localhost -p 6379 -n 100000 -P 16 -q
# -P 16: pipeline 16 commands per request
```

## Memory Optimization

```redis
# Check memory usage
INFO memory
# used_memory:2097152
# used_memory_rss:4194304
# mem_fragmentation_ratio:2.00

# Per-key memory analysis
MEMORY USAGE user:1001
MEMORY STATS
MEMORY DOCTOR

# Find big keys
redis-cli --bigkeys
redis-cli --memkeys
```

### Encoding Optimizations

Redis automatically selects memory-efficient encodings for small data.

```redis
# Hash: ziplist encoding for < 512 entries with small values
HASH-max-ziplist-entries 512
HASH-max-ziplist-value 64

# Sorted set: skiplist for large sets, listpack for small
# Use hashes instead of JSON strings for objects
HSET user:1001 name "Alice" email "a@b.com"    # ~80 bytes
SET user:1001 '{"name":"Alice","email":"a@b.com"}'  # ~120 bytes + parse overhead
```

## Command Performance

| Command | Complexity | Notes |
|---------|------------|-------|
| `GET`/`SET` | O(1) | Fastest operations |
| `HGET`/`HSET` | O(1) | Per-field access |
| `KEYS` | O(N) | **Never use in production** |
| `SCAN` | O(1) per call | Safe iteration |
| `SMEMBERS` | O(N) | Can be slow on large sets |
| `ZRANGE` | O(log N + M) | M = number of elements returned |
| `SORT` | O(N log N) | Expensive on large datasets |

```redis
# Bad: blocks server
KEYS user:*

# Good: incremental iteration
SCAN 0 MATCH user:* COUNT 100

# Bad: fetch entire sorted set
ZRANGE leaderboard 0 -1

# Good: paginate
ZREVRANGE leaderboard 0 49 WITHSCORES
```

## Connection Management

```redis
INFO clients
# connected_clients:25
# blocked_clients:2

CONFIG GET maxclients
# maxclients 10000
```

```javascript
// Connection pool (ioredis handles this internally)
const redis = new Redis({
  host: "localhost",
  port: 6379,
  maxRetriesPerRequest: 3,
  enableReadyCheck: true,
  lazyConnect: false,
  // For cluster: one connection per node
});
```

## Benchmarking

```bash
# Basic benchmark
redis-benchmark -q -n 100000

# Specific commands
redis-benchmark -t set,get,hset,hget -n 100000 -q

# With pipelining and multiple clients
redis-benchmark -h localhost -p 6379 -c 50 -n 1000000 -P 16 -q

# TLS overhead test
redis-benchmark -h localhost -p 6380 --tls -n 100000 -q
```

## Production Tips

1. **Avoid `KEYS`** — use `SCAN` for key iteration; `KEYS` is O(N) and blocks.
2. **Use pipelining** for batch operations — 5-10x throughput improvement.
3. **Set appropriate `maxmemory`** — leave 20-30% headroom above dataset size.
4. **Choose eviction policy wisely** — `allkeys-lru` for cache, `noeviction` for data store.
5. **Disable THP on Linux** — prevents latency spikes during `fork()` for persistence.
6. **Use UNIX sockets** when client and server are on the same machine — eliminates TCP overhead.
7. **Monitor fragmentation** — `mem_fragmentation_ratio` > 1.5 may need `MEMORY PURGE` or restart.
8. **Use I/O threads** (Redis 6.0+) for read/write offloading on multi-core systems.

```conf
# redis.conf — performance tuning
io-threads 4
io-threads-do-reads yes
tcp-backlog 511
timeout 300
tcp-keepalive 300
```

## Eviction Policies

```redis
CONFIG GET maxmemory-policy

# Policies:
# noeviction       — return errors when memory full
# allkeys-lru      — evict least recently used (any key)
# allkeys-lfu      — evict least frequently used (any key)
# volatile-lru     — evict LRU among keys with TTL
# volatile-lfu     — evict LFU among keys with TTL
# allkeys-random   — evict random key
# volatile-random  — evict random key with TTL
# volatile-ttl     — evict key with shortest TTL
```

## When Performance Degrades

| Symptom | Likely Cause | Fix |
|---------|-------------|-----|
| High latency spikes | THP, fork for BGSAVE, big keys | Disable THP, schedule saves, split keys |
| OOM errors | No maxmemory set, no eviction | Set maxmemory + eviction policy |
| Low hit rate | TTL too short, cache too small | Increase memory, tune TTLs |
| High CPU | `KEYS`, `SORT`, complex Lua scripts | Replace with efficient alternatives |
| Connection errors | Pool exhaustion, maxclients | Increase pool, raise maxclients |
