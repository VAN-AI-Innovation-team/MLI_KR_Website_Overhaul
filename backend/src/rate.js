import { HttpError, sha256 } from './http.js';

export async function reserveAttempts(db, keys, limit, seconds, now) {
  const hashes = await Promise.all(keys.map(key => sha256(key)));
  const results = await db.batch(hashes.map(hash => db.prepare(`
    INSERT INTO auth_rate_limits (key_hash, attempts, reset_at) VALUES (?, 1, ?)
    ON CONFLICT(key_hash) DO UPDATE SET
      attempts = CASE WHEN reset_at <= ? THEN 1 ELSE attempts + 1 END,
      reset_at = CASE WHEN reset_at <= ? THEN ?
        WHEN attempts + 1 >= ? THEN MAX(reset_at, ?) ELSE reset_at END
    WHERE reset_at <= ? OR attempts < ?
    RETURNING attempts, reset_at
  `).bind(hash, now + seconds, now, now, now + seconds, limit, now + seconds, now, limit)));
  if (results.some(result => result.results.length === 0)) {
    throw new HttpError(429, 'TOO_MANY_ATTEMPTS', { 'Retry-After': String(seconds) });
  }
  return hashes;
}
