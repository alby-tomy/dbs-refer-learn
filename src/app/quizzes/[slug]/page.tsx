import { notFound } from "next/navigation";
import Link from "next/link";
import { ChevronLeft } from "lucide-react";
import { getQuizById, quizzes } from "@/lib/quizzes";
import { QuizRunner } from "@/components/quiz/QuizRunner";

interface Props {
  params: Promise<{ slug: string }>;
}

export async function generateStaticParams() {
  return quizzes.map((q) => ({ slug: q.id }));
}

export async function generateMetadata({ params }: Props) {
  const { slug } = await params;
  const quiz = getQuizById(slug);
  if (!quiz) return { title: "Not Found" };
  return { title: `${quiz.title} Quiz — DBS Refer Learn`, description: quiz.description };
}

export default async function QuizPage({ params }: Props) {
  const { slug } = await params;
  const quiz = getQuizById(slug);
  if (!quiz) notFound();

  return (
    <div className="mx-auto max-w-3xl px-4 py-12 sm:px-6">
      <Link
        href="/quizzes"
        className="mb-6 inline-flex items-center gap-1 text-sm text-muted hover:text-accent-cyan"
      >
        <ChevronLeft className="h-4 w-4" />
        All Quizzes
      </Link>

      <div className="mb-8">
        <div className="mb-2 flex items-center gap-2">
          <span className="rounded-md bg-accent-purple/10 px-2 py-0.5 text-xs text-accent-purple">
            {quiz.category}
          </span>
          <span className="rounded-full border border-accent-cyan/30 bg-accent-cyan/10 px-2 py-0.5 text-xs capitalize text-accent-cyan">
            {quiz.difficulty}
          </span>
        </div>
        <h1 className="text-3xl font-bold">{quiz.title}</h1>
        <p className="mt-2 text-muted">{quiz.description}</p>
      </div>

      <QuizRunner quiz={quiz} />
    </div>
  );
}
