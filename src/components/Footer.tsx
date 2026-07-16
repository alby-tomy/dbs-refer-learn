import Link from "next/link";
import { Database, ExternalLink } from "lucide-react";

export function Footer() {
  return (
    <footer className="mt-auto border-t border-card-border bg-background/50">
      <div className="mx-auto max-w-7xl px-4 py-8 sm:px-6">
        <div className="flex flex-col items-center justify-between gap-4 sm:flex-row">
          <div className="flex items-center gap-2 text-sm text-muted">
            <Database className="h-4 w-4 text-accent-cyan" />
            <span>DBS Refer Learn — Your comprehensive database reference</span>
          </div>
          <div className="flex items-center gap-4 text-sm text-muted">
            <Link href="/databases" className="hover:text-accent-cyan">
              Databases
            </Link>
            <Link href="/concepts" className="hover:text-accent-cyan">
              Concepts
            </Link>
            <Link href="/playground" className="hover:text-accent-cyan">
              Playground
            </Link>
            <Link href="/quizzes" className="hover:text-accent-cyan">
              Quizzes
            </Link>
            <Link href="/comparisons" className="hover:text-accent-cyan">
              Comparisons
            </Link>
            <a
              href="https://github.com"
              target="_blank"
              rel="noopener noreferrer"
              className="flex items-center gap-1 hover:text-accent-cyan"
            >
              <ExternalLink className="h-4 w-4" />
              GitHub
            </a>
          </div>
        </div>
        <p className="mt-4 text-center text-xs text-muted/60">
          Covering SQL, NoSQL, caching, cloud databases — from basics to production-grade expertise.
        </p>
      </div>
    </footer>
  );
}
