const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const { URL } = require('node:url');
const { createDatabase } = require('./src/db/database');
const { createLibraryService } = require('./src/services/libraryService');
const { createAuthService } = require('./src/services/authService');
const { createApiHandler } = require('./src/routes/api');

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.ico': 'image/x-icon'
};

function createServer({ dbPath } = {}) {
  const db = createDatabase(dbPath);
  const service = createLibraryService(db);
  const authService = createAuthService(db);
  const handleApi = createApiHandler(service, authService);
  const publicDir = path.resolve(__dirname, 'public');

  const server = http.createServer((req, res) => {
    const parsedUrl = new URL(req.url, `http://${req.headers.host || 'localhost'}`);
    const pathname = parsedUrl.pathname;

    if (pathname.startsWith('/api/')) {
      handleApi(req, res, parsedUrl);
      return;
    }

    if (req.method !== 'GET' && req.method !== 'HEAD') {
      res.writeHead(405, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end('Method Not Allowed');
      return;
    }

    const safePath = pathname === '/' ? '/index.html' : pathname;
    const resolvedPath = path.resolve(publicDir, `.${safePath}`);

    if (!resolvedPath.startsWith(publicDir + path.sep) && resolvedPath !== path.join(publicDir, 'index.html')) {
      res.writeHead(403, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end('Forbidden');
      return;
    }

    fs.stat(resolvedPath, (statErr, stats) => {
      const targetFile =
        !statErr && stats.isFile() ? resolvedPath : path.join(publicDir, 'index.html');

      fs.readFile(targetFile, (readErr, data) => {
        if (readErr) {
          res.writeHead(500, { 'Content-Type': 'text/plain; charset=utf-8' });
          res.end('Failed to load resource');
          return;
        }
        const ext = path.extname(targetFile).toLowerCase();
        const contentType = MIME_TYPES[ext] || 'application/octet-stream';
        res.writeHead(200, {
          'Content-Type': contentType,
          'Content-Length': data.length,
          'Cache-Control': 'no-store, no-cache, must-revalidate'
        });
        if (req.method === 'HEAD') {
          res.end();
        } else {
          res.end(data);
        }
      });
    });
  });

  server.db = db;
  server.service = service;
  return server;
}

if (require.main === module) {
  const PORT = Number(process.env.PORT) || 3000;
  const HOST = process.env.HOST || '127.0.0.1';
  const server = createServer();
  server.listen(PORT, HOST, () => {
    console.log(`Library Management System running at http://${HOST}:${PORT}`);
  });
}

module.exports = { createServer };
