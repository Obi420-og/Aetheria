// Aetheria — tiny zero-dependency static server for browser playtesting.
// Usage: node scripts/serve.mjs [port]
// Serves the project root (so /src and /data resolve) at 127.0.0.1.

import http from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, join, normalize, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(fileURLToPath(new URL('..', import.meta.url)));
const PORT = Number(process.argv[2] || process.env.PORT || 8123);

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon',
  '.txt': 'text/plain; charset=utf-8',
  '.md': 'text/markdown; charset=utf-8',
};

export function startServer(port = PORT) {
  return new Promise((resolvePromise) => {
    const server = http.createServer(async (req, res) => {
      try {
        const url = new URL(req.url || '/', 'http://127.0.0.1');
        let pathname = decodeURIComponent(url.pathname);
        if (pathname === '/') pathname = '/src/index.html';
        const file = normalize(join(ROOT, pathname));
        if (!file.startsWith(ROOT)) {
          res.writeHead(403);
          res.end('forbidden');
          return;
        }
        const data = await readFile(file);
        res.writeHead(200, {
          'content-type': MIME[extname(file)] || 'application/octet-stream',
          'cache-control': 'no-store',
        });
        res.end(data);
      } catch {
        res.writeHead(404, { 'content-type': 'text/plain; charset=utf-8' });
        res.end('not found');
      }
    });
    server.listen(port, '127.0.0.1', () => {
      const addr = server.address();
      resolvePromise({ server, port: addr.port, url: `http://127.0.0.1:${addr.port}/src/index.html` });
    });
  });
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  startServer().then(({ url, port }) => {
    console.log(`Aetheria dev server: ${url}`);
    console.log(`Health check:       http://127.0.0.1:${port}/data/vehicles.json`);
  });
}
