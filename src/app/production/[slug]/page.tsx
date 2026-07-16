import { notFound } from "next/navigation";
import Link from "next/link";
import { ChevronLeft } from "lucide-react";
import { getAllContent, getContentBySlug } from "@/lib/content";
import { MarkdownRenderer } from "@/components/MarkdownRenderer";
import { TopicNav } from "@/components/TopicNav";

interface Props {
  params: Promise<{ slug: string }>;
}

export async function generateStaticParams() {
  const guides = getAllContent("production");
  return guides.map((g) => ({ slug: g.slug }));
}

export async function generateMetadata({ params }: Props) {
  const { slug } = await params;
  const content = getContentBySlug("production", slug);
  if (!content) return { title: "Not Found" };
  return { title: `${content.title} — DBS Refer Learn`, description: content.description };
}

export default async function ProductionGuidePage({ params }: Props) {
  const { slug } = await params;
  const content = getContentBySlug("production", slug);
  if (!content) notFound();

  const allGuides = getAllContent("production");

  return (
    <div className="mx-auto max-w-7xl px-4 py-12 sm:px-6">
      <Link
        href="/production"
        className="mb-6 inline-flex items-center gap-1 text-sm text-muted hover:text-accent-cyan"
      >
        <ChevronLeft className="h-4 w-4" />
        Back to Production Guides
      </Link>

      <div className="grid gap-8 lg:grid-cols-[240px_1fr]">
        <aside className="hidden lg:block">
          <div className="sticky top-24">
            <TopicNav
              topics={allGuides.map((g) => ({
                slug: g.slug,
                title: g.title,
                difficulty: g.difficulty,
              }))}
              currentSlug={slug}
              basePath="/production"
            />
          </div>
        </aside>

        <article>
          <div className="mb-8">
            {content.difficulty && (
              <span className="mb-3 inline-block rounded-full border border-accent-pink/30 bg-accent-pink/10 px-2.5 py-0.5 text-xs capitalize text-accent-pink">
                {content.difficulty}
              </span>
            )}
            <h1 className="text-3xl font-bold sm:text-4xl">{content.title}</h1>
            <p className="mt-3 text-lg text-muted">{content.description}</p>
          </div>

          <div className="glass-card p-6 sm:p-8">
            <MarkdownRenderer content={content.content} />
          </div>
        </article>
      </div>
    </div>
  );
}
