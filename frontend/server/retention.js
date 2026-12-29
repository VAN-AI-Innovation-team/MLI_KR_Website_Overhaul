import { HttpError, json, readJson } from "../../backend/src/http.js";
import { onlyFields } from "../../backend/src/intake.js";

export const intake = { privacyVersion: "intake-v2", retentionDays: 90 };
const period = intake.retentionDays * 86400;

export async function dueIntake(db, now) {
  const rows = await db.prepare(`
    SELECT 'consultations' AS kind, id, receipt_number AS receiptNumber,
      created_at AS createdAt, retention_until AS retentionUntil
    FROM consultations WHERE retention_until <= ? AND created_at <= ?
    UNION ALL
    SELECT 'inquiries', id, receipt_number, created_at, retention_until
    FROM inquiries WHERE retention_until <= ? AND created_at <= ?
    ORDER BY retentionUntil, id LIMIT 21`).bind(now, now - period, now, now - period).all();
  return json({ items: rows.results.slice(0, 20), more: rows.results.length > 20 });
}

// Only the explicit, CSRF-checked action on one reviewed record reaches here.
// Recheck authority, deadline, receipt and version in the conditional write.
export async function disposeIntake(request, client, kind, id, staff, actor, now) {
  const body = await readJson(request, 1024);
  onlyFields(body, ["receiptNumber", "version", "confirmed"]);
  if (body.confirmed !== true || typeof body.receiptNumber !== "string" || !Number.isSafeInteger(body.version)) {
    throw new HttpError(400, "INVALID_INPUT");
  }
  const consultation = kind === "consultations";
  const target = consultation ? "consultation" : "inquiry";
  const table = consultation ? "consultations" : "inquiries";
  const tx = await client.transaction("write");
  try {
    const result = await tx.execute({
      sql: `DELETE FROM ${table} WHERE id=? AND version=? AND receipt_number=?
        AND retention_until <= ? AND created_at <= ?
        AND EXISTS (${staff.sql} AND m.user_id=?)`,
      args: [id, body.version, body.receiptNumber, now, now - period, ...staff.args, actor],
    });
    if (result.rowsAffected !== 1) throw new HttpError(409, "DISPOSAL_CONFLICT");
    await tx.execute({
      sql: "DELETE FROM audit_events WHERE target_type=? AND target_id=?",
      args: [target, id],
    });
    await tx.execute({
      sql: `INSERT INTO audit_events
        (id, actor_user_id, actor_kind, action, target_type, target_id, request_id, created_at)
        VALUES (?, ?, 'user', 'intake.disposed', ?, ?, ?, ?)`,
      args: [crypto.randomUUID(), actor, target, crypto.randomUUID(), crypto.randomUUID(), now],
    });
    await tx.commit();
    return json({ disposed: true });
  } finally {
    tx.close();
  }
}
