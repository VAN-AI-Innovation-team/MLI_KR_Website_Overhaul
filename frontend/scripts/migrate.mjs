import { readFileSync } from "node:fs";
import { pathToFileURL } from "node:url";
import { connect } from "../server/db.js";

export async function migrate(db, environment) {
  if (!["development", "preview", "production"].includes(environment)) throw new Error("Choose an environment");
  await db.execute("CREATE TABLE IF NOT EXISTS mli_deployment (id INTEGER PRIMARY KEY CHECK (id = 1), environment TEXT NOT NULL)");
  await db.execute({ sql: "INSERT OR IGNORE INTO mli_deployment VALUES (1, ?)", args: [environment] });
  if ((await db.execute("SELECT environment FROM mli_deployment")).rows[0]?.environment !== environment) {
    throw new Error("Wrong database environment");
  }
  const ops = "../../backend/migrations/ops/";
  const migrations = ["../server/identity.sql", ops + "0002_intake.sql",
    ops + "0006_intake_protection.sql", ops + "0009_intake_management.sql", "../server/intake-owner.sql"];
  await db.execute("CREATE TABLE IF NOT EXISTS mli_migrations (name TEXT PRIMARY KEY NOT NULL)");
  for (const name of migrations) {
    if ((await db.execute({ sql: "SELECT 1 FROM mli_migrations WHERE name = ?", args: [name] })).rows.length) continue;
    const sql = readFileSync(new URL(name, import.meta.url), "utf8");
    const tx = await db.transaction("write");
    try {
      await tx.executeMultiple(sql);
      await tx.execute({ sql: "INSERT INTO mli_migrations(name) VALUES (?)", args: [name] });
      await tx.commit();
    } finally {
      tx.close();
    }
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    const target = process.argv[2];
    if (!["preview", "production"].includes(target) ||
        !process.env.TURSO_DATABASE_URL?.startsWith("libsql://mli-korea-" + target + "-")) {
      throw new Error("Unexpected database target");
    }
    const db = connect(process.env);
    await migrate(db, process.argv[2]);
    db.close();
    console.log("MLI database ready.");
  } catch {
    console.error("Migration failed. Check the database configuration, schema and target (preview or production).");
    process.exitCode = 1;
  }
}
