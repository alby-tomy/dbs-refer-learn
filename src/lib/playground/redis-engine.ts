import { redisStore } from "./datasets";
import type { QueryResult } from "./sql-engine";

const mutableStore: Record<string, string> = { ...redisStore };

export function executeRedis(query: string): QueryResult {
  const start = performance.now();
  const parts = query.trim().split(/\s+/);
  const command = parts[0]?.toUpperCase();

  try {
    switch (command) {
      case "GET": {
        const key = parts[1];
        if (!key) return { success: false, message: "Usage: GET key" };
        const value = mutableStore[key];
        if (value === undefined) {
          return { success: true, rows: [{ key, value: "(nil)" }], columns: ["key", "value"], message: "(nil)", executionTime: performance.now() - start };
        }
        return { success: true, rows: [{ key, value }], columns: ["key", "value"], executionTime: performance.now() - start };
      }

      case "SET": {
        const key = parts[1];
        const value = parts.slice(2).join(" ").replace(/^["']|["']$/g, "");
        if (!key) return { success: false, message: 'Usage: SET key "value"' };
        mutableStore[key] = value;
        return { success: true, message: "OK", rows: [{ key, value }], columns: ["key", "value"], executionTime: performance.now() - start };
      }

      case "DEL": {
        const key = parts[1];
        if (!key) return { success: false, message: "Usage: DEL key" };
        const existed = key in mutableStore;
        delete mutableStore[key];
        return { success: true, message: existed ? "1" : "0", executionTime: performance.now() - start };
      }

      case "EXISTS": {
        const key = parts[1];
        if (!key) return { success: false, message: "Usage: EXISTS key" };
        const exists = key in mutableStore;
        return { success: true, message: exists ? "1" : "0", rows: [{ key, exists }], columns: ["key", "exists"], executionTime: performance.now() - start };
      }

      case "KEYS": {
        const pattern = parts[1] ?? "*";
        let keys = Object.keys(mutableStore);
        if (pattern !== "*") {
          const regex = new RegExp("^" + pattern.replace(/\*/g, ".*") + "$");
          keys = keys.filter((k) => regex.test(k));
        }
        return {
          success: true,
          rows: keys.map((k) => ({ key: k, type: "string" })),
          columns: ["key", "type"],
          message: `${keys.length} key(s) found`,
          executionTime: performance.now() - start,
        };
      }

      case "INCR": {
        const key = parts[1];
        if (!key) return { success: false, message: "Usage: INCR key" };
        const current = parseInt(mutableStore[key] ?? "0", 10);
        mutableStore[key] = String(current + 1);
        return { success: true, message: mutableStore[key], rows: [{ key, value: mutableStore[key] }], columns: ["key", "value"], executionTime: performance.now() - start };
      }

      case "TTL": {
        const key = parts[1];
        return { success: true, message: key in mutableStore ? "-1 (no expiry set in sandbox)" : "-2 (key does not exist)", executionTime: performance.now() - start };
      }

      case "TYPE": {
        const key = parts[1];
        if (!key) return { success: false, message: "Usage: TYPE key" };
        return { success: true, message: key in mutableStore ? "string" : "none", executionTime: performance.now() - start };
      }

      default:
        return {
          success: false,
          message: `Unknown command '${command}'. Supported: GET, SET, DEL, EXISTS, KEYS, INCR, TTL, TYPE`,
        };
    }
  } catch (err) {
    return { success: false, message: `Error: ${err instanceof Error ? err.message : "Unknown error"}` };
  }
}

export function resetRedisStore(): void {
  Object.keys(mutableStore).forEach((k) => delete mutableStore[k]);
  Object.assign(mutableStore, redisStore);
}
