---
title: "SQL Server Queries"
description: "T-SQL SELECT, JOINs, CTEs, window functions, and query optimization patterns."
difficulty: beginner
tags: ["sql-server", "queries"]
order: 2
---

# SQL Server Queries

T-SQL (Transact-SQL) extends standard SQL with procedural programming, error handling, and SQL Server-specific features. Mastering query patterns is essential for application development and reporting.

## SELECT Fundamentals

```sql
-- Basic select with filtering
SELECT ProductId, Name, Price, Stock
FROM dbo.Products
WHERE Category = N'electronics'
  AND Price BETWEEN 10 AND 100
  AND Stock > 0;

-- Sorting and limiting
SELECT TOP 10 Name, Price
FROM dbo.Products
ORDER BY Price DESC;

-- Pagination (SQL Server 2012+)
SELECT Name, Price
FROM dbo.Products
ORDER BY ProductId
OFFSET 20 ROWS FETCH NEXT 10 ROWS ONLY;

-- Distinct values
SELECT DISTINCT Category FROM dbo.Products;
```

## JOINs

```sql
CREATE TABLE dbo.Orders (
    OrderId     INT IDENTITY PRIMARY KEY,
    CustomerId  INT NOT NULL,
    ProductId   INT NOT NULL,
    Quantity    INT NOT NULL,
    OrderDate   DATETIME2 DEFAULT SYSUTCDATETIME()
);

-- Inner join
SELECT o.OrderId, p.Name, o.Quantity, o.OrderDate
FROM dbo.Orders o
INNER JOIN dbo.Products p ON o.ProductId = p.ProductId
WHERE o.OrderDate >= '2025-01-01';

-- Left join (include orders without matching products)
SELECT o.OrderId, p.Name
FROM dbo.Orders o
LEFT JOIN dbo.Products p ON o.ProductId = p.ProductId;

-- Multiple joins
SELECT c.Name AS Customer, p.Name AS Product, o.Quantity
FROM dbo.Orders o
INNER JOIN dbo.Customers c ON o.CustomerId = c.CustomerId
INNER JOIN dbo.Products p ON o.ProductId = p.ProductId;
```

## Aggregations and GROUP BY

```sql
-- Count, sum, average per category
SELECT
    Category,
    COUNT(*) AS ProductCount,
    AVG(Price) AS AvgPrice,
    MIN(Price) AS MinPrice,
    MAX(Price) AS MaxPrice,
    SUM(Stock) AS TotalStock
FROM dbo.Products
GROUP BY Category
HAVING COUNT(*) > 1
ORDER BY AvgPrice DESC;

-- Conditional aggregation
SELECT
    Category,
    COUNT(*) AS Total,
    SUM(CASE WHEN Stock = 0 THEN 1 ELSE 0 END) AS OutOfStock,
    SUM(CASE WHEN Price < 20 THEN 1 ELSE 0 END) AS BudgetItems
FROM dbo.Products
GROUP BY Category;
```

## Common Table Expressions (CTEs)

```sql
-- Simple CTE
WITH ElectronicsProducts AS (
    SELECT ProductId, Name, Price
    FROM dbo.Products
    WHERE Category = N'electronics'
)
SELECT * FROM ElectronicsProducts WHERE Price < 50;

-- Recursive CTE (org hierarchy)
WITH OrgHierarchy AS (
    SELECT EmployeeId, ManagerId, Name, 0 AS Level
    FROM dbo.Employees WHERE ManagerId IS NULL
    UNION ALL
    SELECT e.EmployeeId, e.ManagerId, e.Name, h.Level + 1
    FROM dbo.Employees e
    INNER JOIN OrgHierarchy h ON e.ManagerId = h.EmployeeId
)
SELECT * FROM OrgHierarchy ORDER BY Level, Name;
```

## Window Functions

```sql
-- Row number, rank, dense rank
SELECT
    Name, Category, Price,
    ROW_NUMBER() OVER (PARTITION BY Category ORDER BY Price) AS RowNum,
    RANK() OVER (ORDER BY Price DESC) AS PriceRank,
    DENSE_RANK() OVER (ORDER BY Price DESC) AS DenseRank
FROM dbo.Products;

-- Running total and moving average
SELECT
    OrderDate, Quantity,
    SUM(Quantity) OVER (ORDER BY OrderDate) AS RunningTotal,
    AVG(Quantity) OVER (
        ORDER BY OrderDate
        ROWS BETWEEN 6 PRECEDING AND CURRENT ROW
    ) AS MovingAvg7Day
FROM dbo.Orders;

-- LAG and LEAD
SELECT
    OrderDate, Quantity,
    LAG(Quantity, 1) OVER (ORDER BY OrderDate) AS PrevQuantity,
    LEAD(Quantity, 1) OVER (ORDER BY OrderDate) AS NextQuantity
FROM dbo.Orders;
```

## Subqueries

```sql
-- Scalar subquery
SELECT Name, Price,
    (SELECT AVG(Price) FROM dbo.Products) AS AvgPrice
FROM dbo.Products
WHERE Price > (SELECT AVG(Price) FROM dbo.Products);

-- EXISTS
SELECT c.CustomerId, c.Name
FROM dbo.Customers c
WHERE EXISTS (
    SELECT 1 FROM dbo.Orders o
    WHERE o.CustomerId = c.CustomerId
      AND o.OrderDate >= DATEADD(MONTH, -3, GETUTCDATE())
);

-- IN vs EXISTS (prefer EXISTS for large sets)
SELECT Name FROM dbo.Products
WHERE ProductId IN (SELECT ProductId FROM dbo.Orders WHERE Quantity > 5);
```

## Production Tips

1. **Always use parameterized queries** — prevents SQL injection, enables plan reuse.
2. **Avoid SELECT *** — specify only needed columns to reduce I/O and memory.
3. **Use SET NOCOUNT ON** in stored procedures — reduces network traffic.
4. **Prefer EXISTS over IN** for large subquery result sets.
5. **Use OFFSET/FETCH** for pagination instead of ROW_NUMBER() when possible.
6. **Check execution plans** — `SET STATISTICS IO ON; SET STATISTICS TIME ON;`
7. **Avoid functions on indexed columns** in WHERE clauses — prevents index seeks.
8. **Use appropriate data types** — `NVARCHAR(200)` not `NVARCHAR(MAX)` for indexed columns.

```sql
-- Check query plan
SET STATISTICS IO ON;
SET STATISTICS TIME ON;

SELECT ProductId, Name FROM dbo.Products WHERE Category = N'electronics';

SET STATISTICS IO OFF;
SET STATISTICS TIME OFF;
```

## Common Query Mistakes

| Mistake | Impact | Fix |
|---------|--------|-----|
| `SELECT *` in production | Excess I/O and memory | Project only needed columns |
| Implicit conversions | Index scans, wrong results | Match parameter types to column types |
| Functions in WHERE | Index cannot be used | Rewrite: `WHERE OrderDate >= @date` not `WHERE YEAR(OrderDate) = 2025` |
| Missing JOIN conditions | Cartesian product | Always specify ON clause |
| Unparameterized SQL | Plan cache pollution, injection | Use parameters |
