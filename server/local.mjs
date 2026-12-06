import { createServer } from 'node:http';
import { Readable } from 'node:stream';
import { handleApi } from './api.mjs';

const previewPort = process.argv.indexOf('--port');
const port = Number(process.env.PORT || (previewPort >= 0 ? process.argv[previewPort + 1] : 8787));
const previewHost = process.argv.indexOf('--host');
const host = process.env.HOST || (previewHost >= 0 ? process.argv[previewHost + 1] : '127.0.0.1');

const server = createServer(async (req, res) => {
  try {
    const url = new URL(req.url, 'http://' + (req.headers.host || 'localhost'));
    if (!url.pathname.startsWith('/api/')) {
      res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' }).end('知识库接口见 /api/status');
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

server.listen(port, host, () => {
  console.log('Overwatch knowledge listening on http://' + host + ':' + server.address().port);
});
