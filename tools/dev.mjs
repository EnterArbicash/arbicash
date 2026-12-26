// Local server for arbicash.de: static files, clean URLs, the headers from vercel.json and the /api/rpc proxy.
import http from 'node:http';
import { readFile, stat } from 'node:fs/promises';
import { extname, join, normalize, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import rpc from '../web/api/rpc.js';

const ROOT = fileURLToPath(new URL('../web/', import.meta.url));
const PORT = Number(process.env.PORT) || 6180;
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.json': 'application/json; charset=utf-8', '.svg': 'image/svg+xml', '.png': 'image/png', '.webp': 'image/webp', '.woff2': 'font/woff2', '.webmanifest': 'application/manifest+json', '.txt': 'text/plain; charset=utf-8', '.xml': 'application/xml', '.ico': 'image/x-icon', '.apk': 'application/vnd.android.package-archive' };
const HEADERS = JSON.parse(await readFile(join(ROOT, 'vercel.json'), 'utf8')).headers[0].headers.filter((h) => h.key !== 'Strict-Transport-Security');
const PRIVATE = /^\/(api\/|contracts|package\.json|vercel\.json|\.(?!well-known\/))/;

async function find(path) {
  const base = normalize(join(ROOT, path));
  if (!base.startsWith(ROOT.endsWith(sep) ? ROOT : ROOT + sep) && base + sep !== ROOT) return null;
  for (const p of path.endsWith('/') ? [join(base, 'index.html')] : [base, `${base}.html`]) {
    try { if ((await stat(p)).isFile()) return p; } catch { /* next */ }
  }
  return null;
}

http.createServer(async (req, res) => {
  const url = new URL(req.url, 'http://localhost');
  for (const h of HEADERS) res.setHeader(h.key, h.value);
  if (url.pathname === '/api/rpc') return rpc(req, res);
  let path = '/404';
  try { path = decodeURIComponent(url.pathname); } catch { /* 404 */ }
  let file = PRIVATE.test(path) ? null : await find(path);
  if (!file) { res.statusCode = 404; file = await find('/404'); }
  if (!file) return res.end('Not found');
  res.setHeader('content-type', TYPES[extname(file)] || 'application/octet-stream');
  res.setHeader('cache-control', 'no-store');
  res.end(await readFile(file));
}).listen(PORT, '127.0.0.1', () => console.log(`arbicash on http://localhost:${PORT}`));
