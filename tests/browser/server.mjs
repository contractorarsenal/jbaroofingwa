import http from 'node:http';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const ROOT = fileURLToPath(new URL('../../', import.meta.url));
const { onRequestPost } = await import('../../functions/api/book.ts');
const { onRequestPost: measure } = await import('../../functions/api/measure.ts');
const types = { '.html':'text/html','.js':'text/javascript','.css':'text/css','.webp':'image/webp','.png':'image/png','.svg':'image/svg+xml','.woff2':'font/woff2','.jpg':'image/jpeg' };
let ipn = 0;
export const server = http.createServer(async (req, res) => {
  const u = new URL(req.url, 'http://localhost');
  if (u.pathname === '/api/book') {
    const chunks = []; for await (const c of req) chunks.push(c);
    const request = new Request('http://localhost' + req.url, { method: req.method, headers: { 'content-type': req.headers['content-type'], 'CF-Connecting-IP': 'e' + ++ipn }, body: Buffer.concat(chunks) });
    const out = await onRequestPost({ request });
    res.writeHead(out.status, Object.fromEntries(out.headers)); res.end(await out.text()); return;
  }
  if (u.pathname === '/api/measure') {
    const chunks = []; for await (const c of req) chunks.push(c);
    const request = new Request('http://localhost' + req.url, { method: req.method, headers: { 'content-type': req.headers['content-type'], 'CF-Connecting-IP': 'm' + ++ipn }, body: Buffer.concat(chunks) });
    const out = await measure({ request });
    res.writeHead(out.status, Object.fromEntries(out.headers)); res.end(await out.text()); return;
  }
  let f = path.join(ROOT, 'dist', path.normalize(u.pathname));
  if (u.pathname.endsWith('/')) f = path.join(f, 'index.html');
  try { const b = await readFile(f); res.writeHead(200, { 'content-type': types[path.extname(f)] || 'application/octet-stream' }); res.end(b); }
  catch { res.writeHead(404); res.end('nf'); }
});
await new Promise((r) => server.listen(4399, '127.0.0.1', r));
