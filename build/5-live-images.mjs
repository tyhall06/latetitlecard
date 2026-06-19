// Recover images at full quality directly from Google's live CDN (the original
// host), bypassing the Wayback Machine. Upgrades low-res heroes, restores missing
// heroes, and brings back in-article body figures.
import { readFile, writeFile, readdir, stat, mkdir } from 'node:fs/promises';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import path from 'node:path';
import crypto from 'node:crypto';
import * as cheerio from 'cheerio';
const pexec = promisify(execFile);

const OUT = path.resolve('site/assets/img');
await mkdir(OUT, { recursive: true });

const images = JSON.parse(await readFile('build/images.json', 'utf8'));
const { pages } = JSON.parse(await readFile('build/data.json', 'utf8'));
const slugImages = JSON.parse(await readFile('build/slug-images.json', 'utf8').catch(() => '{}'));

const fileToUrl = new Map(images.map((i) => [i.file, i.url]));
const md5 = (s) => crypto.createHash('md5').update(s).digest('hex').slice(0, 10);
const baseOf = (u) => u.replace(/^https?:\/\//, 'https://').replace(/=s\d+(-[a-z0-9]+)?$/i, '');

// ---- gather per-slug hero candidates + body image (file,url) pairs ----
const listingUrls = new Map(); // slug -> Set(original google urls)
{
  const LDIR = path.resolve('archive/listings');
  for (const f of await readdir(LDIR)) {
    const $ = cheerio.load(await readFile(path.join(LDIR, f), 'utf8'));
    const slugOf = (h = '') => {
      const m = h.replace(/^.*?\/http/, 'http').match(/\/(movies|videogames|articles|podcast)\/([^/"']+)\/?$/);
      return m && m[2] !== 'page-2' ? m[2] : null;
    };
    const strip = (u = '') => u.replace(/^https?:\/\/web\.archive\.org\/web\/\d+(?:im_)?\//, '');
    const grab = (slug, raw) => { if (!slug || !raw) return; const u = strip(raw);
      if (/googleusercontent|ggpht/.test(u)) { if (!listingUrls.has(slug)) listingUrls.set(slug, new Set()); listingUrls.get(slug).add(u); } };
    $('a[href]').each((_, a) => {
      const slug = slugOf($(a).attr('href')); if (!slug) return;
      const img = $(a).find('img').attr('src');
      if (img) grab(slug, img);
      $(a).find('[style]').each((_, d) => { const m = ($(d).attr('style') || '').match(/url\(['"]?([^'")]+)/); if (m) grab(slug, m[1]); });
    });
    $('#heroUnit, .listHero').each((_, el) => { const m = ($(el).attr('style') || '').match(/url\(['"]?([^'")]+)/); grab(slugOf($(el).find('a[href]').attr('href')), m && m[1]); });
  }
}

async function curl(args) { try { return (await pexec('curl', args, { maxBuffer: 64 * 1024 * 1024 })).stdout; } catch (e) { return (e && e.stdout) || ''; } }
async function exists(p) { try { return (await stat(p)).size > 1500; } catch { return false; } }
const SIZES = [1600, 1366, 1200, 1024, 800, 640, 500];

async function fetchLive(url, dest) {
  const base = baseOf(url);
  for (const s of SIZES) {
    const out = await curl(['-sL', '-f', '--max-time', '30', '-A', 'Mozilla/5.0 (Windows NT 10.0; Win64; x64)',
      '-e', 'https://www.latetitlecard.com/', '-o', dest, '-w', '%{http_code} %{size_download}', `${base}=s${s}`]);
    const [code, sz] = (out || '').trim().split(/\s+/);
    if (code === '200' && +sz > 1500) return +sz;
  }
  return 0;
}

let heroOK = 0, heroFail = []; let bodyOK = 0, bodyTotal = 0;
async function processPage(p) {
  // ---- hero: try candidates, save high-res ----
  const cand = [];
  if (p.hero && fileToUrl.has(path.basename(p.hero))) cand.push(fileToUrl.get(path.basename(p.hero)));
  if (listingUrls.has(p.slug)) cand.push(...listingUrls.get(p.slug));
  // fall back to this page's body images as a hero (a still from the article)
  for (const m of (p.body || '').matchAll(/assets\/img\/([a-f0-9]+\.jpg)/g))
    if (fileToUrl.has(m[1])) cand.push(fileToUrl.get(m[1]));
  // de-dupe by photo base
  const seen = new Set(); const cands = cand.filter((u) => { const b = baseOf(u); if (seen.has(b)) return false; seen.add(b); return true; });
  const heroFile = `hero-${md5(p.slug)}.jpg`;
  const heroDest = path.join(OUT, heroFile);
  let got = await exists(heroDest);
  for (const u of cands) { if (got) break; if (await fetchLive(u, heroDest)) got = true; }
  if (got) { slugImages[p.slug] = 'assets/img/' + heroFile; heroOK++; }
  else heroFail.push(p.slug);

  // ---- body figures: download to their referenced hash filename ----
  const files = [...(p.body || '').matchAll(/assets\/img\/([a-f0-9]+\.jpg)/g)].map((m) => m[1]);
  for (const file of [...new Set(files)]) {
    bodyTotal++;
    const dest = path.join(OUT, file);
    if (await exists(dest)) { bodyOK++; continue; }
    const url = fileToUrl.get(file); if (!url) continue;
    if (await fetchLive(url, dest)) bodyOK++;
  }
}

// modest concurrency over pages
let i = 0;
async function worker() { while (i < pages.length) { await processPage(pages[i++]); } }
await Promise.all(Array.from({ length: 6 }, worker));

await writeFile('build/slug-images.json', JSON.stringify(slugImages, null, 2));
console.log(`Heroes: ${heroOK}/${pages.length} (high-res). Missing: ${heroFail.join(', ') || 'none'}`);
console.log(`Body figures recovered: ${bodyOK}/${bodyTotal}`);
