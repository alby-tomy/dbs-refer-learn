import { QueryPlayground } from "@/components/playground/QueryPlayground";

export const metadata = {
  title: "Query Playground — DBS Refer Learn",
  description: "Interactive query playground for SQL, MongoDB, Redis, and Elasticsearch.",
};

export default function PlaygroundPage() {
  return (
    <div className="mx-auto max-w-7xl px-4 py-12 sm:px-6">
      <div className="mb-10">
        <h1 className="text-3xl font-bold sm:text-4xl">
          Query <span className="gradient-text">Playground</span>
        </h1>
        <p className="mt-3 max-w-2xl text-muted">
          Practice database queries in a safe sandbox environment. Run SQL, MongoDB, Redis,
          and Elasticsearch queries against sample datasets — no setup required.
        </p>
      </div>
      <QueryPlayground />
    </div>
  );
}
