---
title: "MySQL Overview"
description: "Introduction to MySQL architecture, data types, storage engines, and production fundamentals."
difficulty: beginner
tags: ["mysql", "overview"]
order: 1
---

# MySQL Overview

MySQL is the world's most widely deployed open-source relational database. Owned by Oracle, it powers web applications, SaaS platforms, and enterprise systems. Understanding its architecture and defaults is critical for production success.

## Why MySQL?

- **Proven at scale** — used by Facebook, Twitter, Shopify, and thousands of enterprises
- **Simple replication** — mature primary-replica topology
- **Large ecosystem** — ORMs, hosting (RDS, PlanetScale, Aurora), tooling
- **Flexible storage engines** — InnoDB (default), MyISAM (legacy), and others
- **Strong community** and extensive documentation

## Architecture Overview

```
┌─────────────┐     ┌──────────────────────────────────┐
│   Client    │────▶│  Connection / Thread Handler   │
└─────────────┘     └──────────────┬───────────────────┘
                                   │
                    ┌──────────────▼───────────────────┐
                    │  SQL Parser → Optimizer → Executor│
                    └──────────────┬───────────────────┘
                                   │
                    ┌──────────────▼───────────────────┐
                    │  Storage Engine API (InnoDB)    │
                    │  Buffer Pool │ Redo Log │ Locks  │
                    └────────────────────────────────┘
```

| Component | Role |
|-----------|------|
| Connection handler | One thread per connection (traditionally) |
| Parser/Optimizer | SQL parsing, plan generation |
| InnoDB buffer pool | In-memory data and index cache |
| Redo log | Crash recovery durability |
| Binary log | Replication and point-in-time recovery |

```sql
-- Check version and engine
SELECT VERSION();
SHOW ENGINES;
SHOW VARIABLES LIKE 'default_storage_engine';
```

## Installation and Connection

```bash
# Docker
docker run -d --name mysql-dev \
  -e MYSQL_ROOT_PASSWORD=devpassword \
  -e MYSQL_DATABASE=app_dev \
  -p 3306:3306 \
  mysql:8.0

# Connect
mysql -h 127.0.0.1 -u root -p app_dev
```

```sql
-- Create application user with least privilege
CREATE USER 'app'@'%' IDENTIFIED BY 'secure-password';
CREATE DATABASE app_production CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
GRANT SELECT, INSERT, UPDATE, DELETE ON app_production.* TO 'app'@'%';
FLUSH PRIVILEGES;
```

## Character Sets and Collations

Always use `utf8mb4` — the original `utf8` in MySQL is a 3-byte subset that cannot store emoji or some Unicode characters.

```sql
CREATE TABLE users (
    id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    email VARCHAR(255) NOT NULL,
    name VARCHAR(255) NOT NULL,
    bio TEXT,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Case-insensitive email uniqueness
CREATE UNIQUE INDEX idx_users_email ON users (email);
-- Or use a case-insensitive collation: utf8mb4_0900_ai_ci (MySQL 8.0 default)
```

**Edge case:** Collation affects sorting and comparison. `utf8mb4_bin` is case-sensitive; `utf8mb4_unicode_ci` is case-insensitive.

## Core Data Types

| Category | Types | Notes |
|----------|-------|-------|
| Integer | `TINYINT`, `INT`, `BIGINT` | Use `UNSIGNED` for non-negative only values |
| Decimal | `DECIMAL(p,s)` | Use for money — never `FLOAT`/`DOUBLE` |
| String | `VARCHAR(n)`, `TEXT`, `CHAR(n)` | `VARCHAR(255)` is common; longer → `TEXT` |
| Date/Time | `DATE`, `TIME`, `DATETIME`, `TIMESTAMP` | `TIMESTAMP` is timezone-aware (UTC storage) |
| JSON | `JSON` | Binary format, validated on insert (MySQL 5.7+) |
| Binary | `BLOB`, `BINARY`, `VARBINARY` | Store hashes, encrypted data |

```sql
CREATE TABLE orders (
    id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    user_id BIGINT UNSIGNED NOT NULL,
    total DECIMAL(12, 2) NOT NULL CHECK (total >= 0),
    status ENUM('pending', 'paid', 'shipped', 'cancelled') NOT NULL DEFAULT 'pending',
    metadata JSON,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    INDEX idx_orders_user (user_id),
    CONSTRAINT fk_orders_user FOREIGN KEY (user_id) REFERENCES users(id)
) ENGINE=InnoDB;
```

**Production tip:** Avoid `ENUM` for values that change frequently — adding values requires `ALTER TABLE`. Use `VARCHAR` with application validation or a lookup table.

## SQL Modes

MySQL's behavior varies significantly by `sql_mode`:

```sql
SHOW VARIABLES LIKE 'sql_mode';

-- Recommended production settings (MySQL 8.0)
SET GLOBAL sql_mode = 'STRICT_TRANS_TABLES,NO_ZERO_DATE,NO_ZERO_IN_DATE,ERROR_FOR_DIVISION_BY_ZERO,NO_ENGINE_SUBSTITUTION';
```

| Mode | Effect |
|------|--------|
| `STRICT_TRANS_TABLES` | Reject invalid data instead of truncating |
| `ONLY_FULL_GROUP_BY` | Require all SELECT columns in GROUP BY or aggregated |
| `NO_ZERO_DATE` | Reject `0000-00-00` dates |

## Users, Privileges, and Security

```sql
-- Read-only replica user
CREATE USER 'replica'@'%' IDENTIFIED BY 'repl-password';
GRANT REPLICATION SLAVE ON *.* TO 'replica'@'%';

-- Show grants
SHOW GRANTS FOR 'app'@'%';
```

- Use TLS for connections in production
- Store credentials in a secrets manager, not application config files
- Disable remote root login

## Useful System Queries

```sql
-- Database sizes
SELECT
    table_schema AS db,
    ROUND(SUM(data_length + index_length) / 1024 / 1024, 2) AS size_mb
FROM information_schema.tables
GROUP BY table_schema
ORDER BY size_mb DESC;

-- Table sizes
SELECT
    table_name,
    ROUND(data_length / 1024 / 1024, 2) AS data_mb,
    ROUND(index_length / 1024 / 1024, 2) AS index_mb,
    table_rows
FROM information_schema.tables
WHERE table_schema = 'app_production'
ORDER BY data_length + index_length DESC;

-- Process list
SHOW FULL PROCESSLIST;

-- InnoDB status
SHOW ENGINE INNODB STATUS\G
```

## Configuration Essentials

Key parameters in `my.cnf`:

| Parameter | Recommendation |
|-----------|----------------|
| `innodb_buffer_pool_size` | 50–70% of RAM on dedicated server |
| `innodb_log_file_size` | 1–4 GB for write-heavy workloads |
| `max_connections` | 200–500 with connection pooling |
| `character-set-server` | `utf8mb4` |
| `binlog_format` | `ROW` (required for reliable replication) |
| `gtid_mode` | `ON` (simplifies failover) |

## MySQL 8.0 Key Features

- **Window functions** and **CTEs** (WITH clauses)
- **Invisible indexes** for testing index removal
- **Descending indexes**
- **JSON improvements** — multi-valued indexes, aggregation functions
- **Role-based access control**
- **InnoDB as default** — MyISAM deprecated for most uses

```sql
-- Invisible index (test before dropping)
CREATE INDEX idx_test ON orders (status) INVISIBLE;
ALTER TABLE orders ALTER INDEX idx_test VISIBLE;
```

## Edge Cases and Gotchas

1. **Silent truncation:** Without strict mode, `INSERT INTO t (name) VALUES ('very long string...')` truncates silently.
2. **`0000-00-00` dates:** Allowed without strict mode; breaks many applications.
3. **Implicit type conversion:** `WHERE varchar_col = 123` converts column to number — index unusable.
4. **`GROUP BY` behavior:** MySQL 8.0 enforces `ONLY_FULL_GROUP_BY` by default — queries that worked on 5.7 may break.
5. **Auto-increment gaps:** Rollbacks and duplicate key errors create gaps — this is normal, not a bug.

```sql
-- Check auto_increment current value
SELECT AUTO_INCREMENT
FROM information_schema.tables
WHERE table_schema = 'app_production' AND table_name = 'orders';
```

## Next Steps

Continue with **Queries** for JOINs, CTEs, and window functions; **Indexing** for B-tree optimization; and **Storage Engines** to understand InnoDB vs MyISAM trade-offs.
