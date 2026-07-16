---
title: "Database Normalization"
description: "From First Normal Form through BCNF, plus when and how to denormalize for performance without sacrificing integrity."
difficulty: intermediate
tags: ["normalization", "schema-design", "data-modeling", "fundamentals"]
order: 2
---

# Database Normalization

Normalization is the process of organizing data to reduce redundancy and prevent update anomalies. A well-normalized schema is easier to maintain, less prone to inconsistency, and typically smaller on disk. Understanding normalization — and its deliberate reversal through denormalization — is core to effective schema design.

## The Problem Normalization Solves

Consider this denormalized `orders` table:

```sql
-- ANTI-PATTERN: repeating customer data on every order
CREATE TABLE orders_bad (
    order_id       INTEGER PRIMARY KEY,
    customer_name  TEXT,
    customer_email TEXT,
    product_name   TEXT,
    product_price  NUMERIC(10,2),
    quantity       INTEGER
);
```

**Update anomaly:** Changing a customer's email requires updating every order row.

**Insert anomaly:** You cannot add a new product without an order.

**Delete anomaly:** Deleting the last order for a product removes all record of that product.

Normalization decomposes this into related tables with clear responsibilities.

## Functional Dependencies

Before normal forms, understand **functional dependencies (FDs)**:

> Attribute B is functionally dependent on attribute A if each value of A determines exactly one value of B.

Written as: `A → B`

Example: `customer_id → customer_email` (one customer, one email)

| Notation | Meaning |
|----------|---------|
| `X → Y` | Knowing X tells you Y |
| `X → Y, Z` | X determines both Y and Z |
| Candidate key | Minimal set of attributes that uniquely identify a row |

## First Normal Form (1NF)

**Rule:** Each column holds atomic (indivisible) values, and each row is unique.

### Violations

```sql
-- Violates 1NF: phone_numbers is a comma-separated list
CREATE TABLE contacts_bad (
    id            INTEGER PRIMARY KEY,
    name          TEXT,
    phone_numbers TEXT  -- "555-0100,555-0101"
);
```

### Corrected

```sql
CREATE TABLE contacts (
    id   INTEGER PRIMARY KEY,
    name TEXT NOT NULL
);

CREATE TABLE contact_phones (
    contact_id INTEGER REFERENCES contacts(id),
    phone      TEXT NOT NULL,
    PRIMARY KEY (contact_id, phone)
);
```

### Real-World Note

JSON/JSONB columns (PostgreSQL) or `ARRAY` types can store non-atomic values while the table is technically in 1NF if you treat the column as a single atomic value. This is a pragmatic trade-off — you lose query flexibility inside the blob.

## Second Normal Form (2NF)

**Rule:** 1NF + every non-key attribute fully depends on the **entire** primary key (no partial dependencies).

Applies when the primary key is **composite**.

```sql
-- Composite PK: (order_id, product_id)
-- Violates 2NF: product_name depends only on product_id, not the full key
CREATE TABLE order_items_bad (
    order_id      INTEGER,
    product_id    INTEGER,
    product_name  TEXT,        -- partial dependency on product_id
    quantity      INTEGER,
    PRIMARY KEY (order_id, product_id)
);
```

### Corrected

```sql
CREATE TABLE products (
    product_id   INTEGER PRIMARY KEY,
    product_name TEXT NOT NULL
);

CREATE TABLE order_items (
    order_id   INTEGER REFERENCES orders(order_id),
    product_id INTEGER REFERENCES products(product_id),
    quantity   INTEGER NOT NULL CHECK (quantity > 0),
    PRIMARY KEY (order_id, product_id)
);
```

## Third Normal Form (3NF)

**Rule:** 2NF + no **transitive dependencies** (non-key attributes must not depend on other non-key attributes).

```sql
-- Violates 3NF: zip_code → city, state (transitive via zip_code)
CREATE TABLE customers_bad (
    customer_id INTEGER PRIMARY KEY,
    name        TEXT,
    zip_code    TEXT,
    city        TEXT,  -- depends on zip_code, not customer_id
    state       TEXT
);
```

### Corrected

```sql
CREATE TABLE zip_codes (
    zip_code TEXT PRIMARY KEY,
    city     TEXT NOT NULL,
    state    TEXT NOT NULL
);

CREATE TABLE customers (
    customer_id INTEGER PRIMARY KEY,
    name        TEXT NOT NULL,
    zip_code    TEXT REFERENCES zip_codes(zip_code)
);
```

### Real-World Use Cases

3NF is the practical target for most OLTP schemas. ERP systems, CRMs, and SaaS applications typically normalize to 3NF unless profiling reveals read bottlenecks.

## Boyce-Codd Normal Form (BCNF)

**Rule:** For every non-trivial FD `X → Y`, X must be a **superkey** (contains a candidate key).

BCNF is stricter than 3NF. Every table in BCNF is in 3NF, but not vice versa.

```sql
-- Violates BCNF: teacher_id → department (teacher determines department)
-- But (course_id, teacher_id) is the key — teacher_id is not a superkey
CREATE TABLE course_instructors_bad (
    course_id    TEXT,
    teacher_id   TEXT,
    department   TEXT,  -- FD: teacher_id → department
    PRIMARY KEY (course_id, teacher_id)
);
```

### Corrected

```sql
CREATE TABLE teachers (
    teacher_id TEXT PRIMARY KEY,
    department TEXT NOT NULL
);

CREATE TABLE course_instructors (
    course_id  TEXT,
    teacher_id TEXT REFERENCES teachers(teacher_id),
    PRIMARY KEY (course_id, teacher_id)
);
```

### When BCNF Matters

- Academic and compliance-heavy domains where redundancy is unacceptable
- When 3NF tables still exhibit update anomalies due to overlapping candidate keys
- Rarely a hard requirement in startup MVPs — optimize when anomalies appear in production

## Higher Normal Forms (Brief)

4NF eliminates multi-valued dependencies; 5NF eliminates join dependencies; 6NF targets temporal data. These are specialized — 3NF/BCNF covers 95% of production schema design.

## Normalization Process (Step-by-Step)

1. **Identify entities** — nouns in requirements (User, Order, Product).
2. **Assign primary keys** — natural vs. surrogate (auto-increment, UUID).
3. **List attributes and FDs** — what determines what?
4. **Decompose tables** — split until 3NF/BCNF.
5. **Add foreign keys** — enforce relationships.
6. **Validate with queries** — can you answer all access patterns?

```sql
-- Example: normalized e-commerce core
CREATE TABLE users (
    id         UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    email      TEXT UNIQUE NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE products (
    id    UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    sku   TEXT UNIQUE NOT NULL,
    name  TEXT NOT NULL,
    price NUMERIC(12,2) NOT NULL CHECK (price >= 0)
);

CREATE TABLE orders (
    id         UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id    UUID NOT NULL REFERENCES users(id),
    status     TEXT NOT NULL DEFAULT 'pending',
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE order_items (
    order_id   UUID REFERENCES orders(id),
    product_id UUID REFERENCES products(id),
    quantity   INTEGER NOT NULL CHECK (quantity > 0),
    unit_price NUMERIC(12,2) NOT NULL,  -- snapshot at order time
    PRIMARY KEY (order_id, product_id)
);
```

Note `unit_price` on `order_items` — intentionally denormalized to preserve historical pricing even if the product price changes later.

## Denormalization

Denormalization intentionally introduces redundancy for **read performance**, simpler queries, or reduced join cost.

### Common Patterns

| Pattern | Purpose | Trade-off |
|---------|---------|-----------|
| Materialized counters | `users.post_count` | Must update on every insert/delete |
| Flattened read models | `order_summary` with customer name | Stale if source changes |
| JSON embedding | Store line items in order document | Harder to query individual items |
| Pre-aggregated tables | Daily revenue rollups | Lag behind real-time data |

```sql
-- Denormalized counter — maintain via trigger or application
ALTER TABLE users ADD COLUMN post_count INTEGER NOT NULL DEFAULT 0;
```

Reconcile periodically: `SELECT u.id FROM users u LEFT JOIN posts p ON p.user_id = u.id GROUP BY u.id HAVING u.post_count != COUNT(p.id)`.

## Normalization vs. Performance

```
Is the query slow?
├── No → Stay normalized
└── Yes → Is it a join problem?
    ├── Yes → Index? Query rewrite? Read replica?
    │         └── Still slow → Consider denormalization or materialized view
    └── No → Index, partitioning, or hardware
```

## Edge Cases

- **Polymorphic associations** (`commentable_type`, `commentable_id`) resist clean normalization. Alternatives: separate FK columns with CHECK constraints, or inheritance tables.
- **EAV (Entity-Attribute-Value)** models are flexible but query terribly — avoid unless requirements are truly dynamic.
- **Temporal data** — "what was the address on date X?" may require history tables (SCD Type 2) rather than simple 3NF.

## Summary

Normalization eliminates redundancy and anomalies through progressive normal forms: 1NF (atomic values), 2NF (full key dependency), 3NF (no transitive dependencies), and BCNF (every determinant is a superkey). Most production schemas target 3NF. Denormalize deliberately when measured performance demands it, with clear consistency maintenance. The goal is not maximum normalization — it is correct, maintainable data with acceptable query performance.
