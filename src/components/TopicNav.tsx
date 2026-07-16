import Link from "next/link";
import type { Difficulty } from "@/lib/types";

const difficultyColors: Record<Difficulty, string> = {
  beginner: "text-accent-green",
  intermediate: "text-accent-cyan",
  advanced: "text-accent-purple",
  expert: "text-accent-pink",
};

interface TopicNavProps {
  topics: {
    slug: string;
    title: string;
    difficulty?: Difficulty;
  }[];
  currentSlug: string;
  basePath: string;
}

export function TopicNav({ topics, currentSlug, basePath }: TopicNavProps) {
  return (
    <nav className="glass-card p-4">
      <h4 className="mb-3 text-sm font-semibold uppercase tracking-wider text-muted">
        Topics
      </h4>
      <ul className="space-y-1">
        {topics.map((topic) => {
          const isActive = topic.slug === currentSlug;
          return (
            <li key={topic.slug}>
              <Link
                href={`${basePath}/${topic.slug}`}
                className={`flex items-center justify-between rounded-lg px-3 py-2 text-sm transition-colors ${
                  isActive
                    ? "bg-accent-cyan/15 text-accent-cyan"
                    : "text-muted hover:bg-accent-cyan/5 hover:text-foreground"
                }`}
              >
                <span>{topic.title}</span>
                {topic.difficulty && (
                  <span className={`text-xs capitalize ${difficultyColors[topic.difficulty]}`}>
                    {topic.difficulty[0]}
                  </span>
                )}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
