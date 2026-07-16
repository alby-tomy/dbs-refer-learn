import Link from "next/link";
import { Database, BookOpen, GitCompare, Rocket, Search, Terminal, BrainCircuit } from "lucide-react";

const navItems = [
  { href: "/databases", label: "Databases", icon: Database },
  { href: "/concepts", label: "Concepts", icon: BookOpen },
  { href: "/comparisons", label: "Comparisons", icon: GitCompare },
  { href: "/production", label: "Production", icon: Rocket },
  { href: "/playground", label: "Playground", icon: Terminal },
  { href: "/quizzes", label: "Quizzes", icon: BrainCircuit },
  { href: "/search", label: "Search", icon: Search },
];

export function Header() {
  return (
    <header className="sticky top-0 z-50 border-b border-card-border bg-background/80 backdrop-blur-xl">
      <div className="mx-auto flex max-w-7xl items-center justify-between px-4 py-4 sm:px-6">
        <Link href="/" className="group flex items-center gap-2">
          <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-gradient-to-br from-accent-cyan/20 to-accent-purple/20 neon-border">
            <Database className="h-5 w-5 text-accent-cyan" />
          </div>
          <div>
            <span className="text-lg font-bold gradient-text">DBS Refer</span>
            <span className="hidden text-xs text-muted sm:block">Learn &amp; Reference</span>
          </div>
        </Link>

        <nav className="hidden items-center gap-1 md:flex">
          {navItems.map(({ href, label, icon: Icon }) => (
            <Link
              key={href}
              href={href}
              className="flex items-center gap-1.5 rounded-lg px-3 py-2 text-sm text-muted transition-colors hover:bg-accent-cyan/10 hover:text-accent-cyan"
            >
              <Icon className="h-4 w-4" />
              {label}
            </Link>
          ))}
        </nav>

        <Link
          href="/search"
          className="flex items-center gap-2 rounded-lg border border-card-border bg-card px-3 py-2 text-sm text-muted transition-colors hover:border-accent-cyan/30 hover:text-accent-cyan md:hidden"
        >
          <Search className="h-4 w-4" />
          Search
        </Link>
      </div>

      <nav className="flex gap-1 overflow-x-auto border-t border-card-border px-4 py-2 md:hidden">
        {navItems.map(({ href, label }) => (
          <Link
            key={href}
            href={href}
            className="whitespace-nowrap rounded-lg px-3 py-1.5 text-xs text-muted transition-colors hover:bg-accent-cyan/10 hover:text-accent-cyan"
          >
            {label}
          </Link>
        ))}
      </nav>
    </header>
  );
}
