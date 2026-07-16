---
title: "Redis Persistence"
description: "RDB snapshots, AOF logging, hybrid persistence, and durability configuration for Redis."
difficulty: intermediate
tags: ["redis", "persistence"]
order: 5
---

# Redis Persistence

Redis is an in-memory store, but it offers persistence mechanisms to survive restarts. Choosing the right strategy depends on your tolerance for data loss versus performance requirements.

## Persistence Options

| Method | Mechanism | Durability | Performance Impact |
|--------|-----------|------------|-------------------|
| **RDB** | Point-in-time snapshots | Seconds of data at risk | Low (fork + background save) |
| **AOF** | Append-only log of every write | Sub-second (with `everysec`) | Moderate (every write logged) |
| **RDB + AOF** | Hybrid (recommended) | Best balance | Moderate |
| **None** | Pure in-memory | All data lost on restart | Highest performance |

## RDB (Redis Database)

RDB creates a compact binary snapshot of the dataset at configured intervals.

```redis
# redis.conf settings
save 900 1       # Save if 1 key changed in 900 seconds
save 300 10      # Save if 10 keys changed in 300 seconds
save 60 10000    # Save if 10000 keys changed in 60 seconds

dbfilename dump.rdb
dir /var/lib/redis

# Manual snapshot
BGSAVE           # Background save (non-blocking)
SAVE             # Blocking save (avoid in production)

# Check last save
LASTSAVE
INFO persistence
```

### RDB Trade-offs

**Pros:** Compact files, fast restarts, minimal performance impact, good for backups.
**Cons:** Data loss between snapshots (up to the save interval), `fork()` can be expensive on large datasets.

## AOF (Append-Only File)

AOF logs every write operation. On restart, Redis replays the log to reconstruct the dataset.

```redis
# redis.conf settings
appendonly yes
appendfilename "appendonly.aof"
appendfsync everysec     # fsync every second (recommended)
# appendfsync always     # fsync every write (safest, slowest)
# appendfsync no         # OS decides (fastest, least safe)

# Manual rewrite (compaction)
BGREWRITEAOF

# Check AOF status
INFO persistence
```

### AOF Rewrite

AOF files grow over time. Redis periodically rewrites the AOF to compact it.

```redis
# redis.conf
auto-aof-rewrite-percentage 100
auto-aof-rewrite-min-size 64mb

# Triggers rewrite when AOF doubles in size and exceeds 64 MB
```

## Hybrid Persistence (RDB + AOF)

Redis 4.0+ supports using RDB preamble in AOF files for faster restarts.

```redis
# redis.conf
appendonly yes
aof-use-rdb-preamble yes
```

On restart: load RDB preamble first (fast), then replay remaining AOF entries.

## Checking Persistence Status

```redis
INFO persistence
# rdb_last_save_time:1721030400
# rdb_last_bgsave_status:ok
# aof_enabled:1
# aof_last_rewrite_status:ok
# aof_current_size:1048576
# aof_base_size:524288

CONFIG GET save
CONFIG GET appendonly
CONFIG GET appendfsync
```

## When to Use Each Strategy

| Scenario | Recommended |
|----------|-------------|
| Pure cache (data rebuildable) | No persistence |
| Session store (tolerate minutes of loss) | RDB only |
| Message queue, session data | AOF with `everysec` |
| Financial/critical data | AOF with `always` + replicas |
| General production | RDB + AOF hybrid |
| Large dataset, infrequent changes | RDB with longer save intervals |

## Production Tips

1. **Use RDB + AOF hybrid** for most production workloads — fast restarts with minimal data loss.
2. **Set `appendfsync everysec`** — good balance; at most 1 second of writes lost on crash.
3. **Monitor `fork` duration** — large datasets cause slow `BGSAVE`/`BGREWRITEAOF` due to copy-on-write memory.
4. **Disable THP (Transparent Huge Pages)** on Linux — causes latency spikes during fork.
5. **Use replicas for durability** — replicate to a secondary with persistence enabled.
6. **Back up RDB files regularly** — copy `dump.rdb` to external storage.
7. **Test recovery** — periodically verify you can restore from RDB/AOF files.
8. **Set `stop-writes-on-bgsave-error yes`** — prevent silent data loss if saves fail.

```bash
# Disable THP (Linux)
echo never > /sys/kernel/mm/transparent_hugepage/enabled
```

## Disaster Recovery

```bash
# Backup RDB
redis-cli BGSAVE
cp /var/lib/redis/dump.rdb /backup/dump-$(date +%Y%m%d).rdb

# Restore from RDB
# 1. Stop Redis
# 2. Copy dump.rdb to data directory
# 3. Start Redis

# Verify AOF integrity
redis-check-aof --fix appendonly.aof
redis-check-rdb dump.rdb
```

## Replication as Durability

Persistence on the primary is not the only durability strategy. Replicas with AOF provide redundancy.

```
Primary (AOF everysec) → Replica (AOF everysec + RDB)
                              ↓
                        Backup from replica
```

```redis
# Configure replica to persist independently
# On replica redis.conf:
replica-read-only yes
appendonly yes
save 3600 1
```

## Memory Considerations During Fork

When `BGSAVE` or `BGREWRITEAOF` runs, Redis forks a child process. Copy-on-write means memory usage can temporarily double if writes continue during the save.

```redis
# Monitor during save
INFO memory
# used_memory_rss may spike during BGSAVE

# Latency monitoring
LATENCY DOCTOR
LATENCY HISTORY fork
```
