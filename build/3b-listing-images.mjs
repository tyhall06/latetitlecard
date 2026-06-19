// Harvest per-review images from well-crawled 2014-2016 listing/home pages.
// Their rewritten HTML contains valid Wayback image URLs -> download directly.
import { readFile, writeFile, readdir, stat, mkdir } from 'node:fs/promises';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import path from 'node:path';
import crypto from 'node:crypto';
import * as cheerio from 'cheerio';
const pexec = promisify(execFile);

const OUT = path.resolve('site/assets/img');
await mkdir(OUT, { recursive: true });
const LDIR = path.resolve('archive/listings');
const files = await readdir(LDIR);

const SLUG_RE = /\/(movies|videogames|articles|podcast)\/([^/"']+)\/?$/;
function slugOf(href = '') {
  // strip wayback prefix
  const clean = href.replace(/^.*?\/http/, 'http');
  const m = clean.match(SLUG_RE);
  if (!m) return null;
  const slug = m[2];
  if (slug === 'page-2' || /^page-\d+$/.test(slug)) return null;
  return slug;
}
function sizeOf(url = '') { return +((url.match(/=s(\d+)/) || [])[1] || 0); }

const realSlugs = new Set(
  JSON.parse(await readFile('build/data.json', 'utf8')).pages.map((p) => p.slug));

const map = new Map(); // slug -> Set of candidate wayback URLs
function add(slug, url) {
  if (!slug || !url || !/web\.archive\.org/.test(url)) return;
  if (!realSlugs.has(slug)) return; // only the 32 recoverable pages
  if (!map.has(slug)) map.set(slug, new Set());
  map.get(slug).add(url);
}

const bgUrl = (style = '') => (style.match(/url\(['"]?([^'")]+)['"]?\)/) || [])[1];

for (const f of files) {
  const $ = cheerio.load(await readFile(path.join(LDIR, f), 'utf8'));

  // 1) featured hero (home #heroUnit / listing .listHero) -> link inside content-b
  $('#heroUnit, .listHero').each((_, el) => {
    const $el = $(el);
    const href = $el.find('a[href]').attr('href');
    add(slugOf(href), bgUrl($el.attr('style')));
  });

  // 2) every content link: find an image via descendant <img> or background-image div
  $('a[href]').each((_, a) => {
    const $a = $(a);
    const slug = slugOf($a.attr('href'));
    if (!slug) return;
    const img = $a.find('img').first().attr('src');
    if (img) { add(slug, img); return; }
    let url;
    $a.find('[style]').each((_, d) => { url = url || bgUrl($(d).attr('style')); });
    if (url) add(slug, url);
  });

  // 3) tiles where the <li>/element carries the bg and contains the link (home smallHero)
  $('[style*="background-image"]').each((_, el) => {
    const $el = $(el);
    const href = $el.find('a[href]').attr('href') || $el.closest('a').attr('href');
    add(slugOf(href), bgUrl($el.attr('style')));
  });
}

console.log(`Mapped candidates for ${map.size}/${realSlugs.size} slugs.`);

async function curl(args) {
  try { const { stdout } = await pexec('curl', args, { maxBuffer: 64 * 1024 * 1024 }); return stdout; }
  catch (e) { return (e && e.stdout) || ''; }
}
async function exists(p) { try { return (await stat(p)).size > 1000; } catch { return false; } }

// build ordered try-list per slug: all candidates + size variants, largest first
const SIZES = [2048, 1920, 1600, 1200, 1024, 800, 640, 500, 400, 350, 300, 200];
function tryList(urls) {
  const set = new Set();
  for (const u of urls) {
    set.add(u);
    if (/=s\d+/.test(u)) for (const s of SIZES) set.add(u.replace(/=s\d+(-[a-z0-9]+)?/, '=s' + s));
  }
  return [...set].sort((a, b) => (sizeOf(b) || 9999) - (sizeOf(a) || 9999));
}

async function dl(url, dest) {
  const out = await curl(['-sL', '-f', '--retry', '2', '--retry-delay', '1', '--retry-all-errors',
    '--max-time', '40', '-A', 'Mozilla/5.0', '-o', dest, '-w', '%{http_code} %{size_download}', url]);
  const [code, sz] = (out || '').trim().split(/\s+/);
  return code === '200' && +sz > 1000;
}

const slugImages = {};
let ok = 0; const miss = [];
const entries = [...map.entries()];
async function fetchOne([slug, urlSet]) {
  const file = `rev-${crypto.createHash('md5').update(slug).digest('hex').slice(0, 10)}.jpg`;
  const dest = path.join(OUT, file);
  if (await exists(dest)) { slugImages[slug] = 'assets/img/' + file; ok++; return; }
  for (const url of tryList([...urlSet])) {
    if (await dl(url, dest)) { slugImages[slug] = 'assets/img/' + file; ok++;
      console.log(`OK   ${slug} (${sizeOf(url) || '?'}px)`); return; }
  }
  miss.push(slug); console.log(`MISS ${slug}`);
}

let i = 0;
async function worker() { while (i < entries.length) { await fetchOne(entries[i++]); } }
await Promise.all(Array.from({ length: 3 }, worker));

console.log(`\nReview images: ${ok}/${entries.length} ok. Missing: ${miss.join(', ') || 'none'}`);
await writeFile('build/slug-images.json', JSON.stringify(slugImages, null, 2));
