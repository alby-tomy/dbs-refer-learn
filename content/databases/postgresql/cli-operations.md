---
title: "CLI & Operations"
description: "psql shell, remote access, service control, backup/restore, and admin commands for PostgreSQL."
difficulty: intermediate
tags: ["postgresql", "cli", "psql", "operations", "remote"]
order: 9
---

## Connecting with psql

```bash
# Local (default user/db)
psql -U postgres -d mydb

# With host and port
psql -h localhost -p 5432 -U postgres -d mydb

# Connection URI
psql "postgresql://postgres:password@localhost:5432/mydb"

# One-shot query (no interactive shell)
psql -U postgres -d mydb -c "SELECT version();"

# Run SQL file
psql -U postgres -d mydb -f schema.sql
```

### Useful psql meta-commands

| Command | Purpose |
|---------|---------|
| `\l` | List databases |
| `\c dbname` | Connect to database |
| `\dt` | List tables |
| `\d tablename` | Describe table |
| `\di` | List indexes |
| `\du` | List roles/users |
| `\dn` | List schemas |
| `\x` | Toggle expanded display |
| `\timing` | Show query timing |
| `\q` | Quit |

---

## Remote Access

### Direct TCP connection

```bash
# From your machine to remote Postgres
psql -h db.example.com -p 5432 -U appuser -d production

# Force SSL
psql "postgresql://appuser@db.example.com:5432/production?sslmode=require"
```

### SSH tunnel (recommended for private servers)

```bash
# Local port 5433 → remote Postgres on 5432
ssh -L 5433:localhost:5432 user@bastion.example.com -N

# Then connect locally through the tunnel
psql -h localhost -p 5433 -U appuser -d production
```

### Enable remote connections (server-side)

```bash
# postgresql.conf
listen_addresses = '*'   # or specific IPs
port = 5432

# pg_hba.conf — allow SSL from app subnet
# hostssl  all  all  10.0.0.0/8  scram-sha-256

# Reload config
sudo systemctl reload postgresql
# or
psql -U postgres -c "SELECT pg_reload_conf();"
```

---

## Service Management

```bash
# systemd (Linux)
sudo systemctl start postgresql
sudo systemctl stop postgresql
sudo systemctl restart postgresql
sudo systemctl status postgresql
sudo systemctl enable postgresql

# macOS (Homebrew)
brew services start postgresql@16
brew services stop postgresql@16

# Windows
net start postgresql-x64-16
net stop postgresql-x64-16
```

---

## Backup & Restore

```bash
# Logical dump (SQL)
pg_dump -U postgres -d mydb -F p -f mydb.sql
pg_dump -U postgres -d mydb -F c -f mydb.dump   # custom format

# All databases
pg_dumpall -U postgres -f all_dbs.sql

# Schema only / data only
pg_dump -U postgres -d mydb --schema-only -f schema.sql
pg_dump -U postgres -d mydb --data-only -f data.sql

# Restore
psql -U postgres -d mydb -f mydb.sql
pg_restore -U postgres -d mydb -c mydb.dump

# Physical base backup (for PITR)
pg_basebackup -h localhost -U replicator -D /backup/base -Fp -Xs -P
```

---

## Admin & Monitoring Commands

```sql
-- Active connections
SELECT pid, usename, application_name, client_addr, state, query
FROM pg_stat_activity WHERE state <> 'idle';

-- Kill a query / session
SELECT pg_cancel_backend(pid);   -- cancel query
SELECT pg_terminate_backend(pid); -- kill connection

-- Database sizes
SELECT datname, pg_size_pretty(pg_database_size(datname)) FROM pg_database;

-- Table / index sizes
SELECT relname, pg_size_pretty(pg_total_relation_size(relid))
FROM pg_catalog.pg_statio_user_tables ORDER BY pg_total_relation_size(relid) DESC;

-- Long-running queries
SELECT pid, now() - query_start AS duration, query
FROM pg_stat_activity WHERE state = 'active' ORDER BY duration DESC;

-- Vacuum / analyze
VACUUM (VERBOSE, ANALYZE) mytable;
REINDEX TABLE mytable;
```

```bash
# Check config location
psql -U postgres -c "SHOW config_file;"
psql -U postgres -c "SHOW data_directory;"
```

---

## User & Permission Ops

```sql
CREATE ROLE appuser WITH LOGIN PASSWORD 'secure_pass';
CREATE DATABASE mydb OWNER appuser;
GRANT CONNECT ON DATABASE mydb TO appuser;
GRANT USAGE ON SCHEMA public TO appuser;
GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO appuser;
ALTER DEFAULT PRIVILEGES IN SCHEMA public
  GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO appuser;
```

---

## Production Tips

- Prefer **SSH tunnels or VPN** over exposing Postgres publicly
- Always use `sslmode=require` (or `verify-full`) for remote connections
- Use a dedicated replication / backup role with limited privileges
- Schedule `pg_dump` or continuous WAL archiving for PITR
- Monitor `pg_stat_activity` and connection pool saturation (PgBouncer)
