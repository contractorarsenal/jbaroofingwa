import http from 'node:http';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const ROOT = fileURLToPath(new URL('../../', import.meta.url));
const { onRequestPost } = await import('../../functions/api/book.ts');
const types = { '.html':'text/html','.js':'text/javascript','.css':'text/css','.webp':'image/webp','.png':'image/png','.svg':'image/svg+xml','.woff2':'font/woff2','.jpg':'image/jpeg' };
let mode = 'test'; const store = new Map(); let ipn = 0;
export const server = http.createServer(async (req, res) => {
  const u = new URL(req.url, 'http://localhost');
  if (u.pathname === '/__mode') { mode = u.searchParams.get('m'); res.end(JSON.stringify([...store.keys()])); return; }
  if (u.pathname === '/__store') { res.end(JSON.stringify([...store].filter(([k]) => k.startsWith('booking:')).map(([, v]) => JSON.parse(v)))); return; }
  if (u.pathname === '/api/book') {
    const chunks = []; for await (const c of req) chunks.push(c);
    const request = new Request('http://localhost' + req.url, { method: req.method, headers: { 'content-type': req.headers['content-type'], 'CF-Connecting-IP': 'e' + ++ipn }, body: Buffer.concat(chunks) });
    const env = mode === 'test' ? {} : { BOOKING_KV: { get: async () => null, put: async (k, v) => { if (mode === 'fail') throw new Error('x'); store.set(k, v); } } };
    const out = await onRequestPost({ request, env });
    res.writeHead(out.status, Object.fromEntries(out.headers)); res.end(await out.text()); return;
  }
  let f = path.join(ROOT, 'dist', path.normalize(u.pathname));
  if (u.pathname.endsWith('/')) f = path.join(f, 'index.html');
  try { const b = await readFile(f); res.writeHead(200, { 'content-type': types[path.extname(f)] || 'application/octet-stream' }); res.end(b); }
  catch { res.writeHead(404); res.end('nf'); }
});
await new Promise((r) => server.listen(4399, '127.0.0.1', r));
