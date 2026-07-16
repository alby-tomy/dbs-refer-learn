import Link from "next/link";
import type { Difficulty } from "@/lib/types";

const difficultyColors: Record<Difficulty, string> = {
  beginner: "bg-accent-green/20 text-accent-green border-accent-green/30",
  intermediate: "bg-accent-cyan/20 text-accent-cyan border-accent-cyan/30",
  advanced: "bg-accent-purple/20 text-accent-purple border-accent-purple/30",
  expert: "bg-accent-pink/20 text-accent-pink border-accent-pink/30",
};

interface ContentCardProps {
  title: string;
  description: string;
  href: string;
  difficulty?: Difficulty;
  tags?: string[];
  icon?: string;
  color?: string;
}

export function ContentCard({
  title,
  description,
  href,
  difficulty,
  tags,
  icon,
  color,
}: ContentCardProps) {
  return (
    <Link
      href={href}
      className="group glass-card block p-5 transition-all duration-300 hover:border-accent-cyan/40 hover:shadow-lg hover:shadow-accent-cyan/5"
      style={color ? { borderColor: `${color}30` } : undefined}
    >
      <div className="mb-3 flex items-start justify-between">
        {icon && <span className="text-2xl">{icon}</span>}
        {difficulty && (
          <span
            className={`rounded-full border px-2 py-0.5 text-xs font-medium capitalize ${difficultyColors[difficulty]}`}
          >
            {difficulty}
          </span>
        )}
      </div>
      <h3 className="mb-2 text-lg font-semibold text-foreground transition-colors group-hover:text-accent-cyan">
        {title}
      </h3>
      <p className="text-sm leading-relaxed text-muted">{description}</p>
      {tags && tags.length > 0 && (
        <div className="mt-3 flex flex-wrap gap-1.5">
          {tags.slice(0, 4).map((tag) => (
            <span
              key={tag}
              className="rounded-md bg-accent-cyan/10 px-2 py-0.5 text-xs text-accent-cyan/80"
            >
              {tag}
            </span>
          ))}
        </div>
      )}
    </Link>
  );
}
