---
title: "Cosmos DB Queries"
description: "SQL API query syntax, parameterized queries, pagination, and query optimization in Azure Cosmos DB."
difficulty: beginner
tags: ["cosmosdb", "queries"]
order: 4
---

# Cosmos DB Queries

The Cosmos DB SQL API uses a SQL-like query language to retrieve and filter JSON documents. Understanding query patterns and optimization is critical for controlling RU costs.

## Basic Query Syntax

```sql
-- Select all fields
SELECT * FROM Products p

-- Project specific fields
SELECT p.id, p.name, p.price FROM Products p

-- Filter with WHERE
SELECT p.name, p.price
FROM Products p
WHERE p.category = "electronics"
  AND p.price < 50

-- Order results
SELECT p.name, p.price
FROM Products p
WHERE p.category = "electronics"
ORDER BY p.price DESC

-- Limit results
SELECT TOP 10 p.name, p.price
FROM Products p
WHERE p.category = "electronics"
ORDER BY p.price DESC
```

## Filtering and Operators

```sql
-- Comparison
WHERE p.price >= 10 AND p.price <= 100
WHERE p.category IN ("electronics", "books", "toys")
WHERE p.name LIKE "Wire%"           -- Prefix match (efficient with index)

-- Array operations
WHERE ARRAY_CONTAINS(p.tags, "sale")
WHERE ARRAY_LENGTH(p.tags) > 2

-- Nested property access
WHERE p.inventory.warehouse = "US-EAST"
  AND p.inventory.inStock > 0

-- Date filtering
WHERE p.createdAt >= "2025-01-01T00:00:00Z"
  AND p.createdAt < "2025-07-01T00:00:00Z"

-- Existence check
WHERE IS_DEFINED(p.discountPrice)
WHERE NOT IS_DEFINED(p.deletedAt)
```

## Aggregation

```sql
-- Count
SELECT VALUE COUNT(1) FROM Products p WHERE p.category = "electronics"

-- Group by with aggregates
SELECT p.category, COUNT(1) AS productCount, AVG(p.price) AS avgPrice
FROM Products p
GROUP BY p.category

-- Min/Max/Sum
SELECT MIN(p.price) AS minPrice, MAX(p.price) AS maxPrice
FROM Products p
WHERE p.category = "electronics"
```

## Joins

```sql
-- Implicit join (nested documents)
SELECT p.name, t AS tag
FROM Products p
JOIN t IN p.tags
WHERE t = "sale"

-- Join with subdocuments
SELECT o.id, i.sku, i.quantity
FROM Orders o
JOIN i IN o.items
WHERE i.quantity > 1
```

## Parameterized Queries

Always use parameters to prevent injection and enable query plan caching.

```csharp
var query = new QueryDefinition(
    "SELECT p.id, p.name, p.price FROM Products p " +
    "WHERE p.category = @category AND p.price < @maxPrice " +
    "ORDER BY p.price")
    .WithParameter("@category", "electronics")
    .WithParameter("@maxPrice", 50);

var iterator = container.GetItemQueryIterator<Product>(query);
var results = new List<Product>();

while (iterator.HasMoreResults)
{
    var response = await iterator.ReadNextAsync();
    results.AddRange(response);
    Console.WriteLine($"RU charge: {response.RequestCharge}");
}
```

## Pagination

```sql
-- OFFSET/LIMIT (expensive for large offsets)
SELECT p.name, p.price FROM Products p
ORDER BY p.id
OFFSET 100 LIMIT 20

-- Continuation token (preferred)
-- SDK handles this automatically via FeedIterator
```

## Point Reads vs Queries

```csharp
// Point read: ~1 RU (fastest, cheapest)
var item = await container.ReadItemAsync<Product>(
    "prod-42", new PartitionKey("electronics"));

// Query by id + partition key: ~2-3 RU (still efficient)
var query = new QueryDefinition(
    "SELECT * FROM p WHERE p.id = @id AND p.category = @cat")
    .WithParameter("@id", "prod-42")
    .WithParameter("@cat", "electronics");

// Query without partition key: cross-partition scan (expensive)
var expensiveQuery = new QueryDefinition(
    "SELECT * FROM p WHERE p.id = @id")
    .WithParameter("@id", "prod-42");
```

## Query Optimization

```sql
-- GOOD: single-partition query with indexed fields
SELECT p.name FROM Products p
WHERE p.category = "electronics" AND p.price < 50

-- BAD: cross-partition scan
SELECT p.name FROM Products p WHERE p.price < 50

-- BAD: function on indexed field prevents index use
SELECT p.name FROM Products p WHERE UPPER(p.name) = "WIDGET"

-- GOOD: use STARTSWITH or exact match instead
SELECT p.name FROM Products p WHERE STARTSWITH(p.name, "Wid")
```

## Query Optimization

1. **Always include partition key in queries** — reduces RU cost by 10-100x.
2. **Use `ReadItemAsync` over queries** when you have both id and partition key.
3. **Parameterize all queries** — enables plan caching and prevents injection.
4. **Project only needed fields** — `SELECT c.name` costs less than `SELECT *`.
5. **Use continuation tokens** instead of OFFSET/LIMIT for pagination.
6. **Check `RequestCharge`** on every response — identify expensive queries.
7. **Enable query metrics** in Azure Portal — find high-RU queries.
8. **Avoid UDFs in WHERE clauses** — they prevent index usage and increase RU cost.

## Common Query Mistakes

| Mistake | Impact | Fix |
|---------|--------|-----|
| `SELECT *` everywhere | Higher RU per document | Project only needed fields |
| Cross-partition queries by default | 10-100x RU cost | Include partition key in WHERE |
| OFFSET for deep pagination | Scans all skipped docs | Use continuation tokens |
| No query parameters | Plan not cached, injection risk | Always parameterize |
| Filtering on unindexed fields | Full scan within partition | Add composite index |
