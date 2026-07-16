import Link from "next/link";
import { ArrowRight, BookOpen, Database, GitCompare, Rocket, Zap, Terminal, BrainCircuit } from "lucide-react";
import { SearchBar } from "@/components/SearchBar";
import { DatabaseCard } from "@/components/DatabaseCard";
import { ContentCard } from "@/components/ContentCard";
import { databases } from "@/lib/databases";
import { getAllContent } from "@/lib/content";

export default function HomePage() {
  const concepts = getAllContent("concepts").slice(0, 6);
  const comparisons = getAllContent("comparisons").slice(0, 3);

  return (
    <div>
      {/* Hero */}
      <section className="relative overflow-hidden px-4 py-20 sm:px-6 sm:py-28">
        <div className="mx-auto max-w-4xl text-center">
          <div className="mb-6 inline-flex items-center gap-2 rounded-full border border-accent-cyan/30 bg-accent-cyan/10 px-4 py-1.5 text-sm text-accent-cyan">
            <Zap className="h-4 w-4" />
            From basics to production-grade expertise
          </div>
          <h1 className="mb-6 text-4xl font-bold leading-tight sm:text-6xl">
            Master Every{" "}
            <span className="gradient-text">Database</span>
            <br />
            Under the Sun
          </h1>
          <p className="mx-auto mb-10 max-w-2xl text-lg text-muted">
            Your comprehensive reference for SQL, NoSQL, caching, and cloud databases.
            Learn queries, concepts, schema design, and production best practices —
            from small-scale apps to enterprise systems.
          </p>
          <SearchBar large />
          <div className="mt-8 flex flex-wrap justify-center gap-3">
            <Link
              href="/databases"
              className="inline-flex items-center gap-2 rounded-xl bg-gradient-to-r from-accent-cyan/20 to-accent-purple/20 px-6 py-3 text-sm font-medium neon-border transition-all hover:from-accent-cyan/30 hover:to-accent-purple/30"
            >
              <Database className="h-4 w-4" />
              Explore Databases
              <ArrowRight className="h-4 w-4" />
            </Link>
            <Link
              href="/concepts"
              className="inline-flex items-center gap-2 rounded-xl border border-card-border bg-card px-6 py-3 text-sm font-medium text-muted transition-colors hover:border-accent-purple/30 hover:text-foreground"
            >
              <BookOpen className="h-4 w-4" />
              Core Concepts
            </Link>
            <Link
              href="/playground"
              className="inline-flex items-center gap-2 rounded-xl border border-card-border bg-card px-6 py-3 text-sm font-medium text-muted transition-colors hover:border-accent-green/30 hover:text-foreground"
            >
              <Terminal className="h-4 w-4" />
              Try Playground
            </Link>
          </div>
        </div>
      </section>

      {/* Stats */}
      <section className="border-y border-card-border bg-card/30 px-4 py-8 sm:px-6">
        <div className="mx-auto grid max-w-5xl grid-cols-2 gap-6 sm:grid-cols-4">
          {[
            { value: "9+", label: "Databases Covered" },
            { value: "70+", label: "Topics & Guides" },
            { value: "7", label: "Interactive Quizzes" },
            { value: "4", label: "Query Engines" },
          ].map((stat) => (
            <div key={stat.label} className="text-center">
              <div className="text-2xl font-bold gradient-text sm:text-3xl">{stat.value}</div>
              <div className="mt-1 text-xs text-muted sm:text-sm">{stat.label}</div>
            </div>
          ))}
        </div>
      </section>

      {/* Databases */}
      <section className="px-4 py-16 sm:px-6">
        <div className="mx-auto max-w-7xl">
          <div className="mb-10 flex items-end justify-between">
            <div>
              <h2 className="text-2xl font-bold sm:text-3xl">
                <span className="gradient-text">Databases</span>
              </h2>
              <p className="mt-2 text-muted">Deep dives into every major database system</p>
            </div>
            <Link
              href="/databases"
              className="hidden items-center gap-1 text-sm text-accent-cyan hover:underline sm:flex"
            >
              View all <ArrowRight className="h-4 w-4" />
            </Link>
          </div>
          <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
            {databases.map((db) => (
              <DatabaseCard key={db.id} database={db} />
            ))}
          </div>
        </div>
      </section>

      {/* Concepts */}
      <section className="border-t border-card-border px-4 py-16 sm:px-6">
        <div className="mx-auto max-w-7xl">
          <div className="mb-10 flex items-end justify-between">
            <div>
              <h2 className="text-2xl font-bold sm:text-3xl">
                Core <span className="gradient-text">Concepts</span>
              </h2>
              <p className="mt-2 text-muted">
                ACID, normalization, indexing, transactions, and schema design
              </p>
            </div>
            <Link
              href="/concepts"
              className="hidden items-center gap-1 text-sm text-accent-cyan hover:underline sm:flex"
            >
              View all <ArrowRight className="h-4 w-4" />
            </Link>
          </div>
          <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
            {concepts.map((concept) => (
              <ContentCard
                key={concept.slug}
                title={concept.title}
                description={concept.description}
                href={`/concepts/${concept.slug}`}
                difficulty={concept.difficulty}
                tags={concept.tags}
              />
            ))}
          </div>
        </div>
      </section>

      {/* Playground & Quizzes */}
      <section className="border-t border-card-border px-4 py-16 sm:px-6">
        <div className="mx-auto max-w-7xl">
          <div className="grid gap-6 sm:grid-cols-2">
            <Link
              href="/playground"
              className="group glass-card block p-6 transition-all hover:border-accent-green/40 hover:shadow-lg hover:shadow-accent-green/5"
            >
              <Terminal className="mb-4 h-8 w-8 text-accent-green" />
              <h3 className="mb-2 text-xl font-bold transition-colors group-hover:text-accent-green">
                Query Playground
              </h3>
              <p className="mb-4 text-sm text-muted">
                Run SQL, MongoDB, Redis, and Elasticsearch queries in a browser sandbox.
                No database setup required — practice with sample datasets instantly.
              </p>
              <span className="inline-flex items-center gap-1 text-sm font-medium text-accent-green">
                Open Playground <ArrowRight className="h-4 w-4" />
              </span>
            </Link>
            <Link
              href="/quizzes"
              className="group glass-card block p-6 transition-all hover:border-accent-purple/40 hover:shadow-lg hover:shadow-accent-purple/5"
            >
              <BrainCircuit className="mb-4 h-8 w-8 text-accent-purple" />
              <h3 className="mb-2 text-xl font-bold transition-colors group-hover:text-accent-purple">
                Knowledge Quizzes
              </h3>
              <p className="mb-4 text-sm text-muted">
                Test your database knowledge with 7 interactive quizzes covering SQL,
                ACID, indexing, MongoDB, Redis, production, and architecture decisions.
              </p>
              <span className="inline-flex items-center gap-1 text-sm font-medium text-accent-purple">
                Take a Quiz <ArrowRight className="h-4 w-4" />
              </span>
            </Link>
          </div>
        </div>
      </section>

      {/* Comparisons & Production */}
      <section className="border-t border-card-border px-4 py-16 sm:px-6">
        <div className="mx-auto max-w-7xl">
          <div className="grid gap-10 lg:grid-cols-2">
            <div>
              <div className="mb-6 flex items-center gap-2">
                <GitCompare className="h-5 w-5 text-accent-purple" />
                <h2 className="text-xl font-bold">
                  <span className="gradient-text">Comparisons</span>
                </h2>
              </div>
              <div className="space-y-4">
                {comparisons.map((item) => (
                  <ContentCard
                    key={item.slug}
                    title={item.title}
                    description={item.description}
                    href={`/comparisons/${item.slug}`}
                    difficulty={item.difficulty}
                  />
                ))}
              </div>
            </div>
            <div>
              <div className="mb-6 flex items-center gap-2">
                <Rocket className="h-5 w-5 text-accent-pink" />
                <h2 className="text-xl font-bold">
                  <span className="gradient-text">Production Ready</span>
                </h2>
              </div>
              <div className="glass-card p-6">
                <p className="mb-4 text-muted">
                  Learn how to deploy databases at any scale — from startup MVPs to
                  enterprise systems handling millions of requests.
                </p>
                <ul className="mb-6 space-y-2 text-sm text-muted">
                  <li className="flex gap-2">
                    <span className="text-accent-cyan">→</span> Edge cases and failure modes
                  </li>
                  <li className="flex gap-2">
                    <span className="text-accent-cyan">→</span> Cost-effective architecture patterns
                  </li>
                  <li className="flex gap-2">
                    <span className="text-accent-cyan">→</span> Scaling strategies for small &amp; large systems
                  </li>
                  <li className="flex gap-2">
                    <span className="text-accent-cyan">→</span> Disaster recovery and backup strategies
                  </li>
                </ul>
                <Link
                  href="/production"
                  className="inline-flex items-center gap-2 text-sm font-medium text-accent-cyan hover:underline"
                >
                  Explore production guides <ArrowRight className="h-4 w-4" />
                </Link>
              </div>
            </div>
          </div>
        </div>
      </section>
    </div>
  );
}
