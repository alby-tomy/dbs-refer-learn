import { notFound } from "next/navigation";
import Link from "next/link";
import { ChevronLeft } from "lucide-react";
import { getDatabaseById } from "@/lib/databases";
import { getContentBySlug, getDatabaseTopics } from "@/lib/content";
import { MarkdownRenderer } from "@/components/MarkdownRenderer";
import { TopicNav } from "@/components/TopicNav";

interface Props {
  params: Promise<{ slug: string; topic: string }>;
}

export async function generateStaticParams() {
  const { databases } = await import("@/lib/databases");
  const params: { slug: string; topic: string }[] = [];

  for (const db of databases) {
    const topics = (await import("@/lib/content")).getDatabaseTopics(db.id);
    for (const topic of topics) {
      params.push({ slug: db.id, topic: topic.slug });
    }
  }

  return params;
}

export async function generateMetadata({ params }: Props) {
  const { slug, topic } = await params;
  const content = getContentBySlug("databases", topic, slug);
  if (!content) return { title: "Not Found" };
  return { title: `${content.title} — ${slug} — DBS Refer Learn`, description: content.description };
}

export default async function DatabaseTopicPage({ params }: Props) {
  const { slug, topic } = await params;
  const db = getDatabaseById(slug);
  const content = getContentBySlug("databases", topic, slug);
  if (!db || !content) notFound();

  const allTopics = getDatabaseTopics(slug);

  return (
    <div className="mx-auto max-w-7xl px-4 py-12 sm:px-6">
      <Link
        href={`/databases/${slug}`}
        className="mb-6 inline-flex items-center gap-1 text-sm text-muted hover:text-accent-cyan"
      >
        <ChevronLeft className="h-4 w-4" />
        Back to {db.name}
      </Link>

      <div className="grid gap-8 lg:grid-cols-[240px_1fr]">
        <aside className="hidden lg:block">
          <div className="sticky top-24">
            <TopicNav
              topics={allTopics.map((t) => ({
                slug: t.slug,
                title: t.title,
                difficulty: t.difficulty,
              }))}
              currentSlug={topic}
              basePath={`/databases/${slug}`}
            />
          </div>
        </aside>

        <article>
          <div className="mb-8">
            <div className="mb-2 flex items-center gap-3">
              <span className="text-2xl">{db.icon}</span>
              {content.difficulty && (
                <span className="rounded-full border border-accent-cyan/30 bg-accent-cyan/10 px-2.5 py-0.5 text-xs capitalize text-accent-cyan">
                  {content.difficulty}
                </span>
              )}
            </div>
            <h1 className="text-3xl font-bold sm:text-4xl">{content.title}</h1>
            <p className="mt-3 text-lg text-muted">{content.description}</p>
            {content.tags && content.tags.length > 0 && (
              <div className="mt-4 flex flex-wrap gap-2">
                {content.tags.map((tag) => (
                  <span
                    key={tag}
                    className="rounded-md bg-accent-purple/10 px-2.5 py-0.5 text-xs text-accent-purple"
                  >
                    {tag}
                  </span>
                ))}
              </div>
            )}
          </div>

          <div className="glass-card p-6 sm:p-8">
            <MarkdownRenderer content={content.content} />
          </div>
        </article>
      </div>
    </div>
  );
}
