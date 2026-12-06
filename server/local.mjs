import { createReadStream } from 'node:fs';
import { stat } from 'node:fs/promises';
import { createServer } from 'node:http';
import path from 'node:path';
import { Readable } from 'node:stream';
import { fileURLToPath } from 'node:url';
import { handleApi } from './api.mjs';

const publicDir = fileURLToPath(new URL('../public/', import.meta.url));
const TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.svg': 'image/svg+xml'
};

export function resolvePublic(pathname) {
  let decoded = pathname;
  try {
    decoded = decodeURIComponent(pathname);
  } catch {
    return null;
  }
  if (decoded.includes('\0')) return null;
  const rel = decoded === '/' ? 'index.html' : decoded.replace(/^\/+/, '');
  const root = path.resolve(publicDir);
  const file = path.resolve(root, rel);
  if (file !== root && !file.startsWith(root + path.sep)) return null;
  if (!TYPES[path.extname(file)]) return null;
  return file;
}

async function sendPublic(pathname, res) {
  const file = resolvePublic(pathname);
  if (!file) {
    res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' }).end('页面不存在。');
    return;
  }
  const info = await stat(file).catch(() => null);
  if (!info?.isFile()) {
    res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' }).end('页面不存在。');
    return;
  }
  res.writeHead(200, {
    'Content-Type': TYPES[path.extname(file)],
    'Cache-Control': 'no-store',
    'X-Content-Type-Options': 'nosniff'
  });
  createReadStream(file).pipe(res);
}

const previewPort = process.argv.indexOf('--port');
const port = Number(process.env.PORT || (previewPort >= 0 ? process.argv[previewPort + 1] : 8787));
const previewHost = process.argv.indexOf('--host');
const host = process.env.HOST || (previewHost >= 0 ? process.argv[previewHost + 1] : '127.0.0.1');

const server = createServer(async (req, res) => {
  try {
    const url = new URL(req.url, 'http://' + (req.headers.host || 'localhost'));
    if (!url.pathname.startsWith('/api/')) {
      await sendPublic(url.pathname, res);
      return;
    }
    const request = new Request(url, {
      method: req.method,
      headers: req.headers,
      ...(req.method === 'GET' || req.method === 'HEAD' ? {} : {
        body: Readable.toWeb(req),
        duplex: 'half'
      })
    });
    const result = await handleApi(request);
    res.writeHead(result.status, Object.fromEntries(result.headers));
    res.end(Buffer.from(await result.arrayBuffer()));
  } catch {
    if (!res.headersSent) res.writeHead(500);
    res.end();
  }
});

const isMain = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
  server.listen(port, host, () => {
    console.log('Overwatch knowledge listening on http://' + host + ':' + server.address().port);
  });
}

export { server };