import http from 'node:http';
import { readFile } from 'node:fs/promises';
const kv = new Map();
const types = { js: 'text/javascript', mjs: 'text/javascript', html: 'text/html', css: 'text/css', svg: 'image/svg+xml', jpg: 'image/jpeg', png: 'image/png', woff2: 'font/woff2', webmanifest: 'application/manifest+json' };
http.createServer(async (req, res) => {
  const path = decodeURIComponent(new URL(req.url, 'http://x').pathname);
  if (path.startsWith('/kv/')) {
    if (req.method === 'POST') { let b = ''; for await (const c of req) b += c; kv.set(path, b); return res.end('ok'); }
    if (!kv.has(path)) { res.statusCode = 404; return res.end(); }
    return res.end(kv.get(path));
  }
  if (path.includes('..')) { res.statusCode = 400; return res.end(); }
  try {
    const file = path.endsWith('/') ? `${path}index.html` : path;
    const body = await readFile(new URL(`../..${file}`, import.meta.url));
    res.setHeader('content-type', types[file.split('.').pop()] ?? 'application/octet-stream'); res.setHeader('cache-control', 'no-store'); res.end(body);
  } catch { res.statusCode = 404; res.end(); }
}).listen(Number(process.argv[2] ?? 4174), '127.0.0.1');
