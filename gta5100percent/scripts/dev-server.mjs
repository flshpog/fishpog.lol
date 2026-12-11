#!/usr/bin/env node
// Tiny static file server for the tracker. No dependencies.
//   npm run dev            -> http://localhost:5173 (this machine only)
//   npm run dev:lan        -> also reachable from your phone on the same wifi
//   node scripts/dev-server.mjs --port 8080 [--lan]
import http from 'node:http';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const args = process.argv.slice(2);
const lan = args.includes('--lan');
const portArg = args.indexOf('--port');
let port = Number(portArg >= 0 ? args[portArg + 1] : process.env.PORT) || 5173;
const host = lan ? '0.0.0.0' : '127.0.0.1';

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.md': 'text/markdown; charset=utf-8',
  '.txt': 'text/plain; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.avif': 'image/avif',
  '.gif': 'image/gif',
  '.ico': 'image/x-icon',
  '.woff2': 'font/woff2',
};

function send(res, status, body, headers = {}) {
  res.writeHead(status, { 'Content-Type': 'text/plain; charset=utf-8', ...headers });
  res.end(body);
}

const server = http.createServer((req, res) => {
  if (req.method !== 'GET' && req.method !== 'HEAD') return send(res, 405, 'Method not allowed');
  let pathname;
  try {
    pathname = decodeURIComponent(new URL(req.url, 'http://localhost').pathname);
  } catch {
    return send(res, 400, 'Bad request');
  }
  if (pathname.includes('\0')) return send(res, 400, 'Bad request');
  let file = path.resolve(ROOT, '.' + pathname);
  // Never serve anything outside the project folder, or dot-files inside it.
  if (file !== ROOT && !file.startsWith(ROOT + path.sep)) return send(res, 403, 'Forbidden');
  if (path.relative(ROOT, file).split(path.sep).some((part) => part.startsWith('.') || part === 'node_modules')) return send(res, 404, 'Not found');

  fs.stat(file, (err, stat) => {
    if (!err && stat.isDirectory()) {
      file = path.join(file, 'index.html');
      try { stat = fs.statSync(file); } catch { return send(res, 404, 'Not found'); }
    } else if (err) {
      return send(res, 404, 'Not found');
    }
    const isTile = pathname.startsWith('/tiles/') || pathname.startsWith('/vendor/');
    res.writeHead(200, {
      'Content-Type': MIME[path.extname(file).toLowerCase()] || 'application/octet-stream',
      'Content-Length': stat.size,
      // Tiles never change between edits. Everything else is re-read so data edits show on reload.
      'Cache-Control': isTile ? 'public, max-age=86400' : 'no-cache',
      'X-Content-Type-Options': 'nosniff',
    });
    if (req.method === 'HEAD') return res.end();
    fs.createReadStream(file).on('error', () => res.destroy()).pipe(res);
  });
});

let tries = 0;
server.on('error', (err) => {
  if (err.code === 'EADDRINUSE' && tries < 20) {
    tries += 1;
    port += 1;
    server.listen(port, host);
  } else {
    console.error(err.message);
    process.exit(1);
  }
});

server.on('listening', () => {
  console.log('\n  GTA V tracker is running. Nothing leaves this machine.\n');
  console.log(`  This computer:  http://localhost:${port}/`);
  if (lan) {
    const addrs = Object.values(os.networkInterfaces()).flat().filter((i) => i && i.family === 'IPv4' && !i.internal);
    for (const a of addrs) console.log(`  Phone / LAN:    http://${a.address}:${port}/`);
    if (!addrs.length) console.log('  Phone / LAN:    no network interface found');
    console.log('\n  Progress is saved per device and per address: export on one, import on the other.');
  } else {
    console.log('  Phone / LAN:    run "npm run dev:lan" to open it up to your wifi');
  }
  console.log('\n  Ctrl+C to stop.\n');
});

server.listen(port, host);
