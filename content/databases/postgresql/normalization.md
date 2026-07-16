---
title: "PostgreSQL Normalization"
description: "Database normalization from 1NF through BCNF, with practical denormalization trade-offs."
difficulty: intermediate
tags: ["postgresql", "normalization"]
order: 5
---

# PostgreSQL Normalization

Normalization organizes data to reduce redundancy and prevent update anomalies. PostgreSQL supports normalized schemas natively while also offering JSONB and materialized views for controlled denormalization.

## Why Normalize?

| Problem | Example | Normalization Fix |
|---------|---------|-------------------|
| Update anomaly | Customer address stored in every order row | Separate `customers` table |
| Insert anomaly | Cannot add a product with no orders yet | Independent `products` table |
| Delete anomaly | Deleting last order loses customer info | Reference customer independently |
| Redundancy | Storing `product_name` on every order line | Store `product_id`; join for name |

## First Normal Form (1NF)

Rules:
- Atomic (indivisible) column values
- No repeating groups
- Each row is unique

```sql
-- Violates 1NF: multiple phone numbers in one column
CREATE TABLE bad_contacts (
    id SERIAL PRIMARY KEY,
    name TEXT,
    phones TEXT  -- '555-1234, 555-5678'
);

-- 1NF compliant: separate row per phone or array (arrays are atomic in PostgreSQL)
CREATE TABLE contacts (
    id SERIAL PRIMARY KEY,
    name TEXT NOT NULL
);

CREATE TABLE contact_phones (
    id SERIAL PRIMARY KEY,
    contact_id INT REFERENCES contacts(id),
    phone TEXT NOT NULL,
    phone_type TEXT CHECK (phone_type IN ('mobile', 'home', 'work'))
);
```

**PostgreSQL note:** Arrays (`TEXT[]`) are considered atomic values in PostgreSQL's type system. They satisfy 1NF technically but may violate higher normal forms if they store repeating relational data. Prefer junction tables for query flexibility.

## Second Normal Form (2NF)

Requirements: 1NF + no partial dependencies on a composite primary key.

```sql
-- Violates 2NF: product_name depends only on product_id, not the full key (order_id, product_id)
CREATE TABLE bad_order_items (
    order_id INT,
    product_id INT,
    product_name TEXT,       -- partial dependency on product_id
    quantity INT,
    PRIMARY KEY (order_id, product_id)
);

-- 2NF compliant
CREATE TABLE products (
    id SERIAL PRIMARY KEY,
    name TEXT NOT NULL,
    unit_price NUMERIC(10,2)
);

CREATE TABLE order_items (
    order_id INT REFERENCES orders(id),
    product_id INT REFERENCES products(id),
    quantity INT NOT NULL,
    unit_price NUMERIC(10,2) NOT NULL,  -- snapshot price at order time
    PRIMARY KEY (order_id, product_id)
);
```

**Production tip:** Store `unit_price` on `order_items` even though `products.unit_price` exists — prices change over time; orders need historical accuracy.

## Third Normal Form (3NF)

Requirements: 2NF + no transitive dependencies (non-key columns depending on other non-key columns).

```sql
-- Violates 3NF: city and state depend on zip_code, not directly on customer_id
CREATE TABLE bad_customers (
    id SERIAL PRIMARY KEY,
    name TEXT,
    zip_code TEXT,
    city TEXT,      -- transitive: zip_code → city
    state TEXT      -- transitive: zip_code → state
);

-- 3NF compliant
CREATE TABLE zip_codes (
    zip_code TEXT PRIMARY KEY,
    city TEXT NOT NULL,
    state TEXT NOT NULL
);

CREATE TABLE customers (
    id SERIAL PRIMARY KEY,
    name TEXT NOT NULL,
    zip_code TEXT REFERENCES zip_codes(zip_code)
);
```

## Boyce-Codd Normal Form (BCNF)

Stricter than 3NF: every determinant must be a candidate key.

```sql
-- Violates BCNF: teacher determines subject, but (student, subject) is the key
-- If each teacher teaches one subject, and (student, teacher) is a key:
CREATE TABLE enrollments (
    student TEXT,
    teacher TEXT,
    subject TEXT,
    PRIMARY KEY (student, teacher)
    -- teacher → subject violates BCNF
);

-- BCNF fix: separate teacher-subject mapping
CREATE TABLE teacher_subjects (
    teacher TEXT PRIMARY KEY,
    subject TEXT NOT NULL
);

CREATE TABLE student_enrollments (
    student TEXT,
    teacher TEXT REFERENCES teacher_subjects(teacher),
    PRIMARY KEY (student, teacher)
);
```

In practice, most 3NF schemas are also BCNF. BCNF violations appear in academic examples and specialized scheduling/enrollment systems.

## Normalization in Practice: E-Commerce Schema

```sql
CREATE TABLE customers (
    id BIGSERIAL PRIMARY KEY,
    email CITEXT UNIQUE NOT NULL,
    name TEXT NOT NULL,
    created_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE TABLE addresses (
    id BIGSERIAL PRIMARY KEY,
    customer_id BIGINT REFERENCES customers(id),
    line1 TEXT NOT NULL,
    city TEXT NOT NULL,
    country CHAR(2) NOT NULL,
    is_default BOOLEAN DEFAULT FALSE
);

CREATE TABLE products (
    id BIGSERIAL PRIMARY KEY,
    sku TEXT UNIQUE NOT NULL,
    name TEXT NOT NULL,
    price NUMERIC(10,2) NOT NULL
);

CREATE TABLE orders (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    customer_id BIGINT REFERENCES customers(id),
    shipping_address_id BIGINT REFERENCES addresses(id),
    status TEXT NOT NULL,
    created_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE TABLE order_items (
    order_id UUID REFERENCES orders(id),
    product_id BIGINT REFERENCES products(id),
    quantity INT NOT NULL CHECK (quantity > 0),
    unit_price NUMERIC(10,2) NOT NULL,
    PRIMARY KEY (order_id, product_id)
);
```

## When to Denormalize

Normalization optimizes writes and integrity. Reads sometimes benefit from controlled denormalization:

| Technique | Use Case | Trade-off |
|-----------|----------|-----------|
| Computed/cached columns | `orders.total_amount` | Must keep in sync via triggers or app logic |
| Materialized views | Dashboard aggregates | Stale until refreshed |
| JSONB columns | Flexible metadata | Harder to constrain and index selectively |
| Read replicas | Offload reporting | Replication lag |

```sql
-- Denormalized cache column maintained by trigger
ALTER TABLE orders ADD COLUMN item_count INT DEFAULT 0;

CREATE OR REPLACE FUNCTION update_order_item_count()
RETURNS TRIGGER AS $$
BEGIN
    UPDATE orders
    SET item_count = (
        SELECT COALESCE(SUM(quantity), 0)
        FROM order_items WHERE order_id = COALESCE(NEW.order_id, OLD.order_id)
    )
    WHERE id = COALESCE(NEW.order_id, OLD.order_id);
    RETURN NULL;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER trg_order_item_count
AFTER INSERT OR UPDATE OR DELETE ON order_items
FOR EACH ROW EXECUTE FUNCTION update_order_item_count();
```

## Materialized Views for Read Optimization

```sql
CREATE MATERIALIZED VIEW monthly_revenue AS
SELECT
    date_trunc('month', o.created_at) AS month,
    COUNT(DISTINCT o.id) AS order_count,
    SUM(oi.quantity * oi.unit_price) AS revenue
FROM orders o
JOIN order_items oi ON oi.order_id = o.id
WHERE o.status = 'completed'
GROUP BY 1;

CREATE UNIQUE INDEX ON monthly_revenue (month);

-- Refresh on schedule (not real-time)
REFRESH MATERIALIZED VIEW CONCURRENTLY monthly_revenue;
```

## Entity-Relationship Patterns

### One-to-Many
Customer → Orders. Foreign key on the "many" side.

### Many-to-Many
Students ↔ Courses. Junction table `enrollments(student_id, course_id)`.

### One-to-One
User ↔ Profile. Share primary key or unique FK:

```sql
CREATE TABLE profiles (
    user_id BIGINT PRIMARY KEY REFERENCES users(id),
    bio TEXT,
    avatar_url TEXT
);
```

## Anti-Patterns

1. **EAV (Entity-Attribute-Value)** — flexible but destroys query performance and integrity:

```sql
-- Avoid unless absolutely necessary
CREATE TABLE entity_values (
    entity_id INT,
    attribute TEXT,
    value TEXT
);
```

2. **Polymorphic associations** — `commentable_type` + `commentable_id` cannot have real foreign keys.
3. **Over-normalization** — splitting `name` into `first_name`, `middle_name`, `last_name` when you always display full name adds join complexity with little benefit.

## Choosing the Right Level

| Scenario | Recommendation |
|----------|----------------|
| OLTP application | 3NF; enforce with foreign keys |
| Reporting / analytics | Star schema (denormalized dimensions) or materialized views |
| Rapid prototyping | Start 3NF; denormalize based on measured bottlenecks |
| Event sourcing | Normalized event store; projections for reads |

## Edge Cases

- **Surrogate vs. natural keys:** Use `BIGSERIAL`/`UUID` surrogates; keep natural keys (email, SKU) as unique constraints.
- **Multi-tenant data:** Add `tenant_id` to every table; include in unique constraints and indexes.
- **Soft deletes:** `deleted_at TIMESTAMPTZ` column; use partial unique indexes for active records only.

```sql
CREATE UNIQUE INDEX idx_customers_email_active
ON customers (email) WHERE deleted_at IS NULL;
```

Normalization is a design tool, not a religion. Start normalized, measure read patterns, and denormalize surgically where joins become measurable bottlenecks.
