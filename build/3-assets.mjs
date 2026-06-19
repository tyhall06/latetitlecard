// Resolve + download images/audio from Wayback via CDX, with a parallel worker pool.
import { readFile, writeFile, mkdir, stat } from 'node:fs/promises';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import path from 'node:path';
const pexec = promisify(execFile);

const OUT = path.resolve('site/assets/img');
await mkdir(OUT, { recursive: true });
const images = JSON.parse(await readFile('build/images.json', 'utf8'));
const audio = JSON.parse(await readFile('build/audio.json', 'utf8'));

async function exists(p) { try { return (await stat(p)).size > 1000; } catch { return false; } }

async function curl(args) {
  try { const { stdout } = await pexec('curl', args, { maxBuffer: 64 * 1024 * 1024 }); return stdout; }
  catch (e) { return (e && e.stdout) || ''; }
}

async function cdx(url) {
  const base = url.replace(/^https?:\/\//, '').replace(/=s\d+(-[a-z0-9]+)?$/i, '');
  const q = `http://web.archive.org/cdx/search/cdx?url=${encodeURIComponent(base)}*` +
            `&output=json&filter=statuscode:200&collapse=digest&limit=40`;
  const out = await curl(['-s', '--max-time', '20', q]);
  let rows = []; try { rows = JSON.parse(out || '[]'); } catch { return []; }
  if (!rows.length) return []; rows.shift();
  return rows.filter((r) => /image\//.test(r[3]))
    .map((r) => ({ timestamp: r[0], original: r[2], len: +r[6] || 0, size: +((r[2].match(/=s(\d+)/) || [])[1] || 0) }))
    .sort((a, b) => b.size - a.size || b.len - a.len);
}

async function dl(timestamp, original, dest, mod = 'im_') {
  const u = `https://web.archive.org/web/${timestamp}${mod}/${original}`;
  const out = await curl(['-sL', '-f', '--max-time', '30', '-A', 'Mozilla/5.0', '-o', dest, '-w', '%{http_code} %{size_download}', u]);
  const [code, size] = (out || '').trim().split(/\s+/);
  return { code, size: +size || 0 };
}

async function resolveImage(it) {
  const dest = path.join(OUT, it.file);
  if (await exists(dest)) return 'ok';
  const cands = await cdx(it.url);
  for (const c of cands.slice(0, 2)) {
    const r = await dl(c.timestamp, c.original, dest);
    if (r.code === '200' && r.size > 1000) return 'ok';
  }
  const r = await dl(it.timestamp, it.url, dest); // last resort
  return (r.code === '200' && r.size > 1000) ? 'ok' : 'miss';
}

async function pool(items, fn, n) {
  let i = 0; const res = [];
  async function worker() { while (i < items.length) { const k = i++; res[k] = await fn(items[k]); } }
  await Promise.all(Array.from({ length: n }, worker));
  return res;
}

console.log(`Resolving ${images.length} images (pool=6)...`);
const r = await pool(images, resolveImage, 6);
const ok = r.filter((x) => x === 'ok').length;
const missing = images.filter((_, k) => r[k] === 'miss').map((it) => it.url);
console.log(`Images: ${ok}/${images.length} ok, ${missing.length} missing.`);

let aok = 0;
for (const it of audio) {
  const dest = path.join(OUT, it.file);
  if (await exists(dest)) { aok++; continue; }
  let res = await dl(it.timestamp, it.url, dest, 'id_');
  if (!(res.code === '200' && res.size > 1000)) {
    const out = await curl(['-s', '--max-time', '20',
      `http://web.archive.org/cdx/search/cdx?url=${encodeURIComponent(it.url.replace(/^https?:\/\//, ''))}&output=json&filter=statuscode:200&limit=5`]);
    let rows = []; try { rows = JSON.parse(out || '[]'); } catch {}
    if (rows.length > 1) res = await dl(rows[1][1], rows[1][2], dest, 'id_');
  }
  if (res.code === '200' && res.size > 1000) { aok++; console.log(`audio OK ${it.file} (${res.size}b)`); }
  else console.log(`audio MISS ${it.file}`);
}
console.log(`Audio: ${aok}/${audio.length} ok.`);
await writeFile('build/asset-missing.json', JSON.stringify(missing, null, 2));
