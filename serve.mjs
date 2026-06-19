// Minimal static file server for previewing the site locally.
// Usage: node serve.mjs   ->   http://localhost:8080
import { createServer } from 'node:http';
import { readFile, stat } from 'node:fs/promises';
import path from 'node:path';

const ROOT = path.join(import.meta.dirname, 'site');
const PORT = 8080;
const TYPES = { '.html': 'text/html', '.css': 'text/css', '.js': 'text/javascript',
  '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.png': 'image/png', '.gif': 'image/gif',
  '.ico': 'image/x-icon', '.mp3': 'audio/mpeg', '.svg': 'image/svg+xml' };

createServer(async (req, res) => {
  try {
    let p = decodeURIComponent(req.url.split('?')[0]);
    let fp = path.join(ROOT, p);
    if ((await stat(fp).catch(() => null))?.isDirectory()) fp = path.join(fp, 'index.html');
    if (p === '/' ) fp = path.join(ROOT, 'index.html');
    const data = await readFile(fp);
    res.writeHead(200, { 'Content-Type': TYPES[path.extname(fp)] || 'application/octet-stream' });
    res.end(data);
  } catch {
    res.writeHead(404, { 'Content-Type': 'text/html' });
    res.end('<h1 style="font-family:sans-serif">404</h1>');
  }
}).listen(PORT, () => console.log(`LateTitleCard preview: http://localhost:${PORT}`));
