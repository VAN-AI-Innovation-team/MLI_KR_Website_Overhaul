import { createClient } from "@libsql/client";

// Only the local development server and integration tests may use files.
export function connect(env) {
  const url = env.TURSO_DATABASE_URL;
  const authToken = env.TURSO_AUTH_TOKEN;
  if (!env.VERCEL && env.NODE_ENV !== "production" && url?.startsWith("file:")) {
    return createClient({ url });
  }
  if (!url?.startsWith("libsql://") || !authToken) throw new Error("Database unavailable");
  return createClient({ url, authToken });
}

// Minimal D1 interface used by backend/src/intake*.js. A batch is one libSQL
// transaction, including conditional updates and their associated audit entries.
export function operations(client) {
  return {
    prepare(sql) {
      return {
        sql, args: [],
        bind(...args) { this.args = args; return this; },
        async first() { return (await client.execute({ sql, args: this.args })).rows[0] ?? null; },
        async all() { return { results: (await client.execute({ sql, args: this.args })).rows }; },
      };
    },
    async batch(statements) {
      const results = await client.batch(statements.map(({ sql, args }) => ({ sql, args })), "write");
      return results.map(({ rows }) => ({ results: rows }));
    },
  };
}
