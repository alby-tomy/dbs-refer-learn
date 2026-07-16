---
title: "SQL Server Indexing"
description: "Clustered and nonclustered indexes, covering indexes, index maintenance, and tuning strategies."
difficulty: intermediate
tags: ["sql-server", "indexing"]
order: 3
---

# SQL Server Indexing

Indexes are the primary mechanism for query performance in SQL Server. The query optimizer uses indexes to find rows efficiently instead of scanning entire tables.

## Index Types

| Type | Description | Per Table |
|------|-------------|-----------|
| **Clustered** | Data rows stored in index order (leaf = data) | One only |
| **Nonclustered** | Separate structure with pointers to data | Up to 999 |
| **Columnstore** | Column-oriented for analytics | One clustered or nonclustered |
| **Filtered** | Index subset of rows | Nonclustered only |
| **Included columns** | Non-key columns in leaf level (covering) | Nonclustered only |

## Creating Indexes

```sql
-- Clustered index (usually on primary key)
CREATE CLUSTERED INDEX CIX_Products_ProductId
ON dbo.Products (ProductId);

-- Nonclustered index on frequently filtered column
CREATE NONCLUSTERED INDEX IX_Products_Category
ON dbo.Products (Category);

-- Compound index
CREATE NONCLUSTERED INDEX IX_Products_Category_Price
ON dbo.Products (Category, Price);

-- Covering index (includes non-key columns)
CREATE NONCLUSTERED INDEX IX_Products_Category_Covering
ON dbo.Products (Category)
INCLUDE (Name, Price, Stock);

-- Filtered index (index subset)
CREATE NONCLUSTERED INDEX IX_Products_Active
ON dbo.Products (Category, Price)
WHERE Stock > 0;

-- Unique index
CREATE UNIQUE NONCLUSTERED INDEX UQ_Products_Name
ON dbo.Products (Name);
```

## Clustered vs Nonclustered

```sql
-- Clustered: table data IS the index (one per table)
-- Default: created on PRIMARY KEY
CREATE TABLE dbo.Orders (
    OrderId INT IDENTITY PRIMARY KEY,  -- Clustered index created automatically
    CustomerId INT NOT NULL,
    OrderDate DATETIME2 NOT NULL
);

-- Nonclustered: separate B-tree with row locator
CREATE NONCLUSTERED INDEX IX_Orders_CustomerId
ON dbo.Orders (CustomerId);
-- Leaf contains CustomerId + pointer (OrderId) to clustered index
```

## Index Design Guidelines

### Key Column Order

Place columns in this order:
1. **Equality** conditions (`=`, `IN`)
2. **Range** conditions (`>`, `<`, `BETWEEN`)
3. **Sort** columns (`ORDER BY`)

```sql
-- Query: WHERE Category = 'electronics' AND Price > 10 ORDER BY Price
-- Optimal index:
CREATE NONCLUSTERED INDEX IX_Products_Cat_Price
ON dbo.Products (Category, Price);
```

### Covering Indexes

A covering index includes all columns needed by a query — no key lookup required.

```sql
-- Query only needs Name and Price where Category = 'electronics'
CREATE NONCLUSTERED INDEX IX_Products_Category_Covering
ON dbo.Products (Category)
INCLUDE (Name, Price);

-- Execution plan shows "Index Seek" + no "Key Lookup"
```

## Analyzing Index Usage

```sql
-- Missing index recommendations
SELECT
    mid.statement AS TableName,
    migs.avg_user_impact,
    migs.user_seeks + migs.user_scans AS TotalReads,
    mid.equality_columns,
    mid.inequality_columns,
    mid.included_columns
FROM sys.dm_db_missing_index_details mid
JOIN sys.dm_db_missing_index_groups mig ON mid.index_handle = mig.index_handle
JOIN sys.dm_db_missing_index_group_stats migs ON mig.index_group_handle = migs.group_handle
ORDER BY migs.avg_user_impact * (migs.user_seeks + migs.user_scans) DESC;

-- Unused indexes
SELECT
    OBJECT_NAME(i.object_id) AS TableName,
    i.name AS IndexName,
    ius.user_seeks, ius.user_scans, ius.user_lookups, ius.user_updates
FROM sys.indexes i
LEFT JOIN sys.dm_db_index_usage_stats ius
    ON i.object_id = ius.object_id AND i.index_id = ius.index_id
WHERE OBJECTPROPERTY(i.object_id, 'IsUserTable') = 1
  AND i.type > 0
  AND ius.user_seeks = 0 AND ius.user_scans = 0 AND ius.user_lookups = 0
ORDER BY ius.user_updates DESC;

-- Index fragmentation
SELECT
    OBJECT_NAME(ips.object_id) AS TableName,
    i.name AS IndexName,
    ips.avg_fragmentation_in_percent,
    ips.page_count
FROM sys.dm_db_index_physical_stats(DB_ID(), NULL, NULL, NULL, 'LIMITED') ips
JOIN sys.indexes i ON ips.object_id = i.object_id AND ips.index_id = i.index_id
WHERE ips.avg_fragmentation_in_percent > 10
  AND ips.page_count > 1000
ORDER BY ips.avg_fragmentation_in_percent DESC;
```

## Index Maintenance

```sql
-- Rebuild (defragments, updates statistics) — use during maintenance window
ALTER INDEX IX_Products_Category ON dbo.Products REBUILD
WITH (ONLINE = ON, MAXDOP = 4);

-- Reorganize (lightweight defrag) — for 5-30% fragmentation
ALTER INDEX IX_Products_Category ON dbo.Products REORGANIZE;

-- Rebuild all indexes on table
ALTER INDEX ALL ON dbo.Products REBUILD WITH (ONLINE = ON);

-- Update statistics
UPDATE STATISTICS dbo.Products IX_Products_Category WITH FULLSCAN;
```

## When to Create Indexes

| Query Pattern | Index Strategy |
|--------------|----------------|
| WHERE on single column | Nonclustered on that column |
| WHERE + ORDER BY | Compound index matching column order |
| SELECT few columns + WHERE | Covering index with INCLUDE |
| Partial data (active records) | Filtered index with WHERE clause |
| Analytics/reporting | Columnstore index |
| Foreign key columns | Nonclustered (helps JOINs and cascades) |

## Production Tips

1. **Index foreign keys** — dramatically improves JOIN and CASCADE performance.
2. **Don't over-index** — each index slows INSERT/UPDATE/DELETE operations.
3. **Use covering indexes** for high-frequency queries — eliminates key lookups.
4. **Monitor fragmentation weekly** — rebuild > 30%, reorganize 5-30%.
5. **Use ONLINE index operations** (Enterprise) — avoids blocking during rebuilds.
6. **Review missing index DMVs monthly** — but validate recommendations before creating.
7. **Drop unused indexes** — check `dm_db_index_usage_stats` over several weeks.
8. **Keep clustered index narrow** — it's the row locator for all nonclustered indexes.

```sql
-- Check if query uses index
SET STATISTICS IO ON;
SELECT Name, Price FROM dbo.Products WHERE Category = N'electronics';
-- Look for: logical reads (lower is better), execution plan shows Index Seek
```

## Common Indexing Mistakes

| Mistake | Impact | Fix |
|---------|--------|-----|
| No index on WHERE columns | Table scans | Add nonclustered index |
| Wrong column order in compound | Index not fully utilized | Equality columns first |
| Too many indexes | Slow writes | Remove unused indexes |
| Indexing low-cardinality columns alone | Poor selectivity | Combine with high-cardinality column |
| Ignoring included columns | Key lookups on every query | Add INCLUDE for SELECT columns |
| Never maintaining indexes | Fragmentation degrades performance | Schedule regular rebuilds |
