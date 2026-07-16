import { getAllContent } from "@/lib/content";
import { ContentCard } from "@/components/ContentCard";

export const metadata = {
  title: "Production Guides — DBS Refer Learn",
  description:
    "Production-grade database guides: scaling, edge cases, cost optimization, and disaster recovery.",
};

export default function ProductionPage() {
  const guides = getAllContent("production");

  return (
    <div className="mx-auto max-w-7xl px-4 py-12 sm:px-6">
      <div className="mb-10">
        <h1 className="text-3xl font-bold sm:text-4xl">
          <span className="gradient-text">Production</span> Guides
        </h1>
        <p className="mt-3 max-w-2xl text-muted">
          Real-world guidance for deploying databases in production — covering edge cases,
          scaling strategies, cost optimization, and disaster recovery for both small-scale
          and large-scale systems.
        </p>
      </div>
      <div className="grid gap-5 sm:grid-cols-2">
        {guides.map((guide) => (
          <ContentCard
            key={guide.slug}
            title={guide.title}
            description={guide.description}
            href={`/production/${guide.slug}`}
            difficulty={guide.difficulty}
            tags={guide.tags}
          />
        ))}
      </div>
    </div>
  );
}
