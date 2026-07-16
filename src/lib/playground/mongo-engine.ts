import { mongoCollections } from "./datasets";
import type { QueryResult } from "./sql-engine";

export function executeMongo(query: string): QueryResult {
  const start = performance.now();

  try {
    const findMatch = query.match(/db\.(\w+)\.find\(([\s\S]*)\)/);
    if (!findMatch) {
      return {
        success: false,
        message: 'Use format: db.collection.find({ filter }) — e.g. db.users.find({ score: { $gt: 500 } })',
      };
    }

    const [, collectionName, filterStr] = findMatch;
    const collection = mongoCollections[collectionName.toLowerCase()];

    if (!collection) {
      return {
        success: false,
        message: `Collection '${collectionName}' not found. Available: ${Object.keys(mongoCollections).join(", ")}`,
      };
    }

    let filter: Record<string, unknown> = {};
    if (filterStr.trim() !== "{}") {
      filter = parseMongoFilter(filterStr);
    }

    const rows = collection.filter((doc) => matchesFilter(doc, filter));
    const columns = rows.length > 0 ? Object.keys(rows[0]) : [];

    return {
      success: true,
      rows,
      columns,
      message: `Found ${rows.length} document(s)`,
      executionTime: performance.now() - start,
    };
  } catch (err) {
    return { success: false, message: `Parse error: ${err instanceof Error ? err.message : "Invalid filter JSON"}` };
  }
}

function parseMongoFilter(filterStr: string): Record<string, unknown> {
  // Simple parser for common patterns
  const filter: Record<string, unknown> = {};

  // { field: "value" }
  const simpleMatch = filterStr.match(/(\w+)\s*:\s*"([^"]+)"/);
  if (simpleMatch) {
    filter[simpleMatch[1]] = simpleMatch[2];
    return filter;
  }

  // { field: true/false }
  const boolMatch = filterStr.match(/(\w+)\s*:\s*(true|false)/);
  if (boolMatch) {
    filter[boolMatch[1]] = boolMatch[2] === "true";
    return filter;
  }

  // { field: { $gt: number } }
  const gtMatch = filterStr.match(/(\w+)\s*:\s*\{\s*\$gt\s*:\s*(\d+(?:\.\d+)?)\s*\}/);
  if (gtMatch) {
    filter[gtMatch[1]] = { $gt: Number(gtMatch[2]) };
    return filter;
  }

  // { field: { $lt: number } }
  const ltMatch = filterStr.match(/(\w+)\s*:\s*\{\s*\$lt\s*:\s*(\d+(?:\.\d+)?)\s*\}/);
  if (ltMatch) {
    filter[ltMatch[1]] = { $lt: Number(ltMatch[2]) };
    return filter;
  }

  try {
    return JSON.parse(filterStr.replace(/'/g, '"').replace(/(\w+):/g, '"$1":'));
  } catch {
    return filter;
  }
}

function matchesFilter(doc: Record<string, unknown>, filter: Record<string, unknown>): boolean {
  for (const [key, condition] of Object.entries(filter)) {
    const value = doc[key];

    if (typeof condition === "object" && condition !== null) {
      const ops = condition as Record<string, unknown>;
      if ("$gt" in ops && !(Number(value) > Number(ops.$gt))) return false;
      if ("$lt" in ops && !(Number(value) < Number(ops.$lt))) return false;
      if ("$gte" in ops && !(Number(value) >= Number(ops.$gte))) return false;
      if ("$lte" in ops && !(Number(value) <= Number(ops.$lte))) return false;
    } else if (Array.isArray(value)) {
      if (!value.includes(condition)) return false;
    } else if (value !== condition) {
      return false;
    }
  }
  return true;
}
