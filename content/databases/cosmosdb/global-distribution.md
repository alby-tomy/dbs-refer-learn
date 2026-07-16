---
title: "Cosmos DB Global Distribution"
description: "Multi-region replication, failover, conflict resolution, and latency optimization in Azure Cosmos DB."
difficulty: advanced
tags: ["cosmosdb", "global-distribution"]
order: 6
---

# Cosmos DB Global Distribution

Cosmos DB can replicate data to any number of Azure regions worldwide with a single button click. This enables low-latency reads and writes for globally distributed applications.

## Architecture

```
                    ┌─────────────────────────────┐
                    │     Azure Cosmos DB         │
                    │     (Global Control Plane)  │
                    └──────────┬──────────────────┘
                               │
          ┌────────────────────┼────────────────────┐
          ▼                    ▼                    ▼
   ┌─────────────┐     ┌─────────────┐     ┌─────────────┐
   │ West US 2   │     │ North Europe│     │ East Asia   │
   │ (Write)     │     │ (Read)      │     │ (Read)      │
   │ Region      │     │ Region      │     │ Region      │
   └─────────────┘     └─────────────┘     └─────────────┘
```

| Concept | Description |
|---------|-------------|
| **Write region** | Accepts writes, replicates to read regions |
| **Read region** | Serves reads locally, receives replicated data |
| **Multi-write** | Multiple regions accept writes (with conflict resolution) |
| **Automatic failover** | Promotes read region to write on outage |

## Adding Regions

```csharp
// Via SDK
var database = await client.GetDatabase("ShopDB").ReadAsync();
var response = await database.Database.ReadThroughputAsync();

// Add regions via Azure Portal or ARM template
```

```json
// ARM template — locations array
{
  "locations": [
    { "locationName": "West US 2", "failoverPriority": 0, "isZoneRedundant": true },
    { "locationName": "North Europe", "failoverPriority": 1, "isZoneRedundant": false },
    { "locationName": "East Asia", "failoverPriority": 2, "isZoneRedundant": false }
  ]
}
```

## Read and Write Regions

```csharp
// Configure preferred regions for lowest latency
var client = new CosmosClient(
    endpoint,
    key,
    new CosmosClientOptions
    {
        ApplicationPreferredRegions = new List<string>
        {
            "West US 2",      // Nearest region first
            "North Europe"     // Fallback
        }
    }
);

// Reads go to nearest available region
// Writes go to write region (or any region in multi-write)
```

## Failover Strategies

### Automatic Failover

```json
{
  "enableAutomaticFailover": true,
  "locations": [
    { "locationName": "West US 2", "failoverPriority": 0 },
    { "locationName": "North Europe", "failoverPriority": 1 },
    { "locationName": "East Asia", "failoverPriority": 2 }
  ]
}
```

On write region failure, the region with failoverPriority 1 becomes the new write region.

### Manual Failover

```bash
# Azure CLI — initiate manual failover
az cosmosdb failover-priority-change \
  --name myaccount \
  --resource-group mygroup \
  --failover-policies "North Europe=0" "West US 2=1" "East Asia=2"
```

## Multi-Region Writes

Enable writes in multiple regions simultaneously. Conflicts resolved via last-writer-wins.

```json
{
  "enableMultipleWriteLocations": true,
  "locations": [
    { "locationName": "West US 2", "failoverPriority": 0 },
    { "locationName": "North Europe", "failoverPriority": 1 },
    { "locationName": "East Asia", "failoverPriority": 2 }
  ]
}
```

```csharp
// Application writes to nearest region
var client = new CosmosClient(endpoint, key, new CosmosClientOptions
{
    ApplicationPreferredRegions = new List<string> { "East Asia", "West US 2" }
});
// Write goes to East Asia if client is in that region
```

## Conflict Resolution

When multiple regions write to the same document simultaneously:

```json
{
  "conflictResolutionPolicy": {
    "mode": "LastWriterWins",
    "conflictResolutionPath": "/_ts",
    "conflictResolutionProcedure": ""
  }
}
```

| Mode | Behavior |
|------|----------|
| **LastWriterWins** | Highest `_ts` (timestamp) wins |
| **Custom** | Stored procedure resolves conflicts |

## Latency Optimization

```csharp
// Use ApplicationPreferredRegions for automatic routing
var options = new CosmosClientOptions
{
    ApplicationPreferredRegions = new List<string> { "West US 2" },
    ConnectionMode = ConnectionMode.Direct,  // TCP direct (lower latency)
    PortReuseMode = PortReuseMode.PrivatePortPool
};

// Point reads from local region: < 10ms P99
// Cross-region replication: typically < 100ms
```

## When to Use Global Distribution

| Scenario | Configuration |
|----------|--------------|
| Global user base, read-heavy | Multi-region reads, single write region |
| Active-active global app | Multi-region writes with conflict resolution |
| Disaster recovery | 2+ regions with automatic failover |
| Compliance (data residency) | Regions in required geographies |
| Single-region app | No global distribution needed (save cost) |

## Production Tips

1. **Place write region closest to primary write traffic** — minimizes write latency.
2. **Add read regions near user populations** — sub-10ms reads globally.
3. **Enable automatic failover** for production — manual failover takes minutes.
4. **Test failover regularly** — verify application reconnection behavior.
5. **Use session consistency with session tokens** — read-your-writes across regions.
6. **Monitor replication latency** — `ReplicationLatency` metric in Azure Portal.
7. **Multi-write adds complexity** — only enable when active-active is truly needed.
8. **Each region adds cost** — provisioned RU/s is per-region.

## Common Mistakes

| Mistake | Impact | Fix |
|---------|--------|-----|
| Single region for global app | High read latency for distant users | Add read regions |
| Multi-write without conflict strategy | Data conflicts, lost updates | Define conflict resolution policy |
| No failover testing | Extended downtime during outages | Test automatic failover quarterly |
| Ignoring replication lag | Stale reads in distant regions | Use appropriate consistency level |
| Too many regions | Unnecessary cost | Add regions based on user geography |
