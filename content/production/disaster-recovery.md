---
title: "Disaster Recovery Strategies for Databases"
description: "Comprehensive guide to database disaster recovery—RPO/RTO planning, backup strategies, failover architectures, and recovery procedures for production systems."
difficulty: expert
tags: ["production", "disaster-recovery", "backup", "high-availability", "rpo", "rto"]
order: 5
---

# Disaster Recovery Strategies for Databases

Disaster recovery (DR) is the set of policies, tools, and procedures that enable the recovery of database systems after catastrophic failures—hardware failures, data center outages, ransomware, human error, and natural disasters. This guide covers RPO/RTO planning, backup architectures, failover strategies, and practical recovery procedures.

## Core Concepts: RPO and RTO

These two metrics define every disaster recovery plan:

| Metric | Definition | Question It Answers |
|--------|------------|---------------------|
| **RPO** (Recovery Point Objective) | Maximum acceptable data loss measured in time | "How much data can we afford to lose?" |
| **RTO** (Recovery Time Objective) | Maximum acceptable downtime | "How fast must we be back online?" |

```
Timeline of a disaster:

  Last good     Disaster      Recovery      Back to
  backup        occurs        begins        normal
    │              │              │              │
    ▼              ▼              ▼              ▼
────┼──────────────┼──────────────┼──────────────┼────
    │◄─── RPO ────►│              │              │
    │  (data loss) │◄──── RTO ───►│              │
    │              │  (downtime)  │              │
```

### RPO/RTO Tiers

| Tier | RPO | RTO | Architecture Required | Monthly Cost Multiplier |
|------|-----|-----|----------------------|------------------------|
| Tier 0 (Dev/Test) | 24 hours | 24 hours | Daily backups | 1x |
| Tier 1 (Standard) | 1 hour | 4 hours | Hourly backups + warm standby | 1.5–2x |
| Tier 2 (High) | 5 minutes | 30 minutes | Continuous replication + automated failover | 2–3x |
| Tier 3 (Critical) | Near-zero | < 5 minutes | Synchronous replication + multi-region active-active | 3–5x |
| Tier 4 (Mission-critical) | Zero | < 1 minute | Synchronous multi-region + automated failover | 5–10x |

### Mapping Business Impact to Tiers

| Application Type | Recommended Tier | Justification |
|------------------|-----------------|---------------|
| Internal admin tool | Tier 0 | Downtime is inconvenient, not costly |
| Company blog / marketing site | Tier 0–1 | Content can be recreated |
| E-commerce catalog | Tier 1 | Revenue impact, but cart data in separate system |
| Payment processing | Tier 3–4 | Financial loss, regulatory requirements |
| Healthcare records | Tier 3–4 | Patient safety, HIPAA compliance |
| Financial trading | Tier 4 | Millions per minute of downtime |

## Backup Strategies

Backups are the foundation of every DR plan. No failover architecture replaces the need for backups.

### Backup Types

| Type | Description | RPO | Storage Cost | Recovery Speed |
|------|-------------|-----|-------------|----------------|
| Full backup | Complete database copy | Hours–days | High | Slow (restore everything) |
| Incremental | Changes since last backup (any type) | Minutes–hours | Low | Moderate (needs backup chain) |
| Differential | Changes since last full backup | Hours | Moderate | Moderate |
| Continuous (WAL/binlog) | Stream of every change | Seconds–minutes | Moderate | Fast (point-in-time) |
| Snapshot | Point-in-time disk image | Minutes | Low (copy-on-write) | Fast |

### PostgreSQL Backup Architecture

```bash
# Layer 1: Continuous WAL archiving (lowest RPO)
# postgresql.conf:
# wal_level = replica
# archive_mode = on
# archive_command = 'aws s3 cp %p s3://backups/wal/%f'

# Layer 2: Daily full backup with pg_basebackup
pg_basebackup -h $PRIMARY_HOST -D /backups/base/$(date +%Y%m%d) \
  -U replicator -Fp -Xs -P -R

# Layer 3: Logical backup for portability
pg_dump -h $PRIMARY_HOST -U $USER -d $DB \
  --format=custom --compress=9 \
  --file=/backups/logical/$(date +%Y%m%d).dump
```

```bash
# Point-in-time recovery (PITR)
# Restore base backup, then replay WAL to exact moment before disaster
pg_ctl stop -D /var/lib/postgresql/data
rm -rf /var/lib/postgresql/data/*
tar xf /backups/base/20240115/base.tar -C /var/lib/postgresql/data/

# Create recovery signal and target time
cat > /var/lib/postgresql/data/postgresql.auto.conf << EOF
restore_command = 'aws s3 cp s3://backups/wal/%f %p'
recovery_target_time = '2024-01-15 14:30:00'
recovery_target_action = 'promote'
EOF
touch /var/lib/postgresql/data/recovery.signal
pg_ctl start -D /var/lib/postgresql/data
```

### MySQL Backup Architecture

```bash
# Layer 1: Binary log streaming (continuous)
# my.cnf: log_bin = mysql-bin, binlog_format = ROW
mysqlbinlog --read-from-remote-server --host=$PRIMARY mysql-bin.000042 \
  | mysql -h $STANDBY

# Layer 2: Percona XtraBackup (hot backup, no downtime)
xtrabackup --backup --target-dir=/backups/full/$(date +%Y%m%d) \
  --user=backup_user --password=$PASS

# Layer 3: Logical backup
mysqldump --single-transaction --routines --triggers \
  --all-databases > /backups/logical/$(date +%Y%m%d).sql
```

### MongoDB Backup

Use `mongodump` for logical backups and filesystem snapshots for fast recovery. Enable oplog tailing for continuous backup via Ops Manager or equivalent tooling.

### Backup Verification (Non-Negotiable)

```bash
#!/bin/bash
# Monthly backup verification script — run automatically
set -euo pipefail

BACKUP_FILE=$1
TEST_DB="restore_test_$(date +%s)"

echo "Creating test database: $TEST_DB"
createdb $TEST_DB

echo "Restoring backup..."
pg_restore -d $TEST_DB --no-owner "$BACKUP_FILE"

echo "Running verification queries..."
USER_COUNT=$(psql $TEST_DB -t -c "SELECT COUNT(*) FROM users;")
ORDER_COUNT=$(psql $TEST_DB -t -c "SELECT COUNT(*) FROM orders;")

echo "Users: $USER_COUNT, Orders: $ORDER_COUNT"

if [ "$USER_COUNT" -lt 1 ]; then
  echo "FAIL: No users found in restored backup"
  exit 1
fi

echo "PASS: Backup verified successfully"
dropdb $TEST_DB
```

**Real-world scenario:** A SaaS company had daily automated backups for two years. During a ransomware attack, they discovered their backups were corrupted—the backup process had been silently failing for 47 days because a disk mount point changed after a server migration. **Lesson:** Automated backup verification catches silent failures.

## High Availability Architectures

Backups recover from disasters. High availability (HA) prevents disasters from becoming outages.

### Single-Region HA

```
┌─────────────────────────────────────────────┐
│              Availability Zone A             │
│  ┌──────────────┐      ┌──────────────┐      │
│  │   Primary    │─────→│   Standby    │      │
│  │  (read/write)│ sync │  (hot standby)│      │
│  └──────────────┘      └──────────────┘      │
│                                              │
│  Automatic failover via health checks        │
│  RPO: 0 (sync) or seconds (async)            │
│  RTO: 30–120 seconds                         │
└─────────────────────────────────────────────┘
```

### Multi-Region DR

```
┌──────────────────┐         ┌──────────────────┐
│   Region: US-East │         │   Region: EU-West │
│                   │         │                   │
│  ┌─────────────┐ │  async  │  ┌─────────────┐ │
│  │  Primary    │─┼────────→│  │  DR Standby │ │
│  │  (active)   │ │  repl   │  │  (passive)  │ │
│  └─────────────┘ │         │  └─────────────┘ │
│                   │         │                   │
│  RPO: seconds     │         │  Promoted during  │
│  RTO: automatic   │         │  region failure   │
└──────────────────┘         └──────────────────┘
```

### Failover Mechanisms by Database

| Database | HA Solution | Failover Type | Typical RTO |
|----------|-------------|---------------|-------------|
| PostgreSQL | Patroni + etcd | Automatic | 30–60 seconds |
| PostgreSQL | AWS RDS Multi-AZ | Automatic | 60–120 seconds |
| PostgreSQL | Cloud SQL HA | Automatic | 30–60 seconds |
| MySQL | InnoDB Cluster (Group Replication) | Automatic | 5–30 seconds |
| MySQL | AWS Aurora | Automatic | 30 seconds |
| MongoDB | Replica Set (3+ nodes) | Automatic election | 10–30 seconds |
| Redis | Redis Sentinel / Cluster | Automatic | 10–30 seconds |
| SQL Server | Always On Availability Groups | Automatic | 30–60 seconds |

### PostgreSQL HA with Patroni

Patroni manages automatic failover using etcd for leader election. Configure synchronous replication for zero RPO; typical RTO is 30–60 seconds. Always run three or more nodes to maintain quorum during failures.

## Disaster Scenarios and Response Playbooks

### Scenario 1: Primary Database Server Failure

| Step | Action | Time |
|------|--------|------|
| 1 | Automated health check detects failure | 0–10s |
| 2 | Patroni/RDS promotes standby to primary | 10–60s |
| 3 | DNS/connection string updated (automatic or manual) | 0–60s |
| 4 | Application reconnects to new primary | 10–30s |
| 5 | Verify application functionality | 2–5 min |
| 6 | Provision replacement standby | 15–30 min |

```bash
# Manual PostgreSQL failover with Patroni (if auto-failover fails)
patronictl failover postgres-cluster --candidate postgres-node-2 --force

# Verify new primary
patronictl list
```

### Scenario 2: Data Center / Region Outage

| Step | Action | Time |
|------|--------|------|
| 1 | Monitoring detects region unreachable | 1–5 min |
| 2 | Incident commander declares disaster | 5 min |
| 3 | Promote DR region standby to primary | 5–15 min |
| 4 | Update DNS to point to DR region | 5–60 min (TTL dependent) |
| 5 | Redirect application traffic to DR region | 5–15 min |
| 6 | Verify data integrity in DR region | 15–30 min |
| 7 | Communicate status to stakeholders | Ongoing |

```bash
# AWS RDS cross-region DR failover
aws rds promote-read-replica \
  --db-instance-identifier dr-replica-eu-west \
  --region eu-west-1

# Update application connection string
export DATABASE_URL="postgresql://user:pass@dr-replica-eu-west.region.rds.amazonaws.com:5432/mydb"
```

### Scenario 3: Accidental Data Deletion

| Step | Action | Time |
|------|--------|------|
| 1 | Detect deletion (monitoring alert or user report) | 1–60 min |
| 2 | **Stop all writes immediately** to prevent cascading damage | Immediate |
| 3 | Identify scope of deletion (which tables, rows, time range) | 5–15 min |
| 4 | Choose recovery method (PITR, table restore, logical backup) | 5 min |
| 5 | Restore to a temporary instance at point before deletion | 15–60 min |
| 6 | Extract and merge deleted data back into production | 30 min–4 hours |
| 7 | Verify data integrity | 15–30 min |
| 8 | Resume normal operations | Immediate |

```sql
-- PostgreSQL: recover accidentally deleted rows via PITR to temp instance
-- On temp instance restored to 5 minutes before deletion:
CREATE TABLE recovered_orders AS
SELECT * FROM orders
WHERE deleted_at IS NOT NULL
  AND deleted_at > '2024-01-15 14:25:00';

-- Export and import to production
\copy recovered_orders TO '/tmp/recovered_orders.csv' CSV HEADER
-- On production:
\copy orders FROM '/tmp/recovered_orders.csv' CSV HEADER
```

### Scenario 4: Ransomware / Data Corruption

| Step | Action | Time |
|------|--------|------|
| 1 | Isolate affected systems (disconnect from network) | Immediate |
| 2 | Assess scope — which systems and data are affected | 30 min–2 hours |
| 3 | **Do not pay ransom** — restore from clean backups | — |
| 4 | Provision clean infrastructure in isolated environment | 1–4 hours |
| 5 | Restore from last verified clean backup | 1–8 hours |
| 6 | Apply all security patches before reconnecting | 1–2 hours |
| 7 | Audit for persistence mechanisms (backdoors) | 2–8 hours |
| 8 | Gradually restore service with enhanced monitoring | 2–4 hours |

**Critical:** Maintain offline/air-gapped backups that ransomware cannot reach. Cloud backups with object lock (S3 Object Lock, Azure Immutable Blob) prevent encryption of backup files.

```bash
# S3 Object Lock for ransomware-proof backups
aws s3api put-object-lock-configuration \
  --bucket database-backups \
  --object-lock-configuration '{
    "ObjectLockEnabled": "Enabled",
    "Rule": {"DefaultRetention": {"Mode": "COMPLIANCE", "Days": 30}}
  }'
```

### Scenario 5: Schema Migration Gone Wrong

Stop the deployment pipeline immediately. If forward-fix is not possible within minutes, restore from the pre-migration `pg_dump` backup and roll back the application version. Always take a verified backup before running migrations.

## DR Testing

Untested DR plans are fiction. Test regularly:

| Test Type | Frequency | Scope | Duration |
|-----------|-----------|-------|----------|
| Backup restore verification | Monthly (automated) | Single table or full DB | 30 min |
| Failover drill | Quarterly | Promote standby, verify app | 1–2 hours |
| Full DR simulation | Annually | Region failover, full recovery | 4–8 hours |
| Chaos engineering | Ongoing | Random failure injection | Continuous |

```bash
# Quarterly failover drill checklist
# 1. Notify team of planned drill
# 2. Record current replication lag
# 3. Trigger failover
patronictl failover postgres-cluster --candidate postgres-node-2
# 4. Verify application connects to new primary
# 5. Run smoke tests (login, create order, query data)
# 6. Measure actual RTO
# 7. Fail back to original primary (or keep new primary)
# 8. Document results and update runbooks
```

## DR Documentation Requirements

Every production database needs a runbook with: system topology, RPO/RTO targets, on-call contacts, backup locations and retention, failover commands, and recovery procedures. Include the date of the last successful restore test.

| Regulation | Key Requirement |
|------------|-----------------|
| HIPAA / PCI DSS | Encrypted backups, tested recovery, audit trails |
| GDPR | EU data residency, purpose-limited retention |
| SOC 2 | Monitored backup success, documented procedures |

## Cost of DR Tiers

| Tier | Monthly Cost (PostgreSQL, 100 GB) | What You Get |
|------|----------------------------------|--------------|
| Tier 0 | $30 (single instance + daily backup) | 24h RPO, manual recovery |
| Tier 1 | $60 (Multi-AZ + hourly backup) | 1h RPO, 4h RTO |
| Tier 2 | $150 (Multi-AZ + cross-region replica) | 5min RPO, 30min RTO |
| Tier 3 | $400 (sync cross-region + automated failover) | Near-zero RPO, 5min RTO |
| Tier 4 | $800+ (active-active multi-region) | Zero RPO, <1min RTO |

## Key Takeaways

- Define RPO and RTO based on business impact, not technical preferences
- Backups are mandatory at every tier — failover does not replace backups
- Test your DR plan quarterly — untested plans fail when needed most
- Automate failover for Tier 2+ — manual failover at 3 AM always takes longer than planned
- Maintain air-gapped backups for ransomware protection
- Document runbooks with exact commands — during a disaster, nobody remembers syntax
- Start with Tier 1 (daily backups + Multi-AZ) and upgrade tiers based on business growth
- The cost of DR is always less than the cost of permanent data loss
