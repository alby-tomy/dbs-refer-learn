import Link from "next/link";
import { searchContent } from "@/lib/search";

interface SearchResultsProps {
  query: string;
}

function getResultHref(result: { category: string; slug: string; parentSlug?: string }): string {
  if (result.category === "databases" && result.parentSlug) {
    return `/databases/${result.parentSlug}/${result.slug}`;
  }
  return `/${result.category}/${result.slug}`;
}

export function SearchResults({ query }: SearchResultsProps) {
  if (!query.trim()) {
    return (
      <p className="text-center text-muted">
        Enter a search term to find database guides, concepts, and comparisons.
      </p>
    );
  }

  const results = searchContent(query);

  if (results.length === 0) {
    return (
      <p className="text-center text-muted">
        No results found for &ldquo;{query}&rdquo;. Try different keywords.
      </p>
    );
  }

  return (
    <div className="space-y-4">
      <p className="text-sm text-muted">
        {results.length} result{results.length !== 1 ? "s" : ""} for &ldquo;{query}&rdquo;
      </p>
      {results.map((result) => (
        <Link
          key={`${result.category}-${result.parentSlug ?? ""}-${result.slug}`}
          href={getResultHref(result)}
          className="glass-card block p-5 transition-colors hover:border-accent-cyan/40"
        >
          <div className="mb-1 flex items-center gap-2">
            <span className="rounded-md bg-accent-cyan/10 px-2 py-0.5 text-xs capitalize text-accent-cyan">
              {result.category}
            </span>
            {result.parentSlug && (
              <span className="text-xs text-muted">{result.parentSlug}</span>
            )}
          </div>
          <h3 className="text-lg font-semibold text-foreground">{result.title}</h3>
          <p className="mt-1 text-sm text-muted">{result.description}</p>
          <p className="mt-2 text-xs text-muted/70">{result.excerpt}</p>
        </Link>
      ))}
    </div>
  );
}
