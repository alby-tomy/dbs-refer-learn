export type PlaygroundEngine = "sql" | "mongodb" | "redis" | "elasticsearch";

export interface PlaygroundDataset {
  id: string;
  name: string;
  description: string;
  engine: PlaygroundEngine;
  sampleQueries: { label: string; query: string }[];
}

export const sqlTables: Record<string, Record<string, unknown>[]> = {
  users: [
    { id: 1, name: "Alice Chen", email: "alice@example.com", role: "admin", age: 32, active: true },
    { id: 2, name: "Bob Smith", email: "bob@example.com", role: "user", age: 28, active: true },
    { id: 3, name: "Carol Jones", email: "carol@example.com", role: "user", age: 45, active: false },
    { id: 4, name: "David Lee", email: "david@example.com", role: "moderator", age: 35, active: true },
    { id: 5, name: "Eve Wilson", email: "eve@example.com", role: "user", age: 22, active: true },
  ],
  orders: [
    { id: 101, user_id: 1, product: "Laptop", amount: 1299.99, status: "completed", created_at: "2024-01-15" },
    { id: 102, user_id: 2, product: "Mouse", amount: 29.99, status: "completed", created_at: "2024-01-16" },
    { id: 103, user_id: 1, product: "Keyboard", amount: 89.99, status: "pending", created_at: "2024-01-17" },
    { id: 104, user_id: 3, product: "Monitor", amount: 449.99, status: "completed", created_at: "2024-01-18" },
    { id: 105, user_id: 4, product: "Headphones", amount: 199.99, status: "cancelled", created_at: "2024-01-19" },
  ],
  products: [
    { id: 1, name: "Laptop", category: "Electronics", price: 1299.99, stock: 50 },
    { id: 2, name: "Mouse", category: "Electronics", price: 29.99, stock: 200 },
    { id: 3, name: "Desk Chair", category: "Furniture", price: 349.99, stock: 30 },
    { id: 4, name: "Monitor", category: "Electronics", price: 449.99, stock: 75 },
  ],
};

export const mongoCollections: Record<string, Record<string, unknown>[]> = {
  users: [
    { _id: "u1", name: "Alice Chen", email: "alice@example.com", tags: ["admin", "premium"], score: 950 },
    { _id: "u2", name: "Bob Smith", email: "bob@example.com", tags: ["user"], score: 420 },
    { _id: "u3", name: "Carol Jones", email: "carol@example.com", tags: ["user", "vip"], score: 780 },
  ],
  products: [
    { _id: "p1", name: "Laptop", price: 1299.99, category: "electronics", inStock: true },
    { _id: "p2", name: "Mouse", price: 29.99, category: "electronics", inStock: true },
    { _id: "p3", name: "Desk", price: 499.99, category: "furniture", inStock: false },
  ],
};

export const redisStore: Record<string, string> = {
  "session:user:1": "alice_token_abc123",
  "session:user:2": "bob_token_def456",
  "counter:pageviews": "15420",
  "cache:product:1": '{"name":"Laptop","price":1299.99}',
  "leaderboard:scores": "950,780,420",
  "rate_limit:api:user1": "42",
};

export const elasticsearchDocs: Record<string, unknown>[] = [
  { _id: "1", title: "Introduction to PostgreSQL", body: "PostgreSQL is a powerful relational database", category: "sql", views: 1250 },
  { _id: "2", title: "MongoDB Schema Design", body: "Learn document modeling patterns for MongoDB", category: "nosql", views: 890 },
  { _id: "3", title: "Redis Caching Strategies", body: "Cache-aside, write-through, and TTL patterns", category: "cache", views: 2100 },
  { _id: "4", title: "Database Indexing Guide", body: "B-tree indexes and query optimization", category: "sql", views: 1560 },
  { _id: "5", title: "ACID Properties Explained", body: "Atomicity, consistency, isolation, durability", category: "concepts", views: 980 },
];

export const playgroundDatasets: PlaygroundDataset[] = [
  {
    id: "sql",
    name: "SQL (PostgreSQL/MySQL)",
    description: "Query relational tables: users, orders, products",
    engine: "sql",
    sampleQueries: [
      { label: "Select all users", query: "SELECT * FROM users" },
      { label: "Active users only", query: "SELECT name, email, role FROM users WHERE active = true" },
      { label: "Orders over $100", query: "SELECT * FROM orders WHERE amount > 100" },
      { label: "Count by status", query: "SELECT status, COUNT(*) as count FROM orders GROUP BY status" },
      { label: "Join users & orders", query: "SELECT u.name, o.product, o.amount FROM users u JOIN orders o ON u.id = o.user_id" },
    ],
  },
  {
    id: "mongodb",
    name: "MongoDB",
    description: "Query document collections with find() and aggregation",
    engine: "mongodb",
    sampleQueries: [
      { label: "Find all users", query: "db.users.find({})" },
      { label: "VIP users", query: 'db.users.find({ tags: "vip" })' },
      { label: "High scorers", query: "db.users.find({ score: { $gt: 500 } })" },
      { label: "In-stock products", query: "db.products.find({ inStock: true })" },
      { label: "Electronics only", query: 'db.products.find({ category: "electronics" })' },
    ],
  },
  {
    id: "redis",
    name: "Redis",
    description: "Execute Redis commands on an in-memory key-value store",
    engine: "redis",
    sampleQueries: [
      { label: "Get session", query: "GET session:user:1" },
      { label: "List all keys", query: "KEYS *" },
      { label: "Get pageviews", query: "GET counter:pageviews" },
      { label: "Set a value", query: 'SET mykey "hello world"' },
      { label: "Check key exists", query: "EXISTS session:user:1" },
    ],
  },
  {
    id: "elasticsearch",
    name: "Elasticsearch",
    description: "Search documents with Query DSL",
    engine: "elasticsearch",
    sampleQueries: [
      { label: "Match all", query: "GET /articles/_search\n{ \"query\": { \"match_all\": {} } }" },
      { label: "Search title", query: 'GET /articles/_search\n{ "query": { "match": { "title": "database" } } }' },
      { label: "Filter by category", query: 'GET /articles/_search\n{ "query": { "term": { "category": "sql" } } }' },
      { label: "High views", query: 'GET /articles/_search\n{ "query": { "range": { "views": { "gte": 1000 } } } }' },
    ],
  },
];
