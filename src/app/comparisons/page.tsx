import { getAllContent } from "@/lib/content";
import { ContentCard } from "@/components/ContentCard";

export const metadata = {
  title: "Comparisons — DBS Refer Learn",
  description: "Compare SQL vs NoSQL, PostgreSQL vs MySQL, and learn when to use which database.",
};

export default function ComparisonsPage() {
  const comparisons = getAllContent("comparisons");

  return (
    <div className="mx-auto max-w-7xl px-4 py-12 sm:px-6">
      <div className="mb-10">
        <h1 className="text-3xl font-bold sm:text-4xl">
          Database <span className="gradient-text">Comparisons</span>
        </h1>
        <p className="mt-3 max-w-2xl text-muted">
          Understand the trade-offs between database systems. Learn when to use each,
          when to avoid them, and how to make informed architectural decisions.
        </p>
      </div>
      <div className="grid gap-5 sm:grid-cols-2">
        {comparisons.map((item) => (
          <ContentCard
            key={item.slug}
            title={item.title}
            description={item.description}
            href={`/comparisons/${item.slug}`}
            difficulty={item.difficulty}
            tags={item.tags}
          />
        ))}
      </div>
    </div>
  );
}
