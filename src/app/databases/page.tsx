import { databases } from "@/lib/databases";
import { DatabaseCard } from "@/components/DatabaseCard";

export const metadata = {
  title: "Databases — DBS Refer Learn",
  description: "Explore comprehensive guides for PostgreSQL, MySQL, MongoDB, Redis, Cosmos DB, and SQL Server.",
};

export default function DatabasesPage() {
  return (
    <div className="mx-auto max-w-7xl px-4 py-12 sm:px-6">
      <div className="mb-10">
        <h1 className="text-3xl font-bold sm:text-4xl">
          <span className="gradient-text">Databases</span>
        </h1>
        <p className="mt-3 max-w-2xl text-muted">
          Comprehensive guides covering queries, indexing, transactions, replication,
          performance tuning, and production deployment for every major database system.
        </p>
      </div>
      <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
        {databases.map((db) => (
          <DatabaseCard key={db.id} database={db} />
        ))}
      </div>
    </div>
  );
}
