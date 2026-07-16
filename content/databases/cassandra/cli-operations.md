---
title: "CLI & Operations"
description: "cqlsh, nodetool, remote access, service control, backup, and cluster ops for Apache Cassandra."
difficulty: intermediate
tags: ["cassandra", "cli", "cqlsh", "nodetool", "operations", "remote"]
order: 8
---

## Connecting with cqlsh

```bash
# Local default (9042)
cqlsh
cqlsh 127.0.0.1 9042

# With credentials
cqlsh host.example.com 9042 -u cassandra -p cassandra

# Keyspace on connect
cqlsh -k mykeyspace

# Execute file / one statement
cqlsh -f schema.cql
cqlsh -e "DESCRIBE KEYSPACES;"
```

### Useful cqlsh commands

| Command | Purpose |
|---------|---------|
| `DESCRIBE KEYSPACES;` | List keyspaces |
| `USE mykeyspace;` | Switch keyspace |
| `DESCRIBE TABLES;` | List tables |
| `DESCRIBE TABLE t;` | Table schema |
| `CONSISTENCY QUORUM;` | Set consistency |
| `TRACING ON;` | Enable query tracing |
| `exit` | Quit |

---

## Remote Access

```bash
# Direct CQL (native transport)
cqlsh db.example.com 9042 -u appuser -p 'secret'

# SSH tunnel
ssh -L 9042:localhost:9042 user@bastion.example.com -N
cqlsh 127.0.0.1 9042 -u appuser -p 'secret'
```

### Server-side (cassandra.yaml)

```yaml
# Listen / broadcast for cluster
listen_address: 10.0.1.10
rpc_address: 0.0.0.0
broadcast_rpc_address: 10.0.1.10
native_transport_port: 9042

# Authentication
authenticator: PasswordAuthenticator
authorizer: CassandraAuthorizer
```

```bash
sudo systemctl restart cassandra
```

---

## Service Management

```bash
# systemd
sudo systemctl start cassandra
sudo systemctl stop cassandra
sudo systemctl restart cassandra
sudo systemctl status cassandra

# Manual
cassandra -f          # foreground
nodetool status       # verify after start
```

---

## nodetool — Cluster Operations

```bash
# Cluster health
nodetool status
nodetool info
nodetool describecluster
nodetool ring

# Compaction / cleanup
nodetool compact mykeyspace mytable
nodetool cleanup mykeyspace
nodetool garbagecollect mykeyspace mytable

# Repair (critical for consistency)
nodetool repair mykeyspace
nodetool repair -pr mykeyspace          # primary range

# Snapshots (backup)
nodetool snapshot -t pre_migrate mykeyspace
nodetool listsnapshots
nodetool clearsnapshot -t pre_migrate

# Drain before shutdown (safe stop)
nodetool drain
sudo systemctl stop cassandra

# Decommission node
nodetool decommission
```

---

## Backup & Restore

```bash
# Snapshot-based backup
nodetool snapshot -t daily_$(date +%F) mykeyspace

# Snapshots live under data dir, e.g.:
# /var/lib/cassandra/data/mykeyspace/table-*/snapshots/daily_...

# Copy snapshot SSTables to backup storage
rsync -av /var/lib/cassandra/data/mykeyspace/*/snapshots/daily_* /backup/

# Restore: stop writes, clear data, restore SSTables, refresh
nodetool refresh -- mykeyspace mytable
```

---

## Admin CQL

```sql
CREATE ROLE appuser WITH PASSWORD = 'secure' AND LOGIN = true;
GRANT SELECT ON KEYSPACE mykeyspace TO appuser;
GRANT MODIFY ON KEYSPACE mykeyspace TO appuser;
LIST ROLES;
LIST ALL PERMISSIONS OF appuser;
```

```bash
# Tracing a query
cqlsh -e "TRACING ON; SELECT * FROM mykeyspace.events WHERE id=uuid();"
```

---

## Production Tips

- Keep JMX (`nodetool`) on private networks only
- Run regular **repairs** (or use Reaper) to prevent inconsistency
- Prefer SSH tunnels / VPN for remote cqlsh
- Monitor via `nodetool tpstats`, `tablestats`, and JVM metrics
- Always `nodetool drain` before planned node shutdown
