import Link from "next/link";
import type { DatabaseInfo } from "@/lib/types";

const typeLabels: Record<DatabaseInfo["type"], { label: string; color: string }> = {
  sql: { label: "SQL", color: "text-accent-cyan" },
  nosql: { label: "NoSQL", color: "text-accent-green" },
  cache: { label: "Cache", color: "text-accent-pink" },
  cloud: { label: "Cloud", color: "text-accent-purple" },
  hybrid: { label: "Hybrid", color: "text-yellow-400" },
  search: { label: "Search", color: "text-orange-400" },
};

interface DatabaseCardProps {
  database: DatabaseInfo;
}

export function DatabaseCard({ database }: DatabaseCardProps) {
  const typeInfo = typeLabels[database.type];

  return (
    <Link
      href={`/databases/${database.id}`}
      className="group glass-card block p-6 transition-all duration-300 hover:scale-[1.02] hover:border-accent-cyan/40 hover:shadow-lg hover:shadow-accent-cyan/10"
      style={{ borderColor: `${database.color}30` }}
    >
      <div className="mb-4 flex items-center justify-between">
        <span className="text-3xl">{database.icon}</span>
        <span className={`rounded-full border border-current/30 px-2.5 py-0.5 text-xs font-medium ${typeInfo.color}`}>
          {typeInfo.label}
        </span>
      </div>
      <h3
        className="mb-2 text-xl font-bold transition-colors group-hover:text-accent-cyan"
        style={{ color: database.color }}
      >
        {database.name}
      </h3>
      <p className="mb-4 text-sm leading-relaxed text-muted">{database.description}</p>
      <div className="flex flex-wrap gap-1.5">
        {database.topics.slice(0, 4).map((topic) => (
          <span
            key={topic}
            className="rounded-md px-2 py-0.5 text-xs"
            style={{ background: `${database.color}15`, color: database.color }}
          >
            {topic.replace(/-/g, " ")}
          </span>
        ))}
        {database.topics.length > 4 && (
          <span className="text-xs text-muted">+{database.topics.length - 4} more</span>
        )}
      </div>
    </Link>
  );
}
