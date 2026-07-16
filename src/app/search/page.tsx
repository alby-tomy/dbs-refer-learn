import { Suspense } from "react";
import { SearchResults } from "./SearchResults";
import { SearchBar } from "@/components/SearchBar";

export const metadata = {
  title: "Search — DBS Refer Learn",
  description: "Search across all database guides, concepts, and comparisons.",
};

interface Props {
  searchParams: Promise<{ q?: string }>;
}

export default async function SearchPage({ searchParams }: Props) {
  const { q } = await searchParams;

  return (
    <div className="mx-auto max-w-3xl px-4 py-12 sm:px-6">
      <div className="mb-8">
        <h1 className="text-3xl font-bold sm:text-4xl">
          <span className="gradient-text">Search</span>
        </h1>
        <p className="mt-3 text-muted">
          Find guides, queries, concepts, and comparisons across all databases.
        </p>
      </div>

      <div className="mb-8">
        <SearchBar initialQuery={q ?? ""} large />
      </div>

      <Suspense fallback={<p className="text-muted">Searching...</p>}>
        <SearchResults query={q ?? ""} />
      </Suspense>
    </div>
  );
}
