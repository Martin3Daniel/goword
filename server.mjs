// server.mjs — zero-dep static file server for GoWord
import { createServer } from 'http';
import { readFile } from 'fs/promises';
import { join, resolve, extname } from 'path';
import { fileURLToPath } from 'url';

const __dirname = resolve(fileURLToPath(import.meta.url), '..');
const PORT = 5173;

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.mjs': 'application/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.png': 'image/png', '.jpg': 'image/jpeg', '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon', '.woff': 'font/woff', '.woff2': 'font/woff2'
};

const server = createServer(async (req, res) => {
  let urlPath = new URL(req.url, 'http://localhost').pathname;
  if (urlPath === '/') urlPath = '/index.html';
  const filePath = resolve(__dirname, '.' + urlPath);

  // Security: prevent directory traversal
  if (!filePath.startsWith(__dirname)) {
    res.writeHead(403); res.end('Forbidden'); return;
  }

  try {
    const content = await readFile(filePath);
    const ext = extname(filePath).toLowerCase();
    res.writeHead(200, { 'Content-Type': MIME[ext] || 'application/octet-stream' });
    res.end(content);
  } catch (e) {
    if (e.code === 'ENOENT') {
      // SPA fallback for client-side routing
      if (!extname(urlPath)) {
        try {
          const index = await readFile(resolve(__dirname, 'index.html'));
          res.writeHead(200, { 'Content-Type': MIME['.html'] });
          res.end(index);
          return;
        } catch {}
      }
      res.writeHead(404); res.end('Not found');
    } else {
      res.writeHead(500); res.end('Server error');
    }
  }
});

server.listen(PORT, () => console.log(`GoWord running at http://localhost:${PORT}`));
