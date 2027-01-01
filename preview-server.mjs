import { createServer } from 'node:http';
import { readFileSync } from 'node:fs';
import { readFile, stat } from 'node:fs/promises';
import { extname, join, normalize, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import middleware from './middleware.js';
import { resolveRedirect } from './redirects.mjs';

const redirects = JSON.parse(readFileSync(new URL('./vercel.json', import.meta.url), 'utf8')).redirects ?? [];

const root = fileURLToPath(new URL('.', import.meta.url));
const port = Number(process.env.PORT) || 8080;

const types = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.svg': 'image/svg+xml',
  '.txt': 'text/plain; charset=utf-8',
  '.ico': 'image/x-icon',
};

function localPath(pathname) {
  let decoded = pathname;
  try {
    decoded = decodeURIComponent(pathname);
  } catch {
    return null;
  }
  if (decoded.includes('\0')) return null;
  const relative = normalize(decoded).replace(/^(\.\.(\/|\\|$))+/, '').replace(/^[/\\]+/, '');
  if (relative.split(/[/\\]/).includes('node_modules') || relative === '.git' || relative.startsWith(`.git${sep}`)) {
    return null;
  }
  const full = normalize(join(root, relative));
  const prefix = root.endsWith(sep) ? root : root + sep;
  if (full !== root && !full.startsWith(prefix)) return null;
  return full;
}

async function readStatic(pathname) {
  const candidate = localPath(pathname);
  if (!candidate) return null;
  try {
    let file = candidate;
    const info = await stat(file);
    if (info.isDirectory()) file = join(file, 'index.html');
    const body = await readFile(file);
    return { body, type: types[extname(file)] || 'application/octet-stream' };
  } catch {
    return null;
  }
}

const server = createServer(async (req, res) => {
  try {
    const host = req.headers.host || `127.0.0.1:${port}`;
    const url = new URL(req.url || '/', `http://${host}`);
    const redirect = resolveRedirect(url.pathname, redirects);
    if (redirect) {
      res.writeHead(redirect.status, {
        Location: `${redirect.location}${url.search}`,
        'Cache-Control': 'no-store',
      });
      res.end();
      return;
    }
    const chunks = [];
    for await (const chunk of req) chunks.push(chunk);
    const body = Buffer.concat(chunks);
    const request = new Request(url, {
      method: req.method,
      headers: req.headers,
      body: req.method === 'GET' || req.method === 'HEAD' ? undefined : body,
    });
    const response = await middleware(request);
    if (response.headers.get('x-middleware-next') === '1') {
      const file = await readStatic(url.pathname);
      if (!file) {
        res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
        res.end('Not found');
        return;
      }
      const headers = { 'Content-Type': file.type };
      const cache = response.headers.get('cache-control');
      const robots = response.headers.get('x-robots-tag');
      if (cache) headers['Cache-Control'] = cache;
      if (robots) headers['X-Robots-Tag'] = robots;
      res.writeHead(200, headers);
      res.end(req.method === 'HEAD' ? undefined : file.body);
      return;
    }

    res.statusCode = response.status;
    response.headers.forEach((value, key) => {
      if (key.toLowerCase() === 'set-cookie') return;
      res.setHeader(key, value);
    });
    const cookies = typeof response.headers.getSetCookie === 'function' ? response.headers.getSetCookie() : [];
    for (const cookie of cookies) res.appendHeader('set-cookie', cookie);
    const payload = Buffer.from(await response.arrayBuffer());
    res.end(req.method === 'HEAD' ? undefined : payload);
  } catch (error) {
    console.error(error);
    res.writeHead(500, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end('Server error');
  }
});

server.listen(port, '127.0.0.1', () => {
  console.log(`Preview at http://127.0.0.1:${port}`);
});
