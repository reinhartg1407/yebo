// Runs the site on your own computer without Vercel: `npm run local`, then open http://localhost:3000
// Reads settings from a .env file if there is one (never commit that file).
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';

const root = path.resolve(import.meta.dirname, '..');
if (fs.existsSync(path.join(root, '.env')))
  for (const line of fs.readFileSync(path.join(root, '.env'), 'utf8').split('\n')) {
    const m = line.match(/^\s*([A-Z_]+)\s*=\s*([^#\s]*)/); if (m && !(m[1] in process.env)) process.env[m[1]] = m[2];
  }

const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.svg': 'image/svg+xml', '.png': 'image/png', '.json': 'application/json', '.css': 'text/css' };

http.createServer(async (req, res) => {
  const url = new URL(req.url, 'http://localhost');
  try {
    if (url.pathname.startsWith('/api/')) {
      const file = path.join(root, url.pathname.replace(/\/$/, '') + '.js');
      if (!file.startsWith(path.join(root, 'api')) || !fs.existsSync(file)) { res.writeHead(404).end('not found'); return; }
      const mod = await import(file);
      const handler = mod[req.method];
      if (!handler) { res.writeHead(405).end(); return; }
      const body = ['GET', 'HEAD'].includes(req.method) ? undefined : await new Promise(r => { const c = []; req.on('data', d => c.push(d)); req.on('end', () => r(Buffer.concat(c))); });
      const out = await handler(new Request(url, { method: req.method, headers: req.headers, body }));
      res.writeHead(out.status, Object.fromEntries(out.headers)); res.end(Buffer.from(await out.arrayBuffer()));
      return;
    }
    let p = path.join(root, 'public', decodeURIComponent(url.pathname));
    if (!p.startsWith(path.join(root, 'public'))) { res.writeHead(403).end(); return; }
    if (fs.existsSync(p) && fs.statSync(p).isDirectory()) p = path.join(p, 'index.html');
    else if (!fs.existsSync(p) && fs.existsSync(p + '.html')) p += '.html';
    if (!fs.existsSync(p)) { res.writeHead(404).end('not found'); return; }
    res.writeHead(200, { 'content-type': TYPES[path.extname(p)] || 'application/octet-stream' });
    fs.createReadStream(p).pipe(res);
  } catch (e) { console.error(e); res.writeHead(500).end('error'); }
}).listen(process.env.PORT || 3000, () => console.log('YEBO running at http://localhost:' + (process.env.PORT || 3000)));
