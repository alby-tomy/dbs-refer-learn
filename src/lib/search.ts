import { getAllSearchableContent } from "./content";
import type { SearchResult } from "./types";

export function searchContent(query: string): SearchResult[] {
  if (!query.trim()) return [];

  const terms = query.toLowerCase().split(/\s+/).filter(Boolean);
  const allContent = getAllSearchableContent();

  const results: (SearchResult & { score: number })[] = [];

  for (const item of allContent) {
    const searchable = [
      item.title,
      item.description,
      item.content,
      ...(item.tags ?? []),
      item.parentSlug ?? "",
    ]
      .join(" ")
      .toLowerCase();

    let score = 0;
    for (const term of terms) {
      if (item.title.toLowerCase().includes(term)) score += 10;
      if (item.description.toLowerCase().includes(term)) score += 5;
      if ((item.tags ?? []).some((t) => t.toLowerCase().includes(term))) score += 3;
      if (searchable.includes(term)) score += 1;
    }

    if (score > 0) {
      const excerpt = extractExcerpt(item.content, terms[0]);
      results.push({
        title: item.title,
        description: item.description,
        slug: item.slug,
        category: item.category,
        parentSlug: item.parentSlug,
        excerpt,
        score,
      });
    }
  }

  return results
    .sort((a, b) => b.score - a.score)
    .slice(0, 20)
    .map(({ score: _, ...result }) => result);
}

function extractExcerpt(content: string, term: string): string {
  const plain = content.replace(/[#*`\[\]]/g, "").trim();
  const index = plain.toLowerCase().indexOf(term.toLowerCase());
  if (index === -1) return plain.slice(0, 150) + "...";

  const start = Math.max(0, index - 60);
  const end = Math.min(plain.length, index + 90);
  return (start > 0 ? "..." : "") + plain.slice(start, end) + (end < plain.length ? "..." : "");
}
