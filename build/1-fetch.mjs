// Fetch the best (latest, 200, text/html) Wayback capture of every LateTitleCard page,
// downloading the RAW un-rewritten HTML (id_ modifier) for clean parsing.
import { writeFile, mkdir } from 'node:fs/promises';
import path from 'node:path';

const ARCHIVE = path.resolve('archive');
await mkdir(ARCHIVE, { recursive: true });

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function getJSON(url, tries = 4) {
  for (let i = 0; i < tries; i++) {
    try {
      const res = await fetch(url, { headers: { 'User-Agent': 'Mozilla/5.0 LTCArchive' } });
      if (res.ok) return await res.json();
    } catch (e) { /* retry */ }
    await sleep(1500 * (i + 1));
  }
  throw new Error('getJSON failed: ' + url);
}

async function getText(url, tries = 4) {
  for (let i = 0; i < tries; i++) {
    try {
      const res = await fetch(url, { headers: { 'User-Agent': 'Mozilla/5.0 LTCArchive' } });
      if (res.ok) return await res.text();
    } catch (e) { /* retry */ }
    await sleep(1500 * (i + 1));
  }
  throw new Error('getText failed: ' + url);
}

// 1. List every captured HTML page, keeping the LATEST capture per URL.
const cdxUrl =
  'http://web.archive.org/cdx/search/cdx?url=latetitlecard.com*&output=json' +
  '&fl=original,timestamp,statuscode,mimetype&filter=statuscode:200&filter=mimetype:text/html';
const rows = await getJSON(cdxUrl);
const header = rows.shift(); // [original,timestamp,statuscode,mimetype]

// Normalise URL (strip :80, scheme, trailing slash) to dedupe; keep latest timestamp.
function pathKey(orig) {
  let u = orig.replace(/^https?:\/\//, '').replace(/:80/, '');
  u = u.replace(/^www\./, '');
  u = u.replace(/\/$/, '');
  return u.toLowerCase();
}

const best = new Map();
for (const [original, timestamp] of rows) {
  const key = pathKey(original);
  const prev = best.get(key);
  if (!prev || timestamp > prev.timestamp) best.set(key, { original, timestamp });
}

const pages = [...best.values()].sort((a, b) => a.original.localeCompare(b.original));
console.log(`Found ${pages.length} unique pages to fetch.`);

const manifest = [];
for (const { original, timestamp } of pages) {
  const key = pathKey(original);
  // local filename from path
  let rel = key.replace(/^latetitlecard\.com/, '');
  if (rel === '' || rel === '/') rel = '/index';
  const file = path.join(ARCHIVE, rel.replace(/^\//, '').replace(/\//g, '__') + '.html');
  const rawUrl = `https://web.archive.org/web/${timestamp}id_/${original}`;
  try {
    const html = await getText(rawUrl);
    await writeFile(file, html, 'utf8');
    manifest.push({ key, original, timestamp, file: path.basename(file), bytes: html.length });
    console.log(`OK  ${rel}  (${timestamp}, ${html.length}b)`);
  } catch (e) {
    console.log(`ERR ${rel}  ${e.message}`);
    manifest.push({ key, original, timestamp, file: null, error: e.message });
  }
  await sleep(400);
}

await writeFile(path.join(ARCHIVE, '_manifest.json'), JSON.stringify(manifest, null, 2));
console.log(`\nDone. Wrote ${manifest.filter((m) => m.file).length}/${manifest.length} pages.`);
