---
title: "Redis Pub/Sub"
description: "Publish-subscribe messaging, channels, patterns, and real-time event distribution with Redis."
difficulty: intermediate
tags: ["redis", "pub-sub"]
order: 4
---

# Redis Pub/Sub

Redis Pub/Sub provides a fire-and-forget messaging system where publishers send messages to channels without knowledge of subscribers. It is ideal for real-time notifications and lightweight event distribution.

## Basic Pub/Sub

```redis
# Terminal 1 — Subscriber
SUBSCRIBE notifications:orders
# Waiting for messages...

# Terminal 2 — Publisher
PUBLISH notifications:orders '{"orderId":"ord-42","status":"shipped"}'
# Returns: (integer) 1  (number of subscribers that received the message)

# Terminal 1 receives:
# 1) "message"
# 2) "notifications:orders"
# 3) "{\"orderId\":\"ord-42\",\"status\":\"shipped\"}"
```

## Pattern Subscriptions

Subscribe to channels matching a glob pattern.

```redis
# Subscribe to all order-related channels
PSUBSCRIBE notifications:orders:*

# Publish to matching channels
PUBLISH notifications:orders:created "new order"
PUBLISH notifications:orders:shipped "order shipped"
PUBLISH notifications:users:signup "new user"  # Not received

# Unsubscribe
PUNSUBSCRIBE notifications:orders:*
UNSUBSCRIBE notifications:orders
```

## Pub/Sub Commands

| Command | Description |
|---------|-------------|
| `SUBSCRIBE channel [channel ...]` | Listen to channels |
| `PSUBSCRIBE pattern [pattern ...]` | Listen to pattern-matched channels |
| `PUBLISH channel message` | Send message to channel |
| `UNSUBSCRIBE [channel ...]` | Stop listening to channels |
| `PUNSUBSCRIBE [pattern ...]` | Stop pattern subscriptions |
| `PUBSUB CHANNELS [pattern]` | List active channels |
| `PUBSUB NUMSUB [channel ...]` | Count subscribers per channel |
| `PUBSUB NUMPAT` | Count pattern subscriptions |

## Application Example (Node.js)

```javascript
const Redis = require("ioredis");
const publisher = new Redis();
const subscriber = new Redis();

// Subscriber
subscriber.subscribe("notifications:orders", (err, count) => {
  console.log(`Subscribed to ${count} channels`);
});

subscriber.on("message", (channel, message) => {
  const event = JSON.parse(message);
  console.log(`[${channel}]`, event);
  handleOrderEvent(event);
});

// Publisher
async function notifyOrderShipped(orderId) {
  await publisher.publish(
    "notifications:orders",
    JSON.stringify({ orderId, status: "shipped", timestamp: Date.now() })
  );
}
```

## Sharded Pub/Sub (Redis 7.0+)

In Redis Cluster, standard Pub/Sub only works within a single node. Sharded Pub/Sub routes messages through hash slots.

```redis
# Sharded channel (cluster mode)
SPUBLISH notifications:orders '{"event":"created"}'
SSUBSCRIBE notifications:orders
```

## Pub/Sub vs Streams

| Feature | Pub/Sub | Streams |
|---------|---------|---------|
| Message persistence | No — fire and forget | Yes — stored in log |
| Offline consumers | Messages lost | Messages retained |
| Consumer groups | No | Yes |
| Message acknowledgment | No | Yes (XACK) |
| Replay | No | Yes (XRANGE) |
| Latency | Lowest | Slightly higher |
| Use case | Real-time notifications | Reliable message processing |

## Common Use Cases

### Real-Time Notifications

```redis
PUBLISH user:1001:notifications '{"type":"mention","from":"user-42","text":"Hello!"}'
```

### Cache Invalidation Broadcast

```redis
# All app instances subscribe to invalidation channel
SUBSCRIBE cache:invalidate

# On update, publish invalidation event
PUBLISH cache:invalidate '{"keys":["product:42","products:category:tools"]}'
```

### Live Dashboard Updates

```redis
PUBLISH dashboard:metrics '{"cpu":45.2,"memory":72.1,"requests":1250}'
```

### Chat/Messaging

```redis
PUBLISH chat:room:general '{"user":"Alice","message":"Hello everyone!"}'
```

## When to Use Pub/Sub

**Use Pub/Sub when:**
- Real-time, low-latency delivery is required
- Message loss is acceptable (subscribers are always online)
- Simple broadcast to multiple consumers
- Building live dashboards, chat, or notification systems

**Use Streams instead when:**
- Messages must survive subscriber downtime
- You need consumer groups and load balancing
- Message acknowledgment and replay are required
- Building reliable job queues or event sourcing

## Production Tips

1. **Pub/Sub is not durable** — if no subscriber is listening, the message is lost forever.
2. **Subscribers block their connection** — use a dedicated connection for subscriptions (not shared with regular commands).
3. **Keep messages small** — large payloads increase latency and memory pressure during fan-out.
4. **Use channel naming conventions** — `domain:entity:action` (e.g., `orders:payment:completed`).
5. **Monitor subscriber count** — `PUBSUB NUMSUB channel` to verify consumers are connected.
6. **Handle reconnection** — subscribers must re-subscribe after connection drops.
7. **Consider Redis Streams** for anything that looks like a queue or requires reliability.
8. **In cluster mode**, use sharded Pub/Sub (7.0+) or ensure publishers and subscribers connect to the same node.

```redis
# Check active channels and subscriber counts
PUBSUB CHANNELS notifications:*
PUBSUB NUMSUB notifications:orders notifications:users
```

## Limitations

- No message history or replay capability.
- No guaranteed delivery — at-most-once semantics.
- Slow subscribers can cause outbound buffer growth (monitor `client-output-buffer-limit`).
- Pattern subscriptions (`PSUBSCRIBE`) have higher CPU cost than exact subscriptions.
- Not suitable for task queues — use `BRPOP`/`LPUSH` or Streams with consumer groups.

## Client Output Buffer Limits

```redis
# Configure in redis.conf
client-output-buffer-limit pubsub 32mb 8mb 60

# Monitor slow subscribers
CLIENT LIST
# Look for obl (output buffer length) on pubsub clients
```
