import { elasticsearchDocs } from "./datasets";
import type { QueryResult } from "./sql-engine";

export function executeElasticsearch(query: string): QueryResult {
  const start = performance.now();

  try {
    const bodyMatch = query.match(/\{[\s\S]*\}/);
    if (!bodyMatch) {
      return { success: false, message: 'Include a JSON query body, e.g. { "query": { "match_all": {} } }' };
    }

    const body = JSON.parse(bodyMatch[0]);
    let rows = [...elasticsearchDocs];

    if (body.query) {
      rows = filterByQuery(rows, body.query);
    }

    return {
      success: true,
      rows,
      columns: rows.length > 0 ? Object.keys(rows[0]) : [],
      message: `Found ${rows.length} hit(s)`,
      executionTime: performance.now() - start,
    };
  } catch (err) {
    return { success: false, message: `Parse error: ${err instanceof Error ? err.message : "Invalid JSON"}` };
  }
}

function filterByQuery(
  docs: Record<string, unknown>[],
  query: Record<string, unknown>
): Record<string, unknown>[] {
  if ("match_all" in query) return docs;

  if ("match" in query) {
    const match = query.match as Record<string, string>;
    const [field, term] = Object.entries(match)[0];
    return docs.filter((doc) =>
      String(doc[field] ?? "").toLowerCase().includes(term.toLowerCase())
    );
  }

  if ("term" in query) {
    const term = query.term as Record<string, string>;
    const [field, value] = Object.entries(term)[0];
    return docs.filter((doc) => doc[field] === value);
  }

  if ("range" in query) {
    const range = query.range as Record<string, Record<string, number>>;
    const [field, ops] = Object.entries(range)[0];
    return docs.filter((doc) => {
      const val = Number(doc[field]);
      if ("gte" in ops && val < ops.gte) return false;
      if ("gt" in ops && val <= ops.gt) return false;
      if ("lte" in ops && val > ops.lte) return false;
      if ("lt" in ops && val >= ops.lt) return false;
      return true;
    });
  }

  if ("bool" in query) {
    const bool = query.bool as Record<string, unknown[]>;
    let result = docs;
    if (bool.must) {
      for (const clause of bool.must as Record<string, unknown>[]) {
        result = filterByQuery(result, clause);
      }
    }
    return result;
  }

  return docs;
}
