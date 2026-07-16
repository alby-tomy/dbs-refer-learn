import { notFound } from "next/navigation";
import Link from "next/link";
import { ChevronLeft } from "lucide-react";
import { getAllContent, getContentBySlug } from "@/lib/content";
import { MarkdownRenderer } from "@/components/MarkdownRenderer";

interface Props {
  params: Promise<{ slug: string }>;
}

export async function generateStaticParams() {
  const comparisons = getAllContent("comparisons");
  return comparisons.map((c) => ({ slug: c.slug }));
}

export async function generateMetadata({ params }: Props) {
  const { slug } = await params;
  const content = getContentBySlug("comparisons", slug);
  if (!content) return { title: "Not Found" };
  return { title: `${content.title} — DBS Refer Learn`, description: content.description };
}

export default async function ComparisonPage({ params }: Props) {
  const { slug } = await params;
  const content = getContentBySlug("comparisons", slug);
  if (!content) notFound();

  return (
    <div className="mx-auto max-w-4xl px-4 py-12 sm:px-6">
      <Link
        href="/comparisons"
        className="mb-6 inline-flex items-center gap-1 text-sm text-muted hover:text-accent-cyan"
      >
        <ChevronLeft className="h-4 w-4" />
        Back to Comparisons
      </Link>

      <div className="mb-8">
        <h1 className="text-3xl font-bold sm:text-4xl">{content.title}</h1>
        <p className="mt-3 text-lg text-muted">{content.description}</p>
      </div>

      <div className="glass-card p-6 sm:p-8">
        <MarkdownRenderer content={content.content} />
      </div>
    </div>
  );
}
