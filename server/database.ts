import postgres from "postgres";
import { AsyncLocalStorage } from "node:async_hooks";
import type { DatabaseSync } from "node:sqlite";
import { configuration } from "./assets.ts";

let pool: postgres.Sql | undefined;
const requestPool = new AsyncLocalStorage<{ sql?: postgres.Sql }>();
// A suspended serverless instance may retain dead pooler sockets. Never share
// these connections across founder requests, including concurrent requests.
export async function forRequest<T>(handle: () => Promise<T>) {
  const scope: { sql?: postgres.Sql } = {};
  try {
    return await requestPool.run(scope, handle);
  } finally {
    await scope.sql?.end({ timeout: 1 }).catch(() => {});
  }
}
export function connection() {
  const scope = requestPool.getStore();
  if (scope) return (scope.sql ??= createPool(1));
  return (pool ??= createPool(3));
}
function createPool(max: number) {
  const url = configuration().DATABASE_URL;
  if (!url) throw Error("DATABASE_URL required");
  return postgres(url, {
    prepare: false,
    ssl: "require",
    max,
    // Retire stale pooler sockets after laptop sleep and limit queued polling.
    idle_timeout: 15,
    max_lifetime: 60,
    queue_timeout: 10,
    max_pipeline: 1,
    keep_alive: 10,
    connect_timeout: 12,
    query_timeout: 15,
    cancel_timeout: 5,
  });
}
type Value = string | number | null | Uint8Array | bigint;
type Row = Record<string, Value>;
const tx = new AsyncLocalStorage<postgres.TransactionSql>();
export async function database(path?: string) {
  // Explicit test fixtures never connect to the real Supabase project.
  if (path) {
    const { DatabaseSync } = await import("node:sqlite");
    return new Store(new DatabaseSync(path, { timeout: 3000 }));
  }
  return new Store();
}
export class Store {
  local?: DatabaseSync;
  private queue = Promise.resolve();
  constructor(local?: DatabaseSync) {
    if (local) this.local = local;
  }
  fixture(ddl: string) {
    this.local?.exec(ddl);
  }
  close() {
    this.local?.close();
  }
  async atomic<T>(fn: () => Promise<T>): Promise<T> {
    if (this.local) {
      const previous = this.queue;
      let unlock = () => {};
      this.queue = new Promise<void>((done) => {
        unlock = done;
      });
      await previous;
      this.local.exec("BEGIN IMMEDIATE");
      try {
        const result = await fn();
        this.local.exec("COMMIT");
        return result;
      } catch (e) {
        this.local.exec("ROLLBACK");
        throw e;
      } finally {
        unlock();
      }
    }
    const parent = tx.getStore();
    if (parent)
      return (
        await parent.savepoint(async (sql) => ({
          value: await tx.run(sql, fn),
        }))
      ).value;
    const result = await connection().begin(async (sql) => ({
      value: await tx.run(sql, fn),
    }));
    return result.value;
  }
  async exec(text: string) {
    if (this.local) {
      this.local.exec(text);
      return;
    }
    for (const part of text.split(";").filter((s) => s.trim()))
      await (tx.getStore() ?? connection()).unsafe(part);
  }
  prepare(text: string) {
    const fixture = this.local?.prepare(text.replaceAll("slopskits.", ""));
    let i = 0;
    const query = text.replaceAll("?", () => "$" + ++i);
    async function read(values: Value[]) {
      const result = await (tx.getStore() ?? connection()).unsafe<Row[]>(
        query,
        values.map((v) => (typeof v === "bigint" ? Number(v) : v)),
      );
      for (const row of result)
        for (const col of result.columns ?? []) {
          if ([20, 1700].includes(col.type) && row[col.name] != null)
            row[col.name] = Number(row[col.name]);
        }
      return result;
    }
    return {
      async all(...values: Value[]): Promise<Row[]> {
        return fixture ? fixture.all(...values) : read(values);
      },
      async get(...values: Value[]): Promise<Row | undefined> {
        return fixture ? fixture.get(...values) : (await read(values))[0];
      },
      async run(...values: Value[]) {
        if (fixture) {
          if (/RETURNING id$/i.test(text))
            return {
              lastInsertRowid: Number(fixture.get(...values)?.id),
              changes: 1,
            };
          return fixture.run(...values);
        }
        const rows = await read(values);
        return { changes: rows.count, lastInsertRowid: Number(rows[0]?.id) };
      },
    };
  }
}
