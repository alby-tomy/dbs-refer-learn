---
title: "Cosmos DB Indexing"
description: "Indexing policies, composite indexes, spatial indexes, and index tuning for Azure Cosmos DB."
difficulty: intermediate
tags: ["cosmosdb", "indexing"]
order: 5
---

# Cosmos DB Indexing

Cosmos DB automatically indexes every property in every document by default. While convenient, this can increase write RU costs and storage. Customizing the indexing policy is essential for production workloads.

## Default Indexing Policy

```json
{
  "indexingMode": "consistent",
  "automatic": true,
  "includedPaths": [{ "path": "/*" }],
  "excludedPaths": [{ "path": "/\"_etag\"/?" }]
}
```

Every property is indexed. Writes consume RUs to update indexes alongside the document.

## Custom Indexing Policy

```json
{
  "indexingMode": "consistent",
  "automatic": true,
  "includedPaths": [
    { "path": "/category/?" },
    { "path": "/price/?" },
    { "path": "/name/?" },
    { "path": "/tags/*" }
  ],
  "excludedPaths": [
    { "path": "/description/*" },
    { "path": "/metadata/*" },
    { "path": "/\"_etag\"/?" }
  ],
  "compositeIndexes": [
    [
      { "path": "/category", "order": "ascending" },
      { "path": "/price", "order": "descending" }
    ],
    [
      { "path": "/tenantId", "order": "ascending" },
      { "path": "/createdAt", "order": "descending" }
    ]
  ]
}
```

## Indexing Modes

| Mode | Description | Use Case |
|------|-------------|----------|
| **Consistent** | Indexes updated synchronously with writes | Default, most applications |
| **None** | No indexing (manual management) | Bulk import, then enable indexing |

```json
// Disable indexing for bulk import
{ "indexingMode": "none", "automatic": false, "includedPaths": [], "excludedPaths": [] }

// Re-enable after import completes
{ "indexingMode": "consistent", "automatic": true, "includedPaths": [{ "path": "/*" }] }
```

## Composite Indexes

Required for queries that filter and sort on multiple properties.

```sql
-- This query REQUIRES a composite index on (category ASC, price DESC)
SELECT p.name, p.price
FROM Products p
WHERE p.category = "electronics"
ORDER BY p.price DESC

-- Without composite index: query fails or falls back to in-memory sort (high RU)
```

```json
"compositeIndexes": [
  [
    { "path": "/category", "order": "ascending" },
    { "path": "/price", "order": "descending" }
  ]
]
```

### Composite Index Rules

- **Equality filters first**, then range filters, then ORDER BY fields.
- Order in composite index must match query: ASC/DESC alignment matters.
- Maximum 100 composite indexes per container.

```sql
-- Query: WHERE tenantId = "t-1" AND createdAt > "2025-01-01" ORDER BY createdAt DESC
-- Required composite index:
-- [{ "path": "/tenantId", "order": "ascending" },
--  { "path": "/createdAt", "order": "descending" }]
```

## Excluded Paths

Reduce write RU by excluding large or rarely-queried properties.

```json
{
  "includedPaths": [{ "path": "/*" }],
  "excludedPaths": [
    { "path": "/largeContent/*" },
    { "path": "/binaryData/*" },
    { "path": "/auditLog/*" }
  ]
}
```

Excluded properties cannot be used in WHERE, ORDER BY, or JOIN clauses.

## Array Indexing

```json
// Index all array elements
{ "path": "/tags/*" }

// Index specific array element (not supported — use wildcard)
// Tags[0] cannot be individually indexed; use /tags/*
```

```sql
-- Requires /tags/* in included paths
SELECT p.name FROM Products p WHERE ARRAY_CONTAINS(p.tags, "sale")
```

## Index Transformation and Rebuild

Changing the indexing policy triggers a background index transformation.

```csharp
// Update indexing policy via SDK
var containerProperties = await container.ReadContainerAsync();
containerProperties.Resource.IndexingPolicy.IncludedPaths.Clear();
containerProperties.Resource.IndexingPolicy.IncludedPaths.Add(
    new IncludedPath { Path = "/category/?" });
await container.ReplaceContainerAsync(containerProperties.Resource);
// Index rebuild runs in background — monitor IndexTransformationProgress
```

## When to Customize Indexing

| Scenario | Indexing Strategy |
|----------|-------------------|
| High write volume, few query fields | Include only queried paths |
| Bulk data import | Set `indexingMode: none`, enable after import |
| Multi-field sort/filter | Add composite indexes |
| Geospatial queries | Add spatial indexes on location fields |
| Large text fields never queried | Exclude from indexing |
| Default development | Keep default (index all) |

## Production Tips

1. **Start with default indexing** during development, then optimize based on query patterns.
2. **Exclude large properties** — descriptions, binary data, audit logs that are never queried.
3. **Add composite indexes before deploying queries** that filter + sort on multiple fields.
4. **Monitor index transformation progress** — policy changes trigger background rebuilds.
5. **Use `indexingMode: none` for bulk imports** — re-enable after import to save write RUs.
6. **Index only what you query** — each indexed path adds write RU cost.
7. **Test query RU cost** before and after index changes — measure impact.
8. **Composite index order matters** — match equality → range → sort pattern.

```sql
-- Verify index usage via query metrics
-- Check IndexUtilization in QueryMetrics:
-- UtilizedIndexes vs PotentialIndexes
```

## Common Indexing Mistakes

| Mistake | Impact | Fix |
|---------|--------|-----|
| No composite index for multi-field queries | Query fails or high RU sort | Add matching composite index |
| Indexing large blobs | Wasted storage and write RUs | Exclude large properties |
| Changing policy during peak traffic | Background rebuild consumes RUs | Schedule during low traffic |
| Excluding queried fields | Queries return no results or scan | Include all queried paths |
| Wrong composite index order | Index not utilized | Match equality → range → sort |
