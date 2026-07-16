import Link from "next/link";
import { quizzes } from "@/lib/quizzes";

const difficultyColors = {
  beginner: "text-accent-green border-accent-green/30 bg-accent-green/10",
  intermediate: "text-accent-cyan border-accent-cyan/30 bg-accent-cyan/10",
  advanced: "text-accent-purple border-accent-purple/30 bg-accent-purple/10",
};

export const metadata = {
  title: "Quizzes — DBS Refer Learn",
  description: "Test your database knowledge with interactive quizzes on SQL, NoSQL, caching, and production topics.",
};

export default function QuizzesPage() {
  return (
    <div className="mx-auto max-w-7xl px-4 py-12 sm:px-6">
      <div className="mb-10">
        <h1 className="text-3xl font-bold sm:text-4xl">
          Knowledge <span className="gradient-text">Quizzes</span>
        </h1>
        <p className="mt-3 max-w-2xl text-muted">
          Test your understanding with interactive quizzes. Each quiz includes detailed
          explanations to help you learn from every answer.
        </p>
      </div>

      <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
        {quizzes.map((quiz) => (
          <Link
            key={quiz.id}
            href={`/quizzes/${quiz.id}`}
            className="group glass-card block p-6 transition-all hover:border-accent-cyan/40 hover:shadow-lg hover:shadow-accent-cyan/5"
          >
            <div className="mb-3 flex items-center justify-between">
              <span className="rounded-md bg-accent-purple/10 px-2 py-0.5 text-xs text-accent-purple">
                {quiz.category}
              </span>
              <span
                className={`rounded-full border px-2 py-0.5 text-xs capitalize ${difficultyColors[quiz.difficulty]}`}
              >
                {quiz.difficulty}
              </span>
            </div>
            <h3 className="mb-2 text-lg font-semibold transition-colors group-hover:text-accent-cyan">
              {quiz.title}
            </h3>
            <p className="mb-4 text-sm text-muted">{quiz.description}</p>
            <div className="text-xs text-muted">
              {quiz.questions.length} questions
            </div>
          </Link>
        ))}
      </div>
    </div>
  );
}
