---
title: "CLI & Operations"
description: "mysql client, remote access, service control, backup/restore, and admin commands for MySQL."
difficulty: intermediate
tags: ["mysql", "cli", "operations", "remote"]
order: 9
---

## Connecting with mysql Client

```bash
# Local
mysql -u root -p
mysql -u root -p mydb

# Host and port
mysql -h localhost -P 3306 -u root -p mydb

# Execute one query
mysql -u root -p -e "SHOW DATABASES;"

# Run SQL file
mysql -u root -p mydb < schema.sql

# Quiet / batch mode (scripting)
mysql -u root -p -N -B -e "SELECT id, name FROM users;"
```

### Useful mysql meta-commands

| Command | Purpose |
|---------|---------|
| `SHOW DATABASES;` | List databases |
| `USE dbname;` | Switch database |
| `SHOW TABLES;` | List tables |
| `DESCRIBE tablename;` | Table structure |
| `SHOW INDEX FROM t;` | List indexes |
| `SHOW PROCESSLIST;` | Active queries |
| `STATUS;` | Server status |
| `exit` or `\q` | Quit |

---

## Remote Access

```bash
# Direct remote connection
mysql -h db.example.com -P 3306 -u appuser -p production

# SSL required
mysql -h db.example.com -u appuser -p --ssl-mode=REQUIRED production

# SSH tunnel
ssh -L 3307:localhost:3306 user@bastion.example.com -N
mysql -h 127.0.0.1 -P 3307 -u appuser -p production
```

### Server-side remote setup

```sql
-- Create remote user (restrict by IP)
CREATE USER 'appuser'@'10.0.%' IDENTIFIED BY 'secure_pass';
GRANT SELECT, INSERT, UPDATE, DELETE ON mydb.* TO 'appuser'@'10.0.%';
FLUSH PRIVILEGES;
```

```bash
# my.cnf / mysqld.cnf
bind-address = 0.0.0.0   # or specific interface
# Then restart: sudo systemctl restart mysql
```

---

## Service Management

```bash
# systemd
sudo systemctl start mysql    # or mysqld / mariadb
sudo systemctl stop mysql
sudo systemctl restart mysql
sudo systemctl status mysql

# macOS Homebrew
brew services start mysql
brew services stop mysql

# Windows
net start MySQL80
net stop MySQL80
```

---

## Backup & Restore

```bash
# Logical dump
mysqldump -u root -p mydb > mydb.sql
mysqldump -u root -p --all-databases > all.sql
mysqldump -u root -p --single-transaction --routines --triggers mydb > mydb.sql

# Specific tables
mysqldump -u root -p mydb users orders > tables.sql

# Schema only / data only
mysqldump -u root -p --no-data mydb > schema.sql
mysqldump -u root -p --no-create-info mydb > data.sql

# Restore
mysql -u root -p mydb < mydb.sql

# Binary / physical (Percona XtraBackup example)
xtrabackup --backup --target-dir=/backup/full
```

---

## Admin & Monitoring

```sql
SHOW PROCESSLIST;
SHOW FULL PROCESSLIST;
KILL 12345;                    -- kill connection by Id

SHOW STATUS LIKE 'Threads_%';
SHOW STATUS LIKE 'Questions';
SHOW GLOBAL VARIABLES LIKE 'max_connections';
SHOW ENGINE INNODB STATUS\G

-- Table sizes
SELECT table_schema, table_name,
       ROUND(data_length/1024/1024, 2) AS data_mb,
       ROUND(index_length/1024/1024, 2) AS index_mb
FROM information_schema.tables
WHERE table_schema = 'mydb'
ORDER BY data_length + index_length DESC;
```

```bash
# Check error log / config
mysql -u root -p -e "SHOW VARIABLES LIKE 'log_error';"
mysql -u root -p -e "SHOW VARIABLES LIKE 'datadir';"
```

---

## User & Permission Ops

```sql
CREATE USER 'appuser'@'localhost' IDENTIFIED BY 'secure_pass';
GRANT ALL PRIVILEGES ON mydb.* TO 'appuser'@'localhost';
REVOKE DROP ON mydb.* FROM 'appuser'@'localhost';
SHOW GRANTS FOR 'appuser'@'localhost';
DROP USER 'appuser'@'localhost';
FLUSH PRIVILEGES;
```

---

## Production Tips

- Prefer SSH tunnels / private networks; never expose 3306 publicly
- Use `--single-transaction` with InnoDB for consistent dumps without locking
- Monitor `Threads_connected` vs `max_connections`
- Enable slow query log: `slow_query_log = ON`, `long_query_time = 1`
- Use `mysql_config_editor` to store login paths instead of passwords in scripts
