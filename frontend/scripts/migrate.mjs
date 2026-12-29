import { readFileSync } from "node:fs";
import { pathToFileURL } from "node:url";
import { connect } from "../server/db.js";

export async function migrate(db) {
  const ops = "../../backend/migrations/ops/";
  const migrations = ["../server/identity.sql", ops + "0002_intake.sql",
    ops + "0006_intake_protection.sql", ops + "0009_intake_management.sql"];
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
    const db = connect(process.env);
    await migrate(db);
    db.close();
    console.log("MLI database ready.");
  } catch {
    console.error("Migration failed. Check the database configuration and schema.");
    process.exitCode = 1;
  }
}
