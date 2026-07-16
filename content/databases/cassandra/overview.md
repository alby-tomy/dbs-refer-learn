---
title: "Cassandra Overview"
description: "Introduction to Apache Cassandra architecture, CQL basics, cluster topology, and when to choose it."
difficulty: beginner
tags: ["cassandra", "overview"]
order: 1
---

# Cassandra Overview

Apache Cassandra is a distributed wide-column NoSQL database designed for linear write scalability, multi-datacenter replication, and continuous availability with no single point of failure.

## Core Concepts

| Concept | Description |
|---------|-------------|
| **Cluster** | Group of nodes that store and replicate data |
| **Node** | Single Cassandra instance |
| **Keyspace** | Top-level namespace (like a database) |
| **Table** | Collection of rows with a defined primary key |
| **Partition key** | Determines which node stores a row |
| **Clustering column** | Orders rows within a partition |
| **Coordinator** | Node that handles a client request |

## Basic CQL Operations

```sql
-- Create keyspace with NetworkTopologyStrategy
CREATE KEYSPACE ecommerce
WITH replication = {
  'class': 'NetworkTopologyStrategy',
  'dc1': 3
};

USE ecommerce;

CREATE TABLE products (
  category text,
  product_id uuid,
  name text,
  price decimal,
  in_stock boolean,
  PRIMARY KEY ((category), product_id)
);

INSERT INTO products (category, product_id, name, price, in_stock)
VALUES ('electronics', uuid(), 'Wireless Mouse', 29.99, true);

SELECT * FROM products WHERE category = 'electronics';

UPDATE products SET price = 24.99
WHERE category = 'electronics' AND product_id = 550e8400-e29b-41d4-a716-446655440000;

DELETE FROM products
WHERE category = 'electronics' AND product_id = 550e8400-e29b-41d4-a716-446655440000;
```

## Architecture at a Glance

Cassandra uses a **peer-to-peer ring**. Data is partitioned by hashing the partition key onto a token ring. Each node owns a token range and replicates data to other nodes based on the replication factor.

```
Client → Any Node (coordinator) → Replicas (based on consistency level)
```

There is no primary/secondary hierarchy. Every node can accept reads and writes.

## Deployment Topology

| Mode | Description |
|------|-------------|
| **Single DC** | Development or small production |
| **Multi-DC** | Active-active across regions for HA and locality |
| **Cloud / managed** | Astra DB, Amazon Keyspaces, DataStax Enterprise |

```bash
# Check cluster status
nodetool status
# UN = Up/Normal, DN = Down/Normal

# Keyspace replication
DESCRIBE KEYSPACE ecommerce;
```

## When to Use Cassandra

**Good fit:**
- High write throughput (IoT, event logs, metrics, clickstreams)
- Multi-datacenter active-active with tunable consistency
- Time-series and wide-row access patterns
- Always-on availability over strong consistency

**Consider alternatives when:**
- Complex joins, ad-hoc queries, or multi-row ACID transactions are primary needs
- Dataset is small and a single RDBMS or document store is simpler
- Team is unfamiliar with query-first data modeling

## Production Tips

1. **Use `NetworkTopologyStrategy`** — never `SimpleStrategy` in production.
2. **Design tables for queries** — Cassandra cannot efficiently answer arbitrary WHERE clauses.
3. **Keep partitions bounded** — aim for under ~100 MB per partition.
4. **Set consistency deliberately** — `LOCAL_QUORUM` is a common production default.
5. **Enable authentication and TLS** — Cassandra does not secure itself by default.
6. **Monitor compaction and tombstones** — they dominate operational pain at scale.
7. **Prefer prepared statements** in drivers — reduces parsing overhead and injection risk.

## Driver Example (Python)

```python
from cassandra.cluster import Cluster
from cassandra.query import SimpleStatement

cluster = Cluster(["127.0.0.1"], port=9042)
session = cluster.connect("ecommerce")

rows = session.execute(
    "SELECT name, price FROM products WHERE category = %s",
    ["electronics"],
)
for row in rows:
    print(row.name, row.price)
```

## Key Takeaways

Cassandra trades flexible querying for write scale and availability. Success depends on query-first modeling, careful partition key design, and operational discipline around compaction, repair, and consistency levels.
