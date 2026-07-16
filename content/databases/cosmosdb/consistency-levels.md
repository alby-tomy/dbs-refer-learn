---
title: "Cosmos DB Consistency Levels"
description: "Strong, bounded staleness, session, consistent prefix, and eventual consistency in Azure Cosmos DB."
difficulty: intermediate
tags: ["cosmosdb", "consistency"]
order: 2
---

# Cosmos DB Consistency Levels

Cosmos DB offers five well-defined consistency levels, allowing you to balance data freshness, query performance, and availability on a per-request basis.

## Consistency Spectrum

```
Strong ──► Bounded Staleness ──► Session ──► Consistent Prefix ──► Eventual
  ↑                                                                    ↑
Highest consistency                                          Highest performance
Highest latency                                              Lowest latency
```

| Level | Guarantees | Typical Latency | Use Case |
|-------|-----------|-----------------|----------|
| **Strong** | Reads reflect latest committed write | Highest | Financial transactions, inventory |
| **Bounded Staleness** | Reads lag behind writes by ≤ K versions or T time | High | Gaming leaderboards, trending |
| **Session** | Consistent within a client session | Medium | User sessions, shopping carts |
| **Consistent Prefix** | Reads see prefix of write order | Low | Social media feeds, messaging |
| **Eventual** | Reads may return stale data | Lowest | Metrics, analytics, caching |

## Strong Consistency

Reads are guaranteed to return the most recent committed version of an item.

```csharp
var requestOptions = new ItemRequestOptions
{
    ConsistencyLevel = ConsistencyLevel.Strong
};

var response = await container.ReadItemAsync<Product>(
    "prod-42",
    new PartitionKey("electronics"),
  requestOptions
);
// Guaranteed to see all prior committed writes globally
```

**Trade-off:** Higher read latency (must contact quorum of replicas). Not available for single-region accounts with specific configurations.

## Bounded Staleness

Reads lag behind writes by at most K versions or T seconds (whichever is reached first).

```csharp
// Account-level configuration
// MaxStalenessPrefix: 100,000 versions
// MaxStalenessInterval: 5 minutes

var options = new ItemRequestOptions
{
    ConsistencyLevel = ConsistencyLevel.BoundedStaleness
};
```

**Use when:** You need fresher data than eventual but can tolerate seconds of lag. Good for globally distributed dashboards.

## Session Consistency (Default)

Within a single client session, reads are guaranteed to see writes made in that session. Other clients may see stale data.

```csharp
// Default — no special configuration needed
var response = await container.ReadItemAsync<Product>(
    "prod-42",
    new PartitionKey("electronics")
);

// Session token ensures read-your-writes within session
string sessionToken = response.Headers.Session;
var nextRead = new ItemRequestOptions { SessionToken = sessionToken };
```

**Use when:** Most applications. Provides intuitive behavior — users see their own writes immediately.

## Consistent Prefix

Reads see writes in the order they were committed, but may lag behind.

```csharp
var options = new ItemRequestOptions
{
    ConsistencyLevel = ConsistencyLevel.ConsistentPrefix
};
```

**Use when:** Order matters but staleness is acceptable. Social media timelines, event logs.

## Eventual Consistency

No ordering or staleness guarantees. Reads may return outdated data.

```csharp
var options = new ItemRequestOptions
{
    ConsistencyLevel = ConsistencyLevel.Eventual
};
// Lowest RU cost and latency for reads
```

**Use when:** Analytics, aggregated metrics, non-critical reads where staleness is acceptable.

## Configuring Consistency

### Account Level (Default)

```json
{
  "consistencyPolicy": {
    "defaultConsistencyLevel": "Session",
    "maxStalenessPrefix": 100000,
    "maxIntervalInSeconds": 300
  }
}
```

### Per-Request Override

```csharp
// Override for a specific read
var options = new ItemRequestOptions
{
    ConsistencyLevel = ConsistencyLevel.Strong
};
await container.ReadItemAsync<Product>(id, pk, options);

// Query with consistency
var queryOptions = new QueryRequestOptions
{
    ConsistencyLevel = ConsistencyLevel.Eventual
};
```

## Consistency and RU Costs

| Level | Read RU Multiplier (approximate) |
|-------|----------------------------------|
| Eventual | 1x (baseline) |
| Consistent Prefix | ~1x |
| Session | ~1x |
| Bounded Staleness | ~2x |
| Strong | ~2-3x |

Strong and bounded staleness reads contact more replicas, increasing latency and RU consumption.

## When to Use Each Level

| Application Pattern | Recommended Level |
|--------------------|-------------------|
| User profile updates | Session |
| Shopping cart | Session |
| Bank balance check | Strong |
| Inventory deduction | Strong |
| Global leaderboard | Bounded Staleness |
| Social media feed | Consistent Prefix |
| Analytics dashboard | Eventual |
| IoT telemetry aggregation | Eventual |
| Configuration/settings | Strong or Session |

## Production Tips

1. **Default to Session** — covers 90% of application needs with good performance.
2. **Use Strong sparingly** — only for operations where stale reads cause real problems.
3. **Pass session tokens** in stateless services — store in cookie/header to maintain read-your-writes.
4. **Test with your consistency level** — don't assume strong is needed without measuring staleness impact.
5. **Monitor consistency-related metrics** — `ReplicationLatency`, `NormalizedRUConsumption`.
6. **Document consistency requirements** per operation — not every read needs strong consistency.
7. **Bounded staleness requires multi-region** — not available for single-region accounts.

```csharp
// Stateless API: pass session token via header
[HttpGet("products/{id}")]
public async Task<Product> GetProduct(string id, [FromHeader] string sessionToken)
{
    var options = new ItemRequestOptions { SessionToken = sessionToken };
    var response = await container.ReadItemAsync<Product>(id, pk, options);
    Response.Headers.Add("x-ms-session-token", response.Headers.Session);
    return response.Resource;
}
```

## Common Mistakes

| Mistake | Impact | Fix |
|---------|--------|-----|
| Using Strong everywhere | 2-3x read cost, higher latency | Use Session for most reads |
| Ignoring session tokens in APIs | Users don't see their own writes | Pass session token between requests |
| Assuming Eventual is "broken" | Confusion about stale reads | Document expected staleness for users |
| Strong for analytics queries | Unnecessary cost and latency | Use Eventual for reporting |
