import { notFound } from "next/navigation";
import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { getDatabaseById } from "@/lib/databases";
import { getDatabaseTopics } from "@/lib/content";
import { UseCasePanel } from "@/components/UseCasePanel";
import { ContentCard } from "@/components/ContentCard";

interface Props {
  params: Promise<{ slug: string }>;
}

export async function generateStaticParams() {
  const { databases } = await import("@/lib/databases");
  return databases.map((db) => ({ slug: db.id }));
}

export async function generateMetadata({ params }: Props) {
  const { slug } = await params;
  const db = getDatabaseById(slug);
  if (!db) return { title: "Not Found" };
  return { title: `${db.name} — DBS Refer Learn`, description: db.description };
}

export default async function DatabasePage({ params }: Props) {
  const { slug } = await params;
  const db = getDatabaseById(slug);
  if (!db) notFound();

  const topics = getDatabaseTopics(slug);

  return (
    <div className="mx-auto max-w-7xl px-4 py-12 sm:px-6">
      <div className="mb-10">
        <div className="mb-4 flex items-center gap-4">
          <span className="text-5xl">{db.icon}</span>
          <div>
            <h1 className="text-3xl font-bold sm:text-4xl" style={{ color: db.color }}>
              {db.name}
            </h1>
            <p className="mt-1 text-sm uppercase tracking-wider text-muted">{db.type} database</p>
          </div>
        </div>
        <p className="max-w-3xl text-lg text-muted">{db.description}</p>
      </div>

      <div className="mb-12">
        <UseCasePanel whenToUse={db.whenToUse} whenNotToUse={db.whenNotToUse} />
      </div>

      <div>
        <h2 className="mb-6 text-xl font-bold">
          Topics <span className="gradient-text">&amp; Guides</span>
        </h2>
        <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
          {topics.map((topic) => (
            <ContentCard
              key={topic.slug}
              title={topic.title}
              description={topic.description}
              href={`/databases/${slug}/${topic.slug}`}
              difficulty={topic.difficulty}
              tags={topic.tags}
            />
          ))}
        </div>
        {topics.length === 0 && (
          <p className="text-muted">Content coming soon for this database.</p>
        )}
      </div>

      {topics.length > 0 && (
        <div className="mt-10">
          <Link
            href={`/databases/${slug}/${topics[0].slug}`}
            className="inline-flex items-center gap-2 text-sm font-medium text-accent-cyan hover:underline"
          >
            Start with {topics[0].title} <ArrowRight className="h-4 w-4" />
          </Link>
        </div>
      )}
    </div>
  );
}
