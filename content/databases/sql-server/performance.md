---
title: "SQL Server Performance"
description: "Query optimization, execution plans, wait statistics, memory management, and performance tuning."
difficulty: advanced
tags: ["sql-server", "performance"]
order: 6
---

# SQL Server Performance

SQL Server performance tuning spans query optimization, index design, memory configuration, and wait statistics analysis. A systematic approach identifies bottlenecks and applies targeted fixes.

## Execution Plan Analysis

```sql
-- Enable actual execution plan (SSMS: Ctrl+M)
SET STATISTICS IO ON;
SET STATISTICS TIME ON;

SELECT p.Name, p.Price, o.Quantity
FROM dbo.Products p
INNER JOIN dbo.Orders o ON p.ProductId = o.ProductId
WHERE p.Category = N'electronics';

SET STATISTICS IO OFF;
SET STATISTICS TIME OFF;

-- Key metrics in plan:
-- Index Seek vs Index Scan vs Table Scan (seek is best)
-- Key Lookup (bookmark lookup — add covering index)
-- Sort, Hash Match (may need index for ORDER BY/JOIN)
-- Estimated vs Actual rows (bad estimates → stale statistics)
```

## Query Store

Track query performance over time and identify regressions.

```sql
-- Enable Query Store
ALTER DATABASE ShopDB SET QUERY_STORE = ON;
ALTER DATABASE ShopDB SET QUERY_STORE (
    OPERATION_MODE = READ_WRITE,
    DATA_FLUSH_INTERVAL_SECONDS = 900,
    MAX_STORAGE_SIZE_MB = 1000,
    QUERY_CAPTURE_MODE = AUTO
);

-- Top resource-consuming queries
SELECT TOP 20
    qsq.query_id,
    qsqt.query_sql_text,
    qsp.plan_id,
    qsp.avg_duration / 1000.0 AS AvgDurationMs,
    qsp.avg_logical_io_reads,
    qsp.avg_cpu_time / 1000.0 AS AvgCpuMs,
    qsp.last_execution_time
FROM sys.query_store_query qsq
JOIN sys.query_store_query_text qsqt ON qsq.query_text_id = qsqt.query_text_id
JOIN sys.query_store_plan qsp ON qsq.query_id = qsp.query_id
ORDER BY qsp.avg_duration DESC;

-- Force a specific plan (after regression)
EXEC sp_query_store_force_plan @query_id = 42, @plan_id = 7;
```

## Wait Statistics

```sql
-- Top wait types (server-level since restart)
SELECT TOP 15
    wait_type,
    waiting_tasks_count,
    wait_time_ms / 1000.0 AS wait_time_sec,
    wait_time_ms / NULLIF(waiting_tasks_count, 0) AS avg_wait_ms,
    signal_wait_time_ms / 1000.0 AS signal_wait_sec
FROM sys.dm_os_wait_stats
WHERE wait_type NOT IN (
    'CLR_SEMAPHORE', 'LAZYWRITER_SLEEP', 'RESOURCE_QUEUE',
    'SLEEP_TASK', 'SLEEP_SYSTEMTASK', 'WAITFOR', 'HADR_TIMER_TASK'
)
ORDER BY wait_time_ms DESC;

-- Common wait types and fixes:
-- PAGEIOLATCH_*  → Disk I/O bottleneck (add memory, fix indexes)
-- LCK_M_*        → Blocking/locking (optimize queries, RCSI)
-- CXPACKET       → Parallelism (adjust MAXDOP, fix skewed stats)
-- SOS_SCHEDULER_YIELD → CPU pressure (optimize queries, add CPU)
-- WRITELOG       → Transaction log I/O (faster disk, reduce log writes)
```

## Missing Index Analysis

```sql
-- High-impact missing indexes
SELECT TOP 10
    CONVERT(DECIMAL(18,2), migs.avg_user_impact * migs.user_seeks) AS Impact,
    mid.statement AS TableName,
    mid.equality_columns,
    mid.inequality_columns,
    mid.included_columns,
  'CREATE NONCLUSTERED INDEX IX_' +
    REPLACE(REPLACE(REPLACE(mid.statement, '[', ''), ']', ''), '.', '_')
    + ' ON ' + mid.statement
    + ' (' + ISNULL(mid.equality_columns, '')
    + CASE WHEN mid.inequality_columns IS NOT NULL
           THEN ', ' + mid.inequality_columns ELSE '' END + ')'
    + CASE WHEN mid.included_columns IS NOT NULL
           THEN ' INCLUDE (' + mid.included_columns + ')' ELSE '' END
    AS CreateIndexSQL
FROM sys.dm_db_missing_index_details mid
JOIN sys.dm_db_missing_index_groups mig ON mid.index_handle = mig.index_handle
JOIN sys.dm_db_missing_index_group_stats migs ON mig.index_group_handle = migs.group_handle
ORDER BY Impact DESC;
```

## Memory Configuration

```sql
-- Check memory usage
SELECT
    physical_memory_in_use_kb / 1024 AS MemoryUsedMB,
    locked_page_allocations_kb / 1024 AS LockedPagesMB,
    total_virtual_address_space_kb / 1024 AS VirtualAddressMB,
    process_physical_memory_low,
    process_virtual_memory_low
FROM sys.dm_os_process_memory;

-- Buffer pool usage by database
SELECT
    DB_NAME(database_id) AS DatabaseName,
    COUNT(*) * 8 / 1024 AS BufferPoolMB
FROM sys.dm_os_buffer_descriptors
WHERE database_id > 4
GROUP BY database_id
ORDER BY BufferPoolMB DESC;

-- Max server memory (leave 4-8 GB for OS)
EXEC sp_configure 'show advanced options', 1;
RECONFIGURE;
EXEC sp_configure 'max server memory', 28672; -- 28 GB on 32 GB server
RECONFIGURE;
```

## Parallelism (MAXDOP)

```sql
EXEC sp_configure 'max degree of parallelism', 4;
RECONFIGURE;
EXEC sp_configure 'cost threshold for parallelism', 50;
RECONFIGURE;
```

## Parameter Sniffing

```sql
-- Problem: plan optimized for one parameter value performs poorly for others

-- Solution 1: Optimize for unknown
CREATE PROCEDURE dbo.GetOrders @Status NVARCHAR(20)
WITH RECOMPILE
AS
    SELECT * FROM dbo.Orders WHERE Status = @Status;

-- Solution 2: Local variable (prevents sniffing)
CREATE PROCEDURE dbo.GetOrders @Status NVARCHAR(20)
AS
    DECLARE @LocalStatus NVARCHAR(20) = @Status;
    SELECT * FROM dbo.Orders WHERE Status = @LocalStatus;
```

## When to Investigate

| Symptom | Investigation |
|---------|--------------|
| Slow queries | Execution plan, STATISTICS IO/TIME |
| High CPU | Top queries by CPU (Query Store, DMVs) |
| Disk I/O waits | Missing indexes, memory pressure |
| Blocking | `dm_exec_requests`, lock DMVs |
| Memory pressure | Buffer pool, plan cache, grants |
| TempDB contention | File count, object creation rate |

## Production Tips

1. **Enable Query Store** on all production databases — essential for regression detection.
2. **Update statistics regularly** — stale stats cause bad plans.
3. **Set max server memory** — prevent SQL Server from consuming all OS memory.
4. **Use appropriate MAXDOP** — excessive parallelism causes CXPACKET waits.
5. **Monitor wait statistics weekly** — identify systemic bottlenecks.

## Common Performance Mistakes

| Mistake | Impact | Fix |
|---------|--------|-----|
| No indexes on WHERE/JOIN columns | Table scans | Add appropriate indexes |
| Stale statistics | Bad execution plans | Auto-update stats, regular maintenance |
| Implicit conversions | Index scans | Match parameter types to columns |
| Over-parallelism | CXPACKET waits | Tune MAXDOP and cost threshold |
| Unbounded result sets | Memory grants, slow queries | Use TOP/LIMIT, pagination |
| No max server memory | OS memory starvation | Set max server memory |
