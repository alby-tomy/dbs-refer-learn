export interface QuizQuestion {
  id: string;
  question: string;
  options: string[];
  correctIndex: number;
  explanation: string;
}

export interface Quiz {
  id: string;
  title: string;
  description: string;
  difficulty: "beginner" | "intermediate" | "advanced";
  category: string;
  questions: QuizQuestion[];
}

export const quizzes: Quiz[] = [
  {
    id: "sql-fundamentals",
    title: "SQL Fundamentals",
    description: "Test your knowledge of SQL basics — SELECT, JOINs, WHERE, and aggregation.",
    difficulty: "beginner",
    category: "SQL",
    questions: [
      {
        id: "sf1",
        question: "Which SQL clause is used to filter rows before grouping?",
        options: ["HAVING", "WHERE", "ORDER BY", "GROUP BY"],
        correctIndex: 1,
        explanation: "WHERE filters rows before aggregation. HAVING filters after GROUP BY.",
      },
      {
        id: "sf2",
        question: "What type of JOIN returns all rows from both tables, with NULLs where there's no match?",
        options: ["INNER JOIN", "LEFT JOIN", "FULL OUTER JOIN", "CROSS JOIN"],
        correctIndex: 2,
        explanation: "FULL OUTER JOIN returns all rows from both tables, filling unmatched sides with NULL.",
      },
      {
        id: "sf3",
        question: "Which function counts non-NULL values in a column?",
        options: ["COUNT(*)", "COUNT(column)", "SUM(column)", "AVG(column)"],
        correctIndex: 1,
        explanation: "COUNT(column) counts non-NULL values. COUNT(*) counts all rows including NULLs.",
      },
      {
        id: "sf4",
        question: "What does SELECT DISTINCT do?",
        options: ["Sorts results", "Removes duplicate rows", "Limits row count", "Groups rows"],
        correctIndex: 1,
        explanation: "DISTINCT removes duplicate rows from the result set.",
      },
      {
        id: "sf5",
        question: "Which clause sorts the result set?",
        options: ["GROUP BY", "HAVING", "ORDER BY", "WHERE"],
        correctIndex: 2,
        explanation: "ORDER BY sorts results ascending (ASC) or descending (DESC).",
      },
    ],
  },
  {
    id: "acid-transactions",
    title: "ACID & Transactions",
    description: "Deep dive into ACID properties, isolation levels, and transaction behavior.",
    difficulty: "intermediate",
    category: "Concepts",
    questions: [
      {
        id: "at1",
        question: "Which ACID property ensures that either all operations in a transaction succeed or none do?",
        options: ["Consistency", "Atomicity", "Isolation", "Durability"],
        correctIndex: 1,
        explanation: "Atomicity guarantees all-or-nothing execution — no partial commits.",
      },
      {
        id: "at2",
        question: "Which isolation level prevents dirty reads but allows non-repeatable reads?",
        options: ["Read Uncommitted", "Read Committed", "Repeatable Read", "Serializable"],
        correctIndex: 1,
        explanation: "Read Committed prevents dirty reads but allows non-repeatable reads and phantom reads.",
      },
      {
        id: "at3",
        question: "What problem occurs when Transaction A reads data that Transaction B has modified but not committed?",
        options: ["Non-repeatable read", "Dirty read", "Phantom read", "Lost update"],
        correctIndex: 1,
        explanation: "A dirty read occurs when a transaction reads uncommitted data from another transaction.",
      },
      {
        id: "at4",
        question: "Which ACID property ensures committed data survives system crashes?",
        options: ["Atomicity", "Consistency", "Isolation", "Durability"],
        correctIndex: 3,
        explanation: "Durability ensures committed transactions persist even after power failure, using WAL/redo logs.",
      },
      {
        id: "at5",
        question: "What is a deadlock?",
        options: [
          "A transaction that runs too long",
          "Two transactions waiting for each other's locks",
          "A corrupted index",
          "A failed connection pool",
        ],
        correctIndex: 1,
        explanation: "Deadlock occurs when two or more transactions circularly wait for each other's resources.",
      },
    ],
  },
  {
    id: "indexing",
    title: "Indexing Mastery",
    description: "B-trees, composite indexes, covering indexes, and when indexes hurt performance.",
    difficulty: "intermediate",
    category: "Concepts",
    questions: [
      {
        id: "ix1",
        question: "What is the most common index type in PostgreSQL and MySQL?",
        options: ["Hash Index", "B-Tree Index", "Bitmap Index", "GIN Index"],
        correctIndex: 1,
        explanation: "B-Tree is the default index type, efficient for equality and range queries.",
      },
      {
        id: "ix2",
        question: "A composite index on (a, b, c) can efficiently serve queries filtering on:",
        options: ["Only c", "a and c (skipping b)", "a, or a+b, or a+b+c", "Any combination"],
        correctIndex: 2,
        explanation: "Composite indexes follow left-prefix rule: (a), (a,b), or (a,b,c) — but not (b) or (c) alone.",
      },
      {
        id: "ix3",
        question: "What is a covering index?",
        options: [
          "An index that covers the entire table",
          "An index containing all columns needed by a query",
          "A partial index on active rows",
          "An index on every column",
        ],
        correctIndex: 1,
        explanation: "A covering index includes all columns referenced in a query, enabling index-only scans.",
      },
      {
        id: "ix4",
        question: "When can indexes HURT performance?",
        options: [
          "On read-heavy tables",
          "On write-heavy tables with many indexes",
          "On columns used in WHERE clauses",
          "On foreign key columns",
        ],
        correctIndex: 1,
        explanation: "Each index must be updated on INSERT/UPDATE/DELETE. Too many indexes slow writes significantly.",
      },
      {
        id: "ix5",
        question: "What does EXPLAIN ANALYZE show?",
        options: [
          "Table schema",
          "Actual query execution plan with timing",
          "Index definitions",
          "Connection pool stats",
        ],
        correctIndex: 1,
        explanation: "EXPLAIN ANALYZE executes the query and shows the real execution plan with actual row counts and timing.",
      },
    ],
  },
  {
    id: "nosql-mongodb",
    title: "MongoDB & NoSQL",
    description: "Document modeling, aggregation, indexing, and when to choose MongoDB.",
    difficulty: "intermediate",
    category: "NoSQL",
    questions: [
      {
        id: "nm1",
        question: "What is the primary key field in MongoDB documents?",
        options: ["id", "_id", "pk", "key"],
        correctIndex: 1,
        explanation: "Every MongoDB document has an _id field that serves as the primary key.",
      },
      {
        id: "nm2",
        question: "Which MongoDB operation is preferred over $where for filtering?",
        options: ["$function", "find() with query operators", "mapReduce", "eval()"],
        correctIndex: 1,
        explanation: "Query operators ($gt, $in, etc.) use indexes efficiently. $where evaluates JavaScript and is slow.",
      },
      {
        id: "nm3",
        question: "What is embedding vs referencing in MongoDB schema design?",
        options: [
          "Embedding stores related data in the same document; referencing uses IDs",
          "Embedding uses foreign keys; referencing uses JOINs",
          "They are the same thing",
          "Embedding is for SQL only",
        ],
        correctIndex: 0,
        explanation: "Embedding denormalizes related data into one document. Referencing stores IDs and requires a second query.",
      },
      {
        id: "nm4",
        question: "When did MongoDB add multi-document ACID transactions?",
        options: ["Version 1.0", "Version 2.0", "Version 4.0", "Version 6.0"],
        correctIndex: 2,
        explanation: "MongoDB 4.0 (2018) introduced multi-document ACID transactions for replica sets.",
      },
      {
        id: "nm5",
        question: "What is the aggregation pipeline equivalent of SQL GROUP BY?",
        options: ["$match", "$group", "$sort", "$project"],
        correctIndex: 1,
        explanation: "$group aggregates documents by a key, similar to SQL GROUP BY with aggregate functions.",
      },
    ],
  },
  {
    id: "redis-caching",
    title: "Redis & Caching",
    description: "Redis data structures, caching patterns, and production use cases.",
    difficulty: "beginner",
    category: "Cache",
    questions: [
      {
        id: "rc1",
        question: "Which Redis data structure is best for a real-time leaderboard?",
        options: ["List", "Set", "Sorted Set (ZSET)", "Hash"],
        correctIndex: 2,
        explanation: "Sorted Sets (ZSET) maintain unique members with scores, perfect for ranked leaderboards.",
      },
      {
        id: "rc2",
        question: "In cache-aside pattern, when is the cache updated?",
        options: [
          "Before writing to DB",
          "After writing to DB, application updates cache",
          "Database triggers update cache",
          "Cache is never updated on writes",
        ],
        correctIndex: 1,
        explanation: "Cache-aside: app writes to DB first, then updates/invalidates cache. On read miss, app loads from DB into cache.",
      },
      {
        id: "rc3",
        question: "What happens when Redis reaches maxmemory with volatile-lru policy?",
        options: [
          "Redis crashes",
          "Evicts least recently used keys with TTL set",
          "Rejects all new writes",
          "Compresses all values",
        ],
        correctIndex: 1,
        explanation: "volatile-lru evicts the least recently used keys that have an expiration set.",
      },
      {
        id: "rc4",
        question: "Which command atomically increments a counter?",
        options: ["ADD", "INCR", "PLUS", "COUNT"],
        correctIndex: 1,
        explanation: "INCR atomically increments a key's integer value. INCRBY allows incrementing by a specific amount.",
      },
      {
        id: "rc5",
        question: "What is cache stampede (thundering herd)?",
        options: [
          "Too many keys in cache",
          "Many requests hit DB simultaneously when cache expires",
          "Redis running out of memory",
          "Network congestion to Redis",
        ],
        correctIndex: 1,
        explanation: "Cache stampede occurs when a popular cache key expires and many concurrent requests all miss cache and hit the DB.",
      },
    ],
  },
  {
    id: "production-readiness",
    title: "Production Readiness",
    description: "Edge cases, scaling, backups, and real-world production database concerns.",
    difficulty: "advanced",
    category: "Production",
    questions: [
      {
        id: "pr1",
        question: "What is connection pool exhaustion?",
        options: [
          "Running out of disk space",
          "All pooled DB connections are in use, new requests wait or fail",
          "Too many indexes",
          "Network bandwidth limit",
        ],
        correctIndex: 1,
        explanation: "When all connections in the pool are busy, new requests queue or timeout. Common cause: missing connection release.",
      },
      {
        id: "pr2",
        question: "What does RPO (Recovery Point Objective) measure?",
        options: [
          "Time to restore service",
          "Maximum acceptable data loss measured in time",
          "Number of backup copies",
          "Network latency to replica",
        ],
        correctIndex: 1,
        explanation: "RPO defines the maximum acceptable data loss window. RTO defines maximum downtime.",
      },
      {
        id: "pr3",
        question: "What is split-brain in database clustering?",
        options: [
          "A corrupted partition",
          "Two nodes both believing they are the primary",
          "A slow query",
          "Index fragmentation",
        ],
        correctIndex: 1,
        explanation: "Split-brain occurs when network partition causes multiple nodes to act as primary, risking data divergence.",
      },
      {
        id: "pr4",
        question: "Why should you avoid SELECT * in production?",
        options: [
          "It's invalid SQL",
          "Returns unnecessary columns, prevents covering index use, increases network I/O",
          "It locks the table",
          "It disables indexes",
        ],
        correctIndex: 1,
        explanation: "SELECT * fetches all columns, wasting I/O and memory. Explicit columns enable index-only scans.",
      },
      {
        id: "pr5",
        question: "What is the best practice for database migrations in production?",
        options: [
          "Drop and recreate tables",
          "Backward-compatible, incremental migrations with rollback plan",
          "Run all migrations at once during peak hours",
          "Never migrate production databases",
        ],
        correctIndex: 1,
        explanation: "Production migrations should be backward-compatible, tested, incremental, and have a rollback strategy.",
      },
    ],
  },
  {
    id: "database-selection",
    title: "Choosing the Right Database",
    description: "When to use SQL vs NoSQL, cloud vs self-hosted, and architectural decision making.",
    difficulty: "intermediate",
    category: "Architecture",
    questions: [
      {
        id: "ds1",
        question: "You need complex JOINs across 10 tables with ACID. Best choice?",
        options: ["MongoDB", "Redis", "PostgreSQL", "Elasticsearch"],
        correctIndex: 2,
        explanation: "PostgreSQL excels at complex relational queries with full ACID compliance.",
      },
      {
        id: "ds2",
        question: "IoT sensor data with 1M writes/sec across datacenters. Best choice?",
        options: ["MySQL", "Cassandra", "Redis", "SQL Server"],
        correctIndex: 1,
        explanation: "Cassandra is designed for massive write throughput with linear scaling across datacenters.",
      },
      {
        id: "ds3",
        question: "Full-text search with relevance scoring on product catalog. Best choice?",
        options: ["PostgreSQL only", "MongoDB", "Elasticsearch", "Redis"],
        correctIndex: 2,
        explanation: "Elasticsearch is purpose-built for full-text search with scoring, faceting, and autocomplete.",
      },
      {
        id: "ds4",
        question: "Session storage with sub-millisecond reads and TTL. Best choice?",
        options: ["PostgreSQL", "MongoDB", "Redis", "Cassandra"],
        correctIndex: 2,
        explanation: "Redis provides in-memory speed with built-in TTL expiration, ideal for session management.",
      },
      {
        id: "ds5",
        question: "Serverless AWS app with unpredictable traffic spikes. Best choice?",
        options: ["Self-hosted PostgreSQL", "DynamoDB", "Cassandra", "SQL Server"],
        correctIndex: 1,
        explanation: "DynamoDB is serverless with on-demand pricing, scaling automatically with traffic.",
      },
    ],
  },
];

export function getQuizById(id: string): Quiz | undefined {
  return quizzes.find((q) => q.id === id);
}
