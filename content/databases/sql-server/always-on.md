---
title: "SQL Server Always On"
description: "Always On Availability Groups, failover clustering, listener configuration, and high availability."
difficulty: advanced
tags: ["sql-server", "always-on"]
order: 5
---

# SQL Server Always On

Always On Availability Groups (AG) is SQL Server's enterprise high-availability and disaster recovery solution. It provides automatic failover, readable secondaries, and flexible failover policies.

## Architecture

```
                    ┌─────────────────────┐
                    │  Availability Group │
                    │  Listener (VIP/DNS) │
                    │  ag-listener:1433   │
                    └──────────┬──────────┘
                               │
          ┌────────────────────┼────────────────────┐
          ▼                    ▼                    ▼
   ┌─────────────┐     ┌─────────────┐     ┌─────────────┐
   │  Primary    │     │  Secondary  │     │  Secondary  │
   │  (Read/Write)│    │  (Read Only)│     │  (DR Site)  │
   │  SQL-NODE1  │     │  SQL-NODE2  │     │  SQL-NODE3  │
   └─────────────┘     └─────────────┘     └─────────────┘
        WSFC Node 1        WSFC Node 2        WSFC Node 3
```

| Component | Role |
|-----------|------|
| **Windows Server Failover Cluster (WSFC)** | Cluster management, quorum, node health |
| **Availability Group** | Group of databases that fail over together |
| **Primary replica** | Handles all read-write workloads |
| **Secondary replica(s)** | Receive log stream, can serve read-only queries |
| **Listener** | Virtual network name routing connections to primary |

## Creating an Availability Group

```sql
-- Prerequisites: WSFC configured, endpoints created on each node

-- Create AG on primary
CREATE AVAILABILITY GROUP [ShopDB_AG]
WITH (
    AUTOMATED_BACKUP_PREFERENCE = SECONDARY,
    DB_FAILOVER = ON,
    DTC_SUPPORT = NONE
)
FOR DATABASE ShopDB
REPLICA ON
    N'SQL-NODE1' WITH (
        ENDPOINT_URL = N'TCP://SQL-NODE1:5022',
        AVAILABILITY_MODE = SYNCHRONOUS_COMMIT,
        FAILOVER_MODE = AUTOMATIC,
        SEEDING_MODE = AUTOMATIC,
        SECONDARY_ROLE(ALLOW_CONNECTIONS = READ_ONLY)
    ),
    N'SQL-NODE2' WITH (
        ENDPOINT_URL = N'TCP://SQL-NODE2:5022',
        AVAILABILITY_MODE = SYNCHRONOUS_COMMIT,
        FAILOVER_MODE = AUTOMATIC,
        SEEDING_MODE = AUTOMATIC,
        SECONDARY_ROLE(ALLOW_CONNECTIONS = READ_ONLY)
    ),
    N'SQL-NODE3' WITH (
        ENDPOINT_URL = N'TCP://SQL-NODE3:5022',
        AVAILABILITY_MODE = ASYNCHRONOUS_COMMIT,
        FAILOVER_MODE = MANUAL,
        SEEDING_MODE = AUTOMATIC,
        SECONDARY_ROLE(ALLOW_CONNECTIONS = READ_ONLY)
    )
LISTENER N'ag-listener' (
    WITH IP ((N'10.0.1.100', N'255.255.255.0'))
    , PORT = 1433
);
```

## Availability Modes

| Mode | Failover | Data Loss Risk | Use Case |
|------|----------|---------------|----------|
| **Synchronous Commit** | Automatic | None (within sync) | Same data center, HA pair |
| **Asynchronous Commit** | Manual | Possible (seconds) | DR site, geographic distance |

```sql
-- Change availability mode
ALTER AVAILABILITY GROUP [ShopDB_AG]
MODIFY REPLICA ON N'SQL-NODE3'
WITH (AVAILABILITY_MODE = ASYNCHRONOUS_COMMIT);
```

## Connection Strings

```csharp
// Application connects to listener — automatic routing to primary
var connectionString = @"
    Server=ag-listener,1433;
    Database=ShopDB;
    MultiSubnetFailover=True;
    ApplicationIntent=ReadWrite;
    TrustServerCertificate=True;
";

// Read-only routing to secondary
var readConnectionString = @"
    Server=ag-listener,1433;
    Database=ShopDB;
    ApplicationIntent=ReadOnly;
    MultiSubnetFailover=True;
";
```

## Monitoring Availability Groups

```sql
-- AG health overview
SELECT
    ag.name AS AGName,
    ar.replica_server_name,
    ars.role_desc,
    ars.operational_state_desc,
    ars.connected_state_desc,
    ars.synchronization_health_desc,
    db.database_name,
    drs.synchronization_state_desc,
    drs.log_send_queue_size,
    drs.redo_queue_size
FROM sys.availability_groups ag
JOIN sys.availability_replicas ar ON ag.group_id = ar.group_id
JOIN sys.dm_hadr_availability_replica_states ars ON ar.replica_id = ars.replica_id
JOIN sys.availability_databases_cluster db ON ag.group_id = db.group_id
JOIN sys.dm_hadr_database_replica_states drs
    ON db.group_database_id = drs.group_database_id AND ar.replica_id = drs.replica_id;
```

## Manual Failover

```sql
-- Planned failover (no data loss with synchronous replicas)
ALTER AVAILABILITY GROUP [ShopDB_AG] FAILOVER;

-- Force failover (allow data loss — async replica only)
ALTER AVAILABILITY GROUP [ShopDB_AG] FORCE_FAILOVER_ALLOW_DATA_LOSS;

-- Resume suspended database
ALTER DATABASE ShopDB SET HADR RESUME;
```

## When to Use Always On

| Scenario | Configuration |
|----------|--------------|
| HA within data center | 2 sync replicas, automatic failover |
| HA + DR | 2 sync (local) + 1 async (remote) |
| Read scaling | Readable secondaries with routing |
| Multiple databases | Single AG with multiple DBs |
| Upgrade rolling | Failover to secondary, upgrade primary |

## Production Tips

1. **Use a listener** — applications connect to listener, not individual nodes.
2. **Enable `MultiSubnetFailover=True`** — faster reconnection after failover.
3. **Use synchronous commit for HA pair** — automatic failover with zero data loss.
4. **Use asynchronous for DR** — manual failover, acceptable data loss window.
5. **Monitor redo queue size** — large queues indicate secondary can't keep up.
6. **Test failover quarterly** — verify application reconnection and data integrity.
7. **Configure backup on secondary** — offload backup I/O from primary.
8. **Set appropriate quorum** — node majority or cloud witness for 2-node clusters.

## Common Always On Issues

| Issue | Cause | Fix |
|-------|-------|-----|
| Failover fails | Not synchronized | Wait for sync or use forced failover |
| Connection timeout after failover | DNS/cache | Use `MultiSubnetFailover=True` |
| Large redo queue | Secondary under-resourced | Add resources or reduce read load |
| Database suspended | Log chain broken | Resume with `SET HADR RESUME` |
| Listener not responding | WSFC resource offline | Check cluster manager, IP config |
