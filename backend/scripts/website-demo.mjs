import { rmSync } from 'node:fs';
import { lstat, mkdtemp, writeFile } from 'node:fs/promises';
import { execFile } from 'node:child_process';
import { tmpdir } from 'node:os';
import { extname, join } from 'node:path';
import { sitePage } from '../../frontend/src/site/routes.js';
import { startDemoServer } from './demo.mjs';
import { createSiteLogin, loadMember } from './site-login.mjs';
import { pathToFileURL } from 'node:url';
import { previewPath, previewPaths, previewPrefixes } from '../demo/guide-copy.js';

// Keep the React build, local test credentials and Worker requests on a single
// loopback origin. Only explicitly mapped pages and built assets are exposed.
const build = new URL('../../frontend/dist/site/', import.meta.url);
const html = 'text/html; charset=utf-8';
const siteFiles = new Map();
const reserved = /^\/(?:api|assets|demo)(?:\/|$)/;
const shell = [new URL('index.html', build), html];
// Bookmarks from the old demos and paths returned by the guide all enter React.
function addPage(path) {
  const clean = path.replace(/\/$/, '');
  if (clean) siteFiles.set(clean, shell);
  siteFiles.set(clean + '/', shell);
}
for (const path of ['/', '/login', '/stage3', '/stage4', '/stage5', '/stage5/admin']) addPage(path);
for (const [page, slug] of Object.entries(previewPaths)) {
  addPage('/' + slug);
  for (const locale of Object.keys(previewPrefixes)) addPage(previewPath(locale, page));
}
const types = new Map([
  ['.js', 'text/javascript; charset=utf-8'], ['.css', 'text/css; charset=utf-8'],
  ['.svg', 'image/svg+xml'], ['.png', 'image/png'], ['.webp', 'image/webp'],
  ['.jpg', 'image/jpeg'], ['.woff2', 'font/woff2'],
]);

// The HTML is read for each request. Resolve the current Vite filenames at
// request time too, including assets added after this process started.
const assets = {
  has(path) { return siteFiles.has(path) || Boolean(sitePage(path)); },
  async get(path) {
    if (!path.startsWith('/assets/')) {
      if (this.has(path)) return shell;
      // React shows the not-found page. The status still says 404, as on the public host.
      return reserved.test(path) ? undefined : [...shell, 404];
    }
    let name;
    try { name = decodeURIComponent(path.slice('/assets/'.length)); }
    catch { return; }
    if (!/^[\p{L}\p{N}_-][\p{L}\p{N}_. -]*$/u.test(name)) return;
    const mime = types.get(extname(name));
    if (!mime) return;
    const file = new URL('assets/' + encodeURIComponent(name), build);
    try {
      if ((await lstat(file)).isFile()) return [file, mime];
    } catch (error) {
      if (error.code !== 'ENOENT') throw error;
    }
  },
};

// A listening port alone doesn't mean the React app and its API are usable.
async function checkWebsite(origin) {
  const options = { redirect: 'error', signal: AbortSignal.timeout(8000) };
  const index = await fetch(origin, options);
  const markup = await index.text();
  if (!index.ok || !markup.includes('<title>MLI 한국지부</title>')) throw new Error('Missing MLI homepage');
  const assets = [...markup.matchAll(/(?:href|src)="(\/assets\/[\w.-]+\.(?:css|js))"/g)];
  for (const ext of ['.css', '.js']) {
    if (!assets.some(([, path]) => path.endsWith(ext))) throw new Error('Missing React asset: ' + ext);
  }
  for (const [, path] of assets) {
    const response = await fetch(origin + path, options);
    const mime = types.get(extname(path)).split(';')[0];
    if (!response.ok || response.headers.get('content-type')?.split(';')[0] !== mime || !(await response.text()).trim()) {
      throw new Error(`Asset unavailable: ${path} (HTTP ${response.status})`);
    }
  }
  const health = await fetch(origin + '/api/health', options);
  if (!health.ok || (await health.json()).status !== 'ok') throw new Error('MLI API unavailable');
  const auth = await fetch(origin + '/api/auth/local', options);
  if (auth.status !== 405 || (await auth.json()).error !== 'METHOD_NOT_ALLOWED') throw new Error('Member sign-in API unavailable');
}

export async function startWebsite(port = 0, adminCode = crypto.randomUUID(), { member, operatorPassword = crypto.randomUUID() } = {}) {
  const siteLogin = await createSiteLogin(member === undefined ? await loadMember() : member, operatorPassword);
  const site = await startDemoServer({ port, cookiePrefix: `mli_site_${port}_`, siteFiles: assets, adminCode, siteLogin });
  try {
    await checkWebsite(site.origin);
    return site;
  } catch (error) {
    await site.close();
    throw error;
  }
}

async function runPreview(port, reuse) {
  if (reuse) {
    const origin = 'http://127.0.0.1:' + port;
    try {
      await checkWebsite(origin);
      console.log('MLI preview already running: ' + origin);
      return origin;
    } catch (error) {
      if (error.cause?.code !== 'ECONNREFUSED') throw error;
    }
  }
  const adminCode = crypto.randomUUID();
  const operatorPassword = crypto.randomUUID();
  const site = await startWebsite(port, adminCode, { operatorPassword });
  // Outside the web root and source checkout. Never send the code in /demo/config.
  const folder = await mkdtemp(join(tmpdir(), 'mli-local-'));
  const file = join(folder, 'operator.txt');
  const passwordFile = join(folder, 'operator-login.txt');
  await writeFile(passwordFile, operatorPassword, { mode: 0o600, flag: 'wx' });
  await writeFile(file, adminCode, { mode: 0o600, flag: 'wx' });
  console.log('Operator password file (only for this run)', passwordFile);
  console.log('Local operator code file (only for this run)', file);
  // On macOS and Linux Ctrl+C reaches the Worker runtime too and can end this process
  // before close() finishes. Remove the credentials first, and again on any exit.
  const forget = () => rmSync(folder, { recursive: true, force: true });
  process.once('exit', forget);
  async function close() {
    forget();
    await site.close();
  }
  console.log(`MLI React + Worker + temporary D1 · ${site.origin}/`);
  process.once('SIGINT', close);
  process.once('SIGTERM', close);
  return site.origin;
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  const port = Number(process.argv[2] ?? 8793);
  if (!Number.isInteger(port) || port < 1 || port > 65535) throw new Error('Invalid preview port');
  const origin = await runPreview(port, process.argv.includes('--reuse'));
  if (process.argv.includes('--open')) {
    const opener = { win32: 'explorer.exe', darwin: 'open' }[process.platform] ?? 'xdg-open';
    execFile(opener, [origin + '/'], { windowsHide: true },
      error => { if (error) console.log('Open in your browser: ' + origin); });
  }
}
