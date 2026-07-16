---
title: "Backup and Recovery"
description: "Backup types, point-in-time recovery (PITR), disaster recovery planning, and production-tested recovery procedures for databases."
difficulty: intermediate
tags: ["backup", "recovery", "pitr", "disaster-recovery", "operations"]
order: 8
---

# Backup and Recovery

Backups are insurance. You hope never to need them, but when a developer drops a production table, ransomware encrypts your data, or a data center floods, backups are the difference between a bad day and a company-ending event. This guide covers backup types, point-in-time recovery, disaster recovery planning, and the operational discipline that makes recovery actually work.

## Recovery Objectives

Before choosing backup strategies, define your targets:

| Metric | Definition | Example |
|--------|------------|---------|
| **RPO** (Recovery Point Objective) | Maximum acceptable data loss | RPO = 1 hour → lose at most 1 hour of data |
| **RTO** (Recovery Time Objective) | Maximum acceptable downtime | RTO = 30 min → back online within 30 minutes |
| **RLO** (Recovery Level Objective) | Granularity of recovery | Full database vs. single table |

```
Timeline of data loss:
─────────────────────────────────────────────►
         │                    │
    Last backup          Failure occurs
         │◄── RPO window ──►│
                            │
                     Recovery completes
                            │◄── RTO ──►│
```

Lower RPO/RTO = more expensive infrastructure (continuous archiving, hot standbys, multi-region).

## Backup Types

### Full Backup

Complete copy of the database at a point in time.

```bash
# PostgreSQL full backup with pg_basebackup
pg_basebackup -h primary-host -D /backups/full_2025-07-16 \
    -Ft -z -P -X stream

# MySQL with mysqldump (logical full backup)
mysqldump --single-transaction --routines --triggers \
    -h primary-host mydb > /backups/mydb_full_2025-07-16.sql

# MySQL physical backup with Percona XtraBackup
xtrabackup --backup --target-dir=/backups/full_2025-07-16
```

| Pros | Cons |
|------|------|
| Simple to restore | Slow for large databases |
| Self-contained | Storage-intensive |
| Baseline for incremental | Bandwidth-heavy to transfer |

**Frequency:** Weekly for large DBs, daily for smaller ones.

### Incremental Backup

Captures only changes since the last backup (full or incremental).

```
Full (Sunday) → Inc (Mon) → Inc (Tue) → Inc (Wed) → ...
     100 GB        +2 GB      +3 GB      +1 GB
```

```bash
# PostgreSQL: WAL archiving IS incremental by nature
# Each WAL segment (~16MB) contains changes since last segment

# XtraBackup incremental
xtrabackup --backup --target-dir=/backups/inc_wed \
    --incremental-basedir=/backups/inc_tue
```

| Pros | Cons |
|------|------|
| Fast backup | Complex restore (apply chain) |
| Less storage per backup | Any broken link corrupts chain |
| Frequent execution possible | Longer restore time |

### Differential Backup

Captures all changes since the last **full** backup.

```
Full (Sunday) → Diff (Mon) → Diff (Tue) → Diff (Wed)
     100 GB       +5 GB        +8 GB       +10 GB
```

| Pros | Cons |
|------|------|
| Simpler restore than incremental (full + latest diff) | Grows larger each day until next full |
| Faster restore than incremental chain | More storage than incremental |

### Logical vs. Physical Backups

| Type | Format | Portability | Speed |
|------|--------|-------------|-------|
| Logical (SQL dump) | SQL statements | Cross-version, selective tables | Slow backup & restore |
| Physical (file copy) | Data files + WAL | Same version, full instance | Fast backup & restore |

```sql
-- Logical: restore single table
pg_restore -t orders /backups/mydb.dump

-- Physical: restore entire instance (fastest for large DBs)
-- Stop PostgreSQL, replace data directory, start with recovery config
```

**Production recommendation:** Physical backups for speed, logical backups for portability and selective recovery.

## Write-Ahead Log (WAL) Archiving

WAL archiving enables Point-in-Time Recovery (PITR) — the gold standard for database recovery.

### How It Works

```
1. Full backup taken at T0
2. WAL segments continuously archived to remote storage
3. On failure at T1, restore full backup + replay WAL up to T1 (or just before mistake)
```

```ini
# PostgreSQL postgresql.conf
archive_mode = on
archive_command = 'aws s3 cp %p s3://my-backups/wal/%f'
wal_level = replica  # or 'logical' for logical replication

# Retain enough WAL for recovery
max_wal_size = 2GB
```

```bash
# Verify WAL archiving is working
SELECT archived_count, failed_count,
       last_archived_time, last_failed_time
FROM pg_stat_archiver;
```

### Real-World Setup

```
Primary DB ──► WAL segments ──► S3 / GCS / Azure Blob
                                      │
Full backup (weekly) ────────────────►│
                                      │
                              Recovery instance
                              (restore + replay)
```

## Point-in-Time Recovery (PITR)

Restore to any moment between backups — critical for recovering from accidental `DROP TABLE` or bad migrations.

### PostgreSQL PITR Procedure

```bash
# 1. Stop PostgreSQL on recovery server
pg_ctl stop -D /var/lib/postgresql/data

# 2. Replace data directory with full backup
rm -rf /var/lib/postgresql/data/*
tar -xzf /backups/full_2025-07-15.tar.gz -C /var/lib/postgresql/data

# 3. Configure recovery target
cat >> /var/lib/postgresql/data/postgresql.conf <<EOF
restore_command = 'aws s3 cp s3://my-backups/wal/%f %p'
recovery_target_time = '2025-07-16 14:30:00 UTC'
recovery_target_action = 'promote'
EOF

touch /var/lib/postgresql/data/recovery.signal

# 4. Start PostgreSQL — replays WAL to target time
pg_ctl start -D /var/lib/postgresql/data
```

```sql
-- After recovery, verify data
SELECT MAX(created_at) FROM orders;
-- Should be <= '2025-07-16 14:30:00 UTC'
```

### MySQL PITR with Binary Logs

```bash
# Enable binary logging
# my.cnf: log_bin = mysql-bin, binlog_format = ROW

# Restore full backup
mysql mydb < /backups/mydb_full.sql

# Apply binary logs up to target time
mysqlbinlog --stop-datetime="2025-07-16 14:30:00" \
    /backups/binlog.* | mysql mydb
```

### PITR Use Cases

| Scenario | Target |
|----------|--------|
| Accidental `DROP TABLE orders` | 1 minute before the DROP |
| Bad data migration | Before migration started |
| Ransomware attack | Last known clean state |
| Application bug corrupting data | Before bug was deployed |

## Disaster Recovery (DR)

DR plans for catastrophic failures: region outage, data center fire, cloud provider incident.

## DR Topologies

| Topology | RPO | RTO | Cost |
|----------|-----|-----|------|
| Backup only (S3) | Hours | Hours | $ |
| Warm standby (async replica, different AZ) | Seconds–Minutes | Minutes | $$ |
| Hot standby (sync replica, different region) | Zero | Minutes | $$$ |

Document a DR runbook: confirm primary failure → check replica lag < RPO → promote → update DNS → verify integrity → rebuild original region.

## Managed Cloud Backup Features

| Provider | Feature | PITR Window |
|----------|---------|-------------|
| AWS RDS / Aurora | Automated backups + snapshots | Up to 35 days |
| GCP Cloud SQL | Automated backups | Up to 365 days (Enterprise) |

Verify you can actually restore — managed backups reduce ops burden but untested backups are worthless.

## Backup Testing

**An untested backup is not a backup.**

### Testing Schedule

| Test | Frequency | Scope |
|------|-----------|-------|
| Backup verification (checksums) | Daily (automated) | All backups |
| Partial restore (single table) | Monthly | Logical backup |
| Full PITR restore | Quarterly | Full procedure |
| DR failover drill | Semi-annually | End-to-end with app |

```bash
# Nightly: restore to temp DB, run row-count sanity checks, drop temp DB
createdb backup_test && pg_restore -d backup_test /backups/latest.dump
psql -d backup_test -c "SELECT COUNT(*) FROM orders" || alert_ops
dropdb backup_test
```

### Common Testing Failures

| Failure | Cause | Fix |
|---------|-------|-----|
| Restore fails with version mismatch | Backup from PG 16, restore to PG 15 | Match versions or use logical dump |
| WAL segments missing | Archive command failed silently | Monitor `pg_stat_archiver.failed_count` |
| Backup file corrupted | Incomplete transfer | Checksums (SHA-256) on upload |
| Restore takes too long | RTO exceeded | Pre-provision recovery instance, use physical backups |
| Permissions missing | Logical dump without roles | Include `--roles` in pg_dump |

## Backup Security

Encrypt backups at rest (S3 SSE or GPG before upload). Store in a separate account with immutable Object Lock. Never share production credentials on backup storage.

## Selective Recovery

Restore a single table via `pg_restore -t tablename` or PITR to a temporary instance, export the dropped table, and import into production — avoiding a full database overwrite.

## Retention Policies

| Backup Type | Retention | Storage Tier |
|-------------|-----------|--------------|
| Continuous WAL | 7–35 days | Standard |
| Daily full | 30 days | Standard |
| Weekly full | 90 days | Infrequent Access |
| Monthly/annual | 1–7+ years (compliance) | Glacier / Deep Archive |

## Production Checklist

- [ ] RPO and RTO documented and agreed with stakeholders
- [ ] Automated backups with monitoring and alerting
- [ ] WAL/binlog archiving to geographically separate storage
- [ ] Backup encryption at rest and in transit
- [ ] Quarterly PITR restore test with documented results
- [ ] DR runbook with failover and failback procedures
- [ ] Retention policy meets compliance

## Edge Cases

- **Large database restore:** 10TB+ restores may take 12+ hours — pre-provision recovery hardware.
- **Sequence gaps after PITR:** Reset with `setval('orders_id_seq', (SELECT MAX(id) FROM orders))`.
- **pg_dump on replica:** Avoids primary load but ensure WAL retention covers dump duration.

## Summary

Backups protect against data loss; recovery procedures protect against downtime. Define RPO and RTO before choosing strategies. Combine full physical backups with continuous WAL archiving for PITR — the ability to recover to any moment. Test restores regularly; an untested backup is worthless. Encrypt backups, isolate access, and use immutable storage against ransomware. Document DR runbooks and practice failover. When disaster strikes, preparation determines whether you lose minutes or months of data.
