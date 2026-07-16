"use client";

import { useState } from "react";
import { Play, RotateCcw, ChevronDown, Clock, CheckCircle, XCircle } from "lucide-react";
import { playgroundDatasets, sqlTables, mongoCollections } from "@/lib/playground/datasets";
import { executeSql } from "@/lib/playground/sql-engine";
import { executeMongo } from "@/lib/playground/mongo-engine";
import { executeRedis, resetRedisStore } from "@/lib/playground/redis-engine";
import { executeElasticsearch } from "@/lib/playground/elasticsearch-engine";
import type { QueryResult } from "@/lib/playground/sql-engine";

export function QueryPlayground() {
  const [activeEngine, setActiveEngine] = useState(playgroundDatasets[0]);
  const [query, setQuery] = useState(activeEngine.sampleQueries[0].query);
  const [result, setResult] = useState<QueryResult | null>(null);
  const [history, setHistory] = useState<{ query: string; result: QueryResult }[]>([]);

  function switchEngine(dataset: typeof activeEngine) {
    setActiveEngine(dataset);
    setQuery(dataset.sampleQueries[0].query);
    setResult(null);
  }

  function runQuery() {
    let res: QueryResult;
    switch (activeEngine.engine) {
      case "sql":
        res = executeSql(query);
        break;
      case "mongodb":
        res = executeMongo(query);
        break;
      case "redis":
        res = executeRedis(query);
        break;
      case "elasticsearch":
        res = executeElasticsearch(query);
        break;
      default:
        res = { success: false, message: "Unknown engine" };
    }
    setResult(res);
    setHistory((prev) => [{ query, result: res }, ...prev.slice(0, 9)]);
  }

  function handleReset() {
    if (activeEngine.engine === "redis") resetRedisStore();
    setResult(null);
    setQuery(activeEngine.sampleQueries[0].query);
  }

  return (
    <div className="space-y-6">
      {/* Engine tabs */}
      <div className="flex flex-wrap gap-2">
        {playgroundDatasets.map((dataset) => (
          <button
            key={dataset.id}
            onClick={() => switchEngine(dataset)}
            className={`rounded-lg px-4 py-2 text-sm font-medium transition-all ${
              activeEngine.id === dataset.id
                ? "bg-accent-cyan/20 text-accent-cyan neon-border"
                : "border border-card-border bg-card text-muted hover:border-accent-cyan/30 hover:text-foreground"
            }`}
          >
            {dataset.name}
          </button>
        ))}
      </div>

      <p className="text-sm text-muted">{activeEngine.description}</p>

      <div className="grid gap-6 lg:grid-cols-[1fr_280px]">
        <div className="space-y-4">
          {/* Editor */}
          <div className="glass-card overflow-hidden">
            <div className="flex items-center justify-between border-b border-card-border px-4 py-2">
              <span className="text-xs font-medium uppercase tracking-wider text-muted">Query Editor</span>
              <div className="flex gap-2">
                <button
                  onClick={handleReset}
                  className="flex items-center gap-1 rounded-md px-2 py-1 text-xs text-muted hover:bg-accent-cyan/10 hover:text-accent-cyan"
                >
                  <RotateCcw className="h-3 w-3" />
                  Reset
                </button>
                <button
                  onClick={runQuery}
                  className="flex items-center gap-1 rounded-md bg-accent-cyan/20 px-3 py-1 text-xs font-medium text-accent-cyan hover:bg-accent-cyan/30"
                >
                  <Play className="h-3 w-3" />
                  Run
                </button>
              </div>
            </div>
            <textarea
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) {
                  e.preventDefault();
                  runQuery();
                }
              }}
              rows={activeEngine.engine === "elasticsearch" ? 8 : 4}
              className="w-full resize-none bg-transparent p-4 font-mono text-sm text-foreground focus:outline-none"
              spellCheck={false}
            />
            <div className="border-t border-card-border px-4 py-1.5 text-xs text-muted">
              Ctrl+Enter to run
            </div>
          </div>

          {/* Results */}
          {result && (
            <div className="glass-card overflow-hidden">
              <div className="flex items-center justify-between border-b border-card-border px-4 py-2">
                <div className="flex items-center gap-2">
                  {result.success ? (
                    <CheckCircle className="h-4 w-4 text-accent-green" />
                  ) : (
                    <XCircle className="h-4 w-4 text-accent-pink" />
                  )}
                  <span className="text-xs font-medium uppercase tracking-wider text-muted">
                    {result.success ? "Results" : "Error"}
                  </span>
                </div>
                {result.executionTime !== undefined && (
                  <span className="flex items-center gap-1 text-xs text-muted">
                    <Clock className="h-3 w-3" />
                    {result.executionTime.toFixed(2)}ms
                  </span>
                )}
              </div>

              {result.message && !result.rows && (
                <div className="p-4 font-mono text-sm text-accent-cyan">{result.message}</div>
              )}

              {result.rows && result.rows.length > 0 && (
                <div className="overflow-x-auto">
                  <table className="w-full text-sm">
                    <thead>
                      <tr className="border-b border-card-border">
                        {(result.columns ?? Object.keys(result.rows[0])).map((col) => (
                          <th key={col} className="px-4 py-2 text-left text-xs font-medium uppercase text-accent-cyan">
                            {col}
                          </th>
                        ))}
                      </tr>
                    </thead>
                    <tbody>
                      {result.rows.map((row, i) => (
                        <tr key={i} className="border-b border-card-border/50 hover:bg-accent-cyan/5">
                          {(result.columns ?? Object.keys(row)).map((col) => (
                            <td key={col} className="px-4 py-2 font-mono text-xs text-muted">
                              {formatCell(row[col])}
                            </td>
                          ))}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}

              {result.rows && result.rows.length === 0 && (
                <div className="p-4 text-sm text-muted">No results returned.</div>
              )}
            </div>
          )}
        </div>

        {/* Sidebar */}
        <div className="space-y-4">
          <div className="glass-card p-4">
            <h4 className="mb-3 text-xs font-semibold uppercase tracking-wider text-muted">
              Sample Queries
            </h4>
            <div className="space-y-1">
              {activeEngine.sampleQueries.map((sample) => (
                <button
                  key={sample.label}
                  onClick={() => setQuery(sample.query)}
                  className="w-full rounded-lg px-3 py-2 text-left text-xs text-muted transition-colors hover:bg-accent-cyan/10 hover:text-accent-cyan"
                >
                  {sample.label}
                </button>
              ))}
            </div>
          </div>

          <SchemaPanel engine={activeEngine.engine} />

          {history.length > 0 && (
            <div className="glass-card p-4">
              <h4 className="mb-3 text-xs font-semibold uppercase tracking-wider text-muted">
                History
              </h4>
              <div className="space-y-2">
                {history.slice(0, 5).map((item, i) => (
                  <button
                    key={i}
                    onClick={() => {
                      setQuery(item.query);
                      setResult(item.result);
                    }}
                    className="w-full truncate rounded px-2 py-1 text-left font-mono text-xs text-muted hover:bg-accent-cyan/10 hover:text-accent-cyan"
                  >
                    {item.result.success ? "✓" : "✗"} {item.query.slice(0, 40)}
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

function SchemaPanel({ engine }: { engine: string }) {
  const [open, setOpen] = useState(true);

  return (
    <div className="glass-card p-4">
      <button
        onClick={() => setOpen(!open)}
        className="flex w-full items-center justify-between text-xs font-semibold uppercase tracking-wider text-muted"
      >
        Schema
        <ChevronDown className={`h-4 w-4 transition-transform ${open ? "rotate-180" : ""}`} />
      </button>
      {open && (
        <div className="mt-3 space-y-3 font-mono text-xs text-muted">
          {engine === "sql" &&
            Object.entries(sqlTables).map(([table, rows]) => (
              <div key={table}>
                <div className="font-medium text-accent-cyan">{table}</div>
                <div className="ml-2 text-muted/70">
                  {rows.length > 0 && Object.keys(rows[0]).join(", ")}
                </div>
              </div>
            ))}
          {engine === "mongodb" &&
            Object.entries(mongoCollections).map(([col, docs]) => (
              <div key={col}>
                <div className="font-medium text-accent-green">{col}</div>
                <div className="ml-2 text-muted/70">
                  {docs.length > 0 && Object.keys(docs[0]).join(", ")}
                </div>
              </div>
            ))}
          {engine === "redis" && (
            <div className="text-muted/70">
              Keys: session:*, counter:*, cache:*, leaderboard:*, rate_limit:*
            </div>
          )}
          {engine === "elasticsearch" && (
            <div>
              <div className="font-medium text-orange-400">articles</div>
              <div className="ml-2 text-muted/70">_id, title, body, category, views</div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

function formatCell(value: unknown): string {
  if (value === null || value === undefined) return "NULL";
  if (typeof value === "boolean") return value ? "true" : "false";
  if (Array.isArray(value)) return JSON.stringify(value);
  if (typeof value === "object") return JSON.stringify(value);
  return String(value);
}
