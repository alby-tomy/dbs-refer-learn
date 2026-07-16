import { sqlTables } from "./datasets";

export interface QueryResult {
  success: boolean;
  rows?: Record<string, unknown>[];
  columns?: string[];
  message?: string;
  executionTime?: number;
}

function parseWhereClause(
  whereStr: string,
  row: Record<string, unknown>
): boolean {
  const trimmed = whereStr.trim();

  // field = value
  const eqMatch = trimmed.match(/^(\w+)\s*=\s*(.+)$/i);
  if (eqMatch) {
    const field = eqMatch[1].toLowerCase();
    let value: unknown = eqMatch[2].trim().replace(/^['"]|['"]$/g, "");
    const rowVal = row[field] ?? row[Object.keys(row).find((k) => k.toLowerCase() === field) ?? ""];
    if (value === "true") value = true;
    if (value === "false") value = false;
    if (!isNaN(Number(value)) && value !== "") value = Number(value);
    return rowVal === value;
  }

  // field > value
  const gtMatch = trimmed.match(/^(\w+)\s*>\s*(.+)$/i);
  if (gtMatch) {
    const field = gtMatch[1].toLowerCase();
    const value = Number(gtMatch[2].trim());
    const rowVal = Number(row[field] ?? row[Object.keys(row).find((k) => k.toLowerCase() === field) ?? ""]);
    return rowVal > value;
  }

  // field < value
  const ltMatch = trimmed.match(/^(\w+)\s*<\s*(.+)$/i);
  if (ltMatch) {
    const field = ltMatch[1].toLowerCase();
    const value = Number(ltMatch[2].trim());
    const rowVal = Number(row[field] ?? row[Object.keys(row).find((k) => k.toLowerCase() === field) ?? ""]);
    return rowVal < value;
  }

  return true;
}

function getFieldValue(row: Record<string, unknown>, field: string): unknown {
  const key = Object.keys(row).find((k) => k.toLowerCase() === field.toLowerCase());
  return key ? row[key] : undefined;
}

export function executeSql(query: string): QueryResult {
  const start = performance.now();
  const normalized = query.trim().replace(/\s+/g, " ");

  try {
    // SELECT ... FROM table [WHERE ...] [GROUP BY ...]
    const selectMatch = normalized.match(
      /^SELECT\s+(.+?)\s+FROM\s+(\w+)(?:\s+WHERE\s+(.+?))?(?:\s+GROUP\s+BY\s+(\w+))?$/i
    );

    if (selectMatch) {
      const [, selectClause, tableName, whereClause, groupByField] = selectMatch;
      const table = sqlTables[tableName.toLowerCase()];

      if (!table) {
        return { success: false, message: `Table '${tableName}' not found. Available: ${Object.keys(sqlTables).join(", ")}` };
      }

      let rows = [...table];

      if (whereClause) {
        rows = rows.filter((row) => parseWhereClause(whereClause, row));
      }

      // GROUP BY with COUNT
      if (groupByField && /COUNT\s*\(\s*\*\s*\)/i.test(selectClause)) {
        const groups: Record<string, number> = {};
        for (const row of rows) {
          const key = String(getFieldValue(row, groupByField) ?? "null");
          groups[key] = (groups[key] ?? 0) + 1;
        }
        const resultRows = Object.entries(groups).map(([key, count]) => ({
          [groupByField.toLowerCase()]: key,
          count,
        }));
        return {
          success: true,
          rows: resultRows,
          columns: [groupByField.toLowerCase(), "count"],
          executionTime: performance.now() - start,
        };
      }

      // Column selection
      if (selectClause.trim() === "*") {
        const columns = rows.length > 0 ? Object.keys(rows[0]) : [];
        return { success: true, rows, columns, executionTime: performance.now() - start };
      }

      const fields = selectClause.split(",").map((f) => f.trim().replace(/^(\w+)\.\w+$/, "$1").split(".").pop()!);
      const resultRows = rows.map((row) => {
        const result: Record<string, unknown> = {};
        for (const field of fields) {
          const val = getFieldValue(row, field);
          if (val !== undefined) result[field.toLowerCase()] = val;
        }
        return result;
      });

      return {
        success: true,
        rows: resultRows,
        columns: fields.map((f) => f.toLowerCase()),
        executionTime: performance.now() - start,
      };
    }

    // JOIN query (simplified)
    const joinMatch = normalized.match(
      /^SELECT\s+(.+?)\s+FROM\s+(\w+)\s+(\w+)\s+JOIN\s+(\w+)\s+(\w+)\s+ON\s+(\w+)\.(\w+)\s*=\s*(\w+)\.(\w+)$/i
    );

    if (joinMatch) {
      const [, selectClause, table1, alias1, table2, alias2, , joinField1, , joinField2] = joinMatch;
      const t1 = sqlTables[table1.toLowerCase()];
      const t2 = sqlTables[table2.toLowerCase()];

      if (!t1 || !t2) {
        return { success: false, message: "One or both tables not found for JOIN." };
      }

      const fields = selectClause.split(",").map((f) => f.trim());
      const resultRows: Record<string, unknown>[] = [];

      for (const r1 of t1) {
        for (const r2 of t2) {
          const v1 = getFieldValue(r1, joinField1);
          const v2 = getFieldValue(r2, joinField2);
          if (v1 === v2) {
            const combined = { ...prefixKeys(r1, alias1), ...prefixKeys(r2, alias2) };
            const result: Record<string, unknown> = {};
            for (const field of fields) {
              const parts = field.split(".");
              const key = parts.length > 1 ? `${parts[0]}.${parts[1]}` : field;
              const plainKey = parts[parts.length - 1].toLowerCase();
              const aliasKey = parts.length > 1 ? `${parts[0].toLowerCase()}_${parts[1].toLowerCase()}` : plainKey;
              result[plainKey] = combined[aliasKey] ?? combined[plainKey] ?? getFieldValue(r1, plainKey) ?? getFieldValue(r2, plainKey);
            }
            resultRows.push(result);
          }
        }
      }

      const columns = resultRows.length > 0 ? Object.keys(resultRows[0]) : [];
      return { success: true, rows: resultRows, columns, executionTime: performance.now() - start };
    }

    return {
      success: false,
      message: "Unsupported query. Try: SELECT * FROM users | SELECT name, email FROM users WHERE active = true | SELECT * FROM orders WHERE amount > 100",
    };
  } catch (err) {
    return { success: false, message: `Error: ${err instanceof Error ? err.message : "Unknown error"}` };
  }
}

function prefixKeys(row: Record<string, unknown>, alias: string): Record<string, unknown> {
  const result: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(row)) {
    result[`${alias.toLowerCase()}_${key.toLowerCase()}`] = value;
    result[key.toLowerCase()] = value;
  }
  return result;
}
