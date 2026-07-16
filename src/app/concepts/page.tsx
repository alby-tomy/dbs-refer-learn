import { getAllContent } from "@/lib/content";
import { ContentCard } from "@/components/ContentCard";

export const metadata = {
  title: "Core Concepts — DBS Refer Learn",
  description:
    "Learn fundamental database concepts: ACID, normalization, indexing, transactions, schema design, and more.",
};

export default function ConceptsPage() {
  const concepts = getAllContent("concepts");

  return (
    <div className="mx-auto max-w-7xl px-4 py-12 sm:px-6">
      <div className="mb-10">
        <h1 className="text-3xl font-bold sm:text-4xl">
          Core <span className="gradient-text">Concepts</span>
        </h1>
        <p className="mt-3 max-w-2xl text-muted">
          Master the fundamental principles that apply across all database systems —
          from ACID properties and normalization to indexing strategies and schema design.
        </p>
      </div>
      <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
        {concepts.map((concept) => (
          <ContentCard
            key={concept.slug}
            title={concept.title}
            description={concept.description}
            href={`/concepts/${concept.slug}`}
            difficulty={concept.difficulty}
            tags={concept.tags}
          />
        ))}
      </div>
    </div>
  );
}
