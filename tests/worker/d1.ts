// A stand-in for D1 on real SQLite with the real migrations, so the real SQL runs in tests.
// It copies D1's prepare/bind/first/all/run/batch shape. A batch is one transaction.
import { readFileSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";

export function makeD1() {
  const sqlite = new DatabaseSync(":memory:");
  for (const file of ["0001_cards.sql", "0002_leads_counts.sql"]) {
    sqlite.exec(readFileSync(`migrations/${file}`, "utf8"));
  }

  const plain = <T>(row: unknown) => (row ? ({ ...(row as object) } as T) : null);

  class Statement {
    constructor(
      readonly sql: string,
      readonly args: unknown[] = [],
    ) {}
    bind(...args: unknown[]) {
      return new Statement(this.sql, args);
    }
    // Synchronous cores, so a batch cannot be interleaved with another request.
    runSync() {
      const info = sqlite.prepare(this.sql).run(...(this.args as never[]));
      return { success: true, meta: { changes: Number(info.changes) } };
    }
    async first<T>() {
      return plain<T>(sqlite.prepare(this.sql).get(...(this.args as never[])));
    }
    async all<T>() {
      return { results: sqlite.prepare(this.sql).all(...(this.args as never[])).map((r) => plain<T>(r)) };
    }
    async run() {
      return this.runSync();
    }
  }

  const db = {
    prepare: (sql: string) => new Statement(sql),
    batch: async (statements: Statement[]) => {
      sqlite.exec("BEGIN");
      try {
        const results = statements.map((s) => s.runSync());
        sqlite.exec("COMMIT");
        return results;
      } catch (error) {
        sqlite.exec("ROLLBACK");
        throw error;
      }
    },
  } as unknown as D1Database;

  return { db, sqlite };
}
