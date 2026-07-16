---
title: "PostgreSQL JSON and JSONB"
description: "JSON and JSONB data types, operators, indexing, and production patterns for semi-structured data."
difficulty: intermediate
tags: ["postgresql", "json"]
order: 8
---

# PostgreSQL JSON and JSONB

PostgreSQL provides two JSON types: `JSON` (text storage) and `JSONB` (binary, decomposed). For virtually all application use cases, prefer **JSONB**.

## JSON vs JSONB

| Feature | JSON | JSONB |
|---------|------|-------|
| Storage | Text, preserves whitespace and key order | Binary, normalized (no duplicate keys) |
| Insert speed | Faster (no conversion) | Slightly slower (parse + convert) |
| Query speed | Slower (re-parsed each access) | Faster (pre-parsed) |
| Indexing | Not indexable | GIN indexable |
| Key order | Preserved | Not preserved |
| Duplicate keys | Preserved | Last value wins |

```sql
CREATE TABLE documents (
    id BIGSERIAL PRIMARY KEY,
    title TEXT NOT NULL,
    metadata JSONB NOT NULL DEFAULT '{}',
    content JSON,          -- rare: when exact text preservation matters
    created_at TIMESTAMPTZ DEFAULT NOW()
);
```

## Creating and Inserting JSON

```sql
-- From string literal
INSERT INTO documents (title, metadata)
VALUES ('Report Q1', '{"author": "Alice", "tags": ["finance", "q1"], "version": 1}');

-- From SQL functions
INSERT INTO documents (title, metadata)
VALUES (
    'Report Q2',
    jsonb_build_object(
        'author', 'Bob',
        'tags', jsonb_build_array('finance', 'q2'),
        'version', 2,
        'approved', true
    )
);

-- Cast from text
INSERT INTO documents (title, metadata)
VALUES ('Report Q3', '{"status": "draft"}'::jsonb);
```

## Querying JSONB

### Access Operators

```sql
-- -> returns JSONB; ->> returns TEXT
SELECT metadata->'author' AS author_json,
       metadata->>'author' AS author_text
FROM documents;

-- Nested access
SELECT metadata#>'{tags,0}' AS first_tag,
       metadata#>>'{author}' AS author;

-- Array element
SELECT metadata->'tags'->>1 AS second_tag FROM documents;
```

### Containment and Existence

```sql
-- @> containment: left contains right
SELECT * FROM documents
WHERE metadata @> '{"author": "Alice"}';

-- <@ contained by
SELECT * FROM documents
WHERE '{"author": "Alice"}' <@ metadata;

-- ? key exists
SELECT * FROM documents WHERE metadata ? 'approved';

-- ?| any key exists; ?& all keys exist
SELECT * FROM documents WHERE metadata ?| array['approved', 'reviewed'];
SELECT * FROM documents WHERE metadata ?& array['author', 'version'];
```

### Path Queries (SQL/JSON)

```sql
-- jsonb_path_exists (PostgreSQL 12+)
SELECT * FROM documents
WHERE jsonb_path_exists(metadata, '$.tags[*] ? (@ == "finance")');

-- jsonb_path_query returns matching values
SELECT id, jsonb_path_query(metadata, '$.tags[*]') AS tag
FROM documents;

-- Filter with variables
SELECT * FROM documents
WHERE jsonb_path_exists(
    metadata,
    '$.version ? (@ >= $min_ver)',
    '{"min_ver": 2}'
);
```

## Modifying JSONB

```sql
-- Set nested key (creates if missing)
UPDATE documents
SET metadata = jsonb_set(metadata, '{status}', '"published"')
WHERE id = 1;

-- Append to array
UPDATE documents
SET metadata = jsonb_set(
    metadata,
    '{tags}',
    (metadata->'tags') || '"quarterly"'::jsonb
)
WHERE id = 1;

-- Remove key
UPDATE documents
SET metadata = metadata - 'draft_notes'
WHERE id = 1;

-- Remove multiple keys
UPDATE documents
SET metadata = metadata - ARRAY['temp', 'debug'];

-- Delete array element by index
UPDATE documents
SET metadata = jsonb_set(metadata, '{tags}', (metadata->'tags') - 0)
WHERE id = 1;

-- Concatenate objects
UPDATE documents
SET metadata = metadata || '{"reviewed": true, "reviewer": "Carol"}'::jsonb
WHERE id = 1;
```

### jsonb_insert, jsonb_path_update (PG 14+)

```sql
UPDATE documents
SET metadata = jsonb_insert(metadata, '{comments,0}', '"First comment"')
WHERE id = 1;
```

## Indexing JSONB

### GIN with jsonb_ops (default)

```sql
CREATE INDEX idx_docs_metadata ON documents USING GIN (metadata);

-- Supports: @>, ?, ?|, ?&, @? (path exists)
SELECT * FROM documents WHERE metadata @> '{"status": "published"}';
SELECT * FROM documents WHERE metadata ? 'author';
```

### GIN with jsonb_path_ops (smaller, faster for containment)

```sql
CREATE INDEX idx_docs_metadata_path ON documents USING GIN (metadata jsonb_path_ops);

-- Supports: @>, @? (path exists)
-- Does NOT support: ?, ?|, ?&
SELECT * FROM documents WHERE metadata @> '{"author": "Alice"}';
```

### Expression Index on Specific Key

```sql
CREATE INDEX idx_docs_author ON documents ((metadata->>'author'));
CREATE INDEX idx_docs_status ON documents ((metadata->>'status'))
WHERE metadata ? 'status';

SELECT * FROM documents WHERE metadata->>'author' = 'Alice';
```

**Production tip:** Index only keys you query. A generic GIN index on a large JSONB column with diverse keys is often less efficient than targeted expression indexes.

## Aggregating JSON

```sql
-- Build JSON from query results
SELECT jsonb_agg(jsonb_build_object('id', id, 'title', title))
FROM documents
WHERE metadata @> '{"tags": ["finance"]}';

-- jsonb_object_agg for key-value pairs
SELECT jsonb_object_agg(id, title) FROM documents;

-- Row to JSON
SELECT to_jsonb(d) FROM documents d WHERE id = 1;
```

## Validation and Constraints

```sql
-- Ensure metadata is a JSON object
ALTER TABLE documents
ADD CONSTRAINT metadata_is_object
CHECK (jsonb_typeof(metadata) = 'object');

-- Validate required keys
ALTER TABLE documents
ADD CONSTRAINT metadata_has_author
CHECK (metadata ? 'author');

-- Validate value with function
CREATE OR REPLACE FUNCTION validate_document_metadata(data JSONB)
RETURNS BOOLEAN AS $$
BEGIN
    RETURN (data->>'version')::INT >= 1
       AND jsonb_typeof(data->'tags') = 'array';
END;
$$ LANGUAGE plpgsql IMMUTABLE;

ALTER TABLE documents
ADD CONSTRAINT metadata_valid CHECK (validate_document_metadata(metadata));
```

## Production Patterns

### Hybrid Schema: Relational + JSONB

```sql
CREATE TABLE products (
    id BIGSERIAL PRIMARY KEY,
    sku TEXT UNIQUE NOT NULL,
    name TEXT NOT NULL,
    price NUMERIC(10,2) NOT NULL,
    attributes JSONB DEFAULT '{}'  -- color, size, specs vary by category
);

-- Query structured + semi-structured
SELECT name, price, attributes->>'color' AS color
FROM products
WHERE attributes @> '{"category": "electronics"}'
  AND price < 500;
```

Store queryable, stable fields as columns. Use JSONB for flexible, category-specific attributes.

### Event Payloads

```sql
CREATE TABLE events (
    id BIGSERIAL PRIMARY KEY,
    event_type TEXT NOT NULL,
    payload JSONB NOT NULL,
    created_at TIMESTAMPTZ DEFAULT NOW()
) PARTITION BY RANGE (created_at);

CREATE INDEX idx_events_type ON events (event_type);
CREATE INDEX idx_events_payload ON events USING GIN (payload jsonb_path_ops);
```

### Configuration Storage

```sql
CREATE TABLE app_settings (
    key TEXT PRIMARY KEY,
    value JSONB NOT NULL,
    updated_at TIMESTAMPTZ DEFAULT NOW()
);

INSERT INTO app_settings (key, value) VALUES
    ('feature_flags', '{"dark_mode": true, "beta_api": false}'),
    ('rate_limits', '{"default": 100, "premium": 1000}')
ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value, updated_at = NOW();
```

## Performance Tips

1. **Don't store large blobs in JSONB** — keep documents under 2 KB when possible; use object storage for large content with a reference in JSONB.
2. **Avoid `SELECT *` with large JSONB columns** — fetch JSONB only when needed.
3. **Use `jsonb_strip_nulls`** on insert to save space if nulls are meaningless.
4. **TOAST:** Large JSONB values are compressed and stored out-of-line automatically. Very wide rows still impact performance.

```sql
INSERT INTO documents (title, metadata)
VALUES ('Lean', jsonb_strip_nulls('{"a": 1, "b": null}'::jsonb));
-- Stores: {"a": 1}
```

## Edge Cases

- **Key order:** `{"a":1,"b":2}` and `{"b":2,"a":1}` are equal as JSONB but produce different hash/index entries internally — containment still works.
- **Numeric precision:** JSON numbers map to `numeric` in PostgreSQL, not `float` — no precision loss for financial data.
- **Unicode:** JSONB handles full Unicode. Use `->>` for text extraction; it returns proper UTF-8.
- **NULL vs missing key:** `metadata->>'missing'` returns SQL NULL. `metadata ? 'missing'` returns false. Different semantics for `IS NULL` checks.
- **Updating deeply nested keys:** `jsonb_set` replaces the entire value at a path; partial deep merges require custom functions or `jsonb_path_update`.

```sql
-- Distinguish JSON null from missing key
SELECT metadata->'optional' AS json_null,    -- returns 'null'::jsonb
       metadata->>'optional' AS sql_null;   -- returns SQL NULL

SELECT metadata ? 'optional' AS key_exists;  -- true if key exists, even if null
```

JSONB bridges relational rigor and schema flexibility. Use columns for your contract; use JSONB for variability — and index what you query.
