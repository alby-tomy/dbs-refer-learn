---
title: "CLI & Operations"
description: "redis-cli, remote access, service control, persistence ops, and admin commands for Redis."
difficulty: intermediate
tags: ["redis", "cli", "redis-cli", "operations", "remote"]
order: 10
---

## Connecting with redis-cli

```bash
# Local default (port 6379)
redis-cli

# Host, port, password
redis-cli -h localhost -p 6379 -a mypassword
redis-cli -u redis://:mypassword@localhost:6379/0

# Select DB index
redis-cli -n 1

# One-shot command
redis-cli GET session:user:1
redis-cli --raw GET bigkey   # raw output for binary

# Monitor live commands (careful in prod)
redis-cli MONITOR
```

### Useful redis-cli commands

| Command | Purpose |
|---------|---------|
| `PING` | Health check |
| `INFO` | Server info |
| `INFO memory` | Memory stats |
| `DBSIZE` | Key count |
| `KEYS *` | List keys (avoid in prod) |
| `SCAN 0 MATCH user:* COUNT 100` | Safe key scan |
| `CONFIG GET maxmemory` | Read config |
| `CLIENT LIST` | Connected clients |
| `QUIT` | Exit |

---

## Remote Access

```bash
# Direct remote
redis-cli -h redis.example.com -p 6379 -a mypassword

# TLS
redis-cli --tls -h redis.example.com -p 6380 -a mypassword \
  --cert client.crt --key client.key --cacert ca.crt

# SSH tunnel
ssh -L 6380:localhost:6379 user@bastion.example.com -N
redis-cli -h 127.0.0.1 -p 6380 -a mypassword
```

### Server-side remote setup

```conf
# redis.conf
bind 0.0.0.0
protected-mode yes
requirepass strong_password
port 6379
# Prefer TLS in production (redis 6+)
# tls-port 6380
# tls-cert-file ...
```

```bash
sudo systemctl restart redis
```

---

## Service Management

```bash
# systemd
sudo systemctl start redis
sudo systemctl stop redis
sudo systemctl restart redis
sudo systemctl status redis

# macOS Homebrew
brew services start redis
brew services stop redis

# Manual
redis-server /etc/redis/redis.conf
redis-server --daemonize yes
```

---

## Persistence & Backup

```bash
# Trigger RDB snapshot
redis-cli BGSAVE
redis-cli LASTSAVE

# Trigger AOF rewrite
redis-cli BGREWRITEAOF

# Copy dump.rdb / appendonly.aof for backup
# (stop writes or use BGSAVE first)
cp /var/lib/redis/dump.rdb /backup/dump-$(date +%F).rdb

# Restore: stop Redis, replace dump.rdb, start Redis
sudo systemctl stop redis
cp /backup/dump-2024-01-15.rdb /var/lib/redis/dump.rdb
sudo systemctl start redis
```

---

## Admin & Monitoring

```bash
redis-cli INFO
redis-cli INFO replication
redis-cli INFO persistence
redis-cli INFO clients

# Memory
redis-cli MEMORY STATS
redis-cli MEMORY USAGE mykey
redis-cli MEMORY DOCTOR

# Slow log
redis-cli SLOWLOG GET 10
redis-cli CONFIG SET slowlog-log-slower-than 10000

# Kill client / flush (DANGEROUS)
redis-cli CLIENT KILL TYPE normal
# redis-cli FLUSHDB        # current DB only
# redis-cli FLUSHALL       # ALL databases — never in prod casually

# Cluster
redis-cli CLUSTER INFO
redis-cli CLUSTER NODES
redis-cli --cluster check 127.0.0.1:7000
```

---

## Key Operations Cheatsheet

```bash
SET key value EX 3600      # set with TTL
GET key
DEL key
EXISTS key
TTL key
EXPIRE key 60
INCR counter
HGETALL hashkey
ZRANGE leaderboard 0 9 WITHSCORES
PUBLISH channel "msg"
SUBSCRIBE channel
```

---

## Production Tips

- Never expose Redis to the public internet without TLS + auth
- Use `SCAN` instead of `KEYS *` in production
- Set `maxmemory` and an eviction policy (`allkeys-lru`, etc.)
- Prefer SSH tunnels or private VPC for remote access
- Monitor `used_memory`, connected clients, and `rejected_connections`
