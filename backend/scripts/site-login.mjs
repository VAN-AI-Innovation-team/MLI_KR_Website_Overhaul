// Loopback website only. No password verifier or signing key is bundled into the Worker.
import { randomBytes, scrypt, timingSafeEqual } from 'node:crypto';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { promisify } from 'node:util';
import { json } from 'node:stream/consumers';

const folder = join(process.env.LOCALAPPDATA || join(homedir(), '.local', 'share'), 'MLI-website');
const file = join(folder, 'member-v1.json');
const derive = promisify(scrypt);
const options = { N: 2 ** 17, r: 8, p: 1, maxmem: 192 * 1024 * 1024 };

function valid(username, password) {
  return typeof username === 'string' && username.trim().length > 0 && username.length <= 64 &&
    typeof password === 'string' && password.length > 0 && password.length <= 128;
}

function digest(username, password, salt) {
  return derive(JSON.stringify([username, password]), Buffer.from(salt, 'hex'), 32, options);
}

export async function memberRecord(username, password) {
  if (!valid(username, password) || username === 'admin') throw new Error('Invalid member credentials');
  const salt = randomBytes(16).toString('hex');
  const hash = (await digest(username, password, salt)).toString('hex');
  return { salt, hash };
}

export async function loadMember() {
  try {
    const record = JSON.parse(await readFile(file, 'utf8'));
    if (!/^[0-9a-f]{32}$/.test(record.salt) || !/^[0-9a-f]{64}$/.test(record.hash)) {
      throw new Error('Invalid member configuration');
    }
    return record;
  } catch (error) {
    if (error.code !== 'ENOENT') throw error;
    console.warn('Member sign-in disabled. Configure using scripts/site-login.mjs.');
    return null;
  }
}

// One local member and one independent, randomly provisioned operator.
// All unknown member IDs share the same attempt budget, including concurrent requests.
export async function createSiteLogin(member, operatorPassword, now = Date.now) {
  const operatorSalt = randomBytes(16).toString('hex');
  const operator = { salt: operatorSalt, hash: (await digest('admin', operatorPassword, operatorSalt)).toString('hex') };
  const fallback = { salt: randomBytes(16).toString('hex'), hash: randomBytes(32).toString('hex') };
  const account = record => ({ record, failures: [], busy: false, blockedUntil: 0 });
  const members = account(member ?? fallback);
  const operators = account(operator);
  return async ({ username, password }) => {
    const isAdmin = username === 'admin';
    const state = isAdmin ? operators : members;
    const remaining = state.blockedUntil - now();
    if (state.busy || remaining > 0) return { retry: Math.max(1, Math.ceil(remaining / 1000)) };
    if (!valid(username, password)) return {};
    state.busy = true;
    try {
      const value = await digest(username, password, state.record.salt);
      if (timingSafeEqual(value, Buffer.from(state.record.hash, 'hex')) && (isAdmin || member)) {
        state.failures = [];
        return { key: isAdmin ? 'operator' : 'member' };
      }
      const time = now();
      state.failures = state.failures.filter(t => t > time - 15 * 60_000);
      state.failures.push(time);
      if (state.failures.length >= 5) {
        state.blockedUntil = time + 60_000;
        state.failures = [];
        return { retry: 60 };
      }
      return {};
    } finally {
      state.busy = false;
    }
  };
}

// Read a JSON object on stdin so the secret need not appear in arguments or output.
if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  const { username, password } = await json(process.stdin);
  const record = await memberRecord(username, password);
  await mkdir(folder, { mode: 0o700, recursive: true });
  await writeFile(file, JSON.stringify(record), { mode: 0o600, flag: 'wx' });
  console.log('Member login configured.');
}
