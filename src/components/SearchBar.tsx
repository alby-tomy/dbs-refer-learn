"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Search } from "lucide-react";

interface SearchBarProps {
  initialQuery?: string;
  large?: boolean;
}

export function SearchBar({ initialQuery = "", large = false }: SearchBarProps) {
  const [query, setQuery] = useState(initialQuery);
  const router = useRouter();

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (query.trim()) {
      router.push(`/search?q=${encodeURIComponent(query.trim())}`);
    }
  }

  return (
    <form onSubmit={handleSubmit} className="w-full">
      <div className={`relative ${large ? "max-w-2xl mx-auto" : ""}`}>
        <Search
          className={`absolute left-4 top-1/2 -translate-y-1/2 text-muted ${large ? "h-5 w-5" : "h-4 w-4"}`}
        />
        <input
          type="text"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Search databases, concepts, queries..."
          className={`w-full rounded-xl border border-card-border bg-card pl-11 pr-4 text-foreground placeholder:text-muted/60 transition-colors focus:border-accent-cyan/50 focus:outline-none focus:ring-2 focus:ring-accent-cyan/20 ${
            large ? "py-4 text-base" : "py-2.5 text-sm"
          }`}
        />
      </div>
    </form>
  );
}
