// Generate the static LateTitleCard 3.0 site from parsed data.
import { readFile, writeFile, mkdir, readdir } from 'node:fs/promises';
import path from 'node:path';
import * as cheerio from 'cheerio';

const { pages, about } = JSON.parse(await readFile('build/data.json', 'utf8'));
const SITE = path.resolve('site');

// which image files actually downloaded?
const haveImgs = new Set(await readdir(path.join(SITE, 'assets/img')).catch(() => []));
const imgOk = (p) => p && haveImgs.has(path.basename(p)) ? p : null;
// per-slug harvested images (from well-crawled listing/home pages)
const slugImages = JSON.parse(await readFile('build/slug-images.json', 'utf8').catch(() => '{}'));
const heroOf = (p) => imgOk(slugImages[p.slug]) || imgOk(p.hero) || null;

const esc = (s = '') => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const slugCount = {};

// ---- helpers ----
function parseScore(s) {
  if (!s) return null;
  const m = s.match(/(\d+(?:\.\d+)?)\s*\/\s*(\d+)/);
  if (m) { const num = +m[1], den = +m[2]; return { label: `${m[1]}/${m[2]}`, num: m[1], den: m[2], pct: Math.round((num / den) * 100) }; }
  return { label: s.trim(), pct: null };
}
function parseDate(d) { const t = Date.parse(d); return isNaN(t) ? 0 : t; }
const SECTIONS = [
  ['articles', 'Articles'], ['movies', 'Movies'], ['podcast', 'Podcast'],
  ['tv', 'TV'], ['videogames', 'Video Games'], ['about', 'About'],
];

function hueOf(seed = '') {
  let h = 0; for (let i = 0; i < seed.length; i++) h = (h * 31 + seed.charCodeAt(i)) % 360;
  return h;
}
function bg(localPath, root, seed = '') {
  const ok = imgOk(localPath);
  if (ok) return `class="bg" style="background-image:url('${root}${ok}')"`;
  const h = hueOf(seed);
  // deterministic cinematic "title-card" gradient, varied per review
  return `class="bg titlecard" style="background:` +
    `radial-gradient(120% 120% at 30% 20%, hsl(${h} 30% 16%), hsl(${(h + 40) % 360} 25% 7%) 70%)"`;
}

function head(title, root, desc = '') {
  return `<!DOCTYPE html>
<html lang="en"><head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(title)}</title>
<meta name="description" content="${esc(desc)}">
<link rel="icon" type="image/png" href="${root}assets/img/ltc-logo.png">
<link rel="stylesheet" href="${root}assets/css/style.css">
</head><body>
<div class="progress"></div>
${nav(root, title)}`;
}

function nav(root, active = '') {
  const items = SECTIONS.map(([slug, label]) => {
    const href = slug === 'about' ? `${root}about/index.html` : `${root}${slug}/index.html`;
    const on = active.toLowerCase().includes(label.toLowerCase()) ? ' class="active"' : '';
    return `<li><a href="${href}"${on}>${label}</a></li>`;
  }).join('');
  return `<header class="nav">
  <a class="brand" href="${root}index.html"><img class="brand-mark" src="${root}assets/img/ltc-logo.png" alt="" aria-hidden="true">Late<b>Title</b>Card</a>
  <button class="nav-toggle" aria-label="Menu">&#9776;</button>
  <ul>${items}</ul>
</header>`;
}

function footer(root) {
  return `<footer class="footer"><div class="wrap">
  <span class="brand">Late<b style="color:var(--accent)">Title</b>Card &copy;</span>
  <span>Founded 2014 &middot; Restored ${new Date().getFullYear()} from the Internet Archive</span>
  <a href="${root}about/index.html">About</a>
</div></footer>
<script src="${root}assets/js/main.js"></script>
</body></html>`;
}

function ringRow(score) {
  if (!score) return '';
  if (score.pct == null) return `<div class="score"><div class="ring" style="--p:100"><span>${esc(score.label)}</span></div></div>`;
  return `<div class="score"><div class="ring" data-p="${score.pct}"><span>${esc(score.num)}<small>/${esc(score.den)}</small></span></div></div>`;
}

function pageLink(p, root) { return `${root}${p.category}/${p.slug}/index.html`; }

function rowItem(p, root) {
  const score = parseScore(p.score);
  return `<li class="row">
    <a class="thumb" href="${pageLink(p, root)}"><div ${bg(heroOf(p), root, p.slug)}></div></a>
    <div style="flex:1">
      <div class="cat">${esc(p.categoryLabel)}</div>
      <h3><a href="${pageLink(p, root)}">${esc(p.title)}</a></h3>
      <p>${esc(p.excerpt || '')}</p>
    </div>
    ${ringRow(score)}
  </li>`;
}

function tile(p, root) {
  return `<a class="tile" href="${pageLink(p, root)}">
    <div ${bg(heroOf(p), root, p.slug)}></div>
    <div class="t"><div class="cat">${esc(p.categoryLabel)}</div><h3>${esc(p.title)}</h3></div>
  </a>`;
}

async function emit(rel, html) {
  const dir = path.join(SITE, rel);
  await mkdir(dir, { recursive: true });
  await writeFile(path.join(dir, 'index.html'), html, 'utf8');
}

// ---- sort data ----
const byDate = [...pages].sort((a, b) => parseDate(b.date) - parseDate(a.date));
const reviews = byDate.filter((p) => p.category === 'movies' || p.category === 'videogames');
const news = byDate.filter((p) => p.category === 'articles' || p.category === 'podcast');
const withHero = byDate.filter((p) => heroOf(p));

// =================== HOME ===================
{
  const root = '';
  const feat = withHero.find((p) => /batman-arkham-knight/.test(p.slug)) || withHero[0] || byDate[0];
  const tiles = withHero.filter((p) => p !== feat).slice(0, 6);
  const html = head('LateTitleCard — Film, TV, Games & Tech Criticism', root,
    'Concrete, passionate critiques of film, television, video games and technology. Founded 2014.') +
  `<section class="hero">
    <div ${bg(heroOf(feat), root, feat.slug)}></div>
    <div class="wrap"><div class="inner">
      <p class="kicker">${esc(feat.categoryLabel)} Review</p>
      <h1>${esc(feat.title)}</h1>
      <p class="dek">${esc(feat.subtitle || feat.excerpt || '')}</p>
      <p class="meta">${esc(feat.date || '')}${feat.author ? ' &middot; By ' + esc(feat.author) : ''}</p>
      <p style="margin-top:22px"><a class="backlink" style="color:var(--accent)" href="${pageLink(feat, root)}">Read the review &rarr;</a></p>
    </div></div>
  </section>
  <div class="wrap">
    <section class="section">
      <div class="section-head"><h2>Featured</h2></div>
      <div class="tiles">${tiles.map((p) => tile(p, root)).join('')}</div>
    </section>
    <section class="section">
      <div class="cols">
        <div>
          <div class="section-head"><h2>Reviews</h2><a href="${root}movies/index.html">All reviews &rarr;</a></div>
          <ul class="list">${reviews.slice(0, 8).map((p) => rowItem(p, root)).join('')}</ul>
        </div>
        <aside class="aside">
          <div class="section-head"><h2>News</h2></div>
          <ul class="list">${news.slice(0, 5).map((p) => rowItem(p, root)).join('')}</ul>
          <h3>The Archive</h3>
          <p class="note">LateTitleCard ran from 2014–2016. Every review here was recovered from the
          Internet Archive and rebuilt. The old live box-office feed (Rotten Tomatoes) was retired.</p>
        </aside>
      </div>
    </section>
  </div>` + footer(root);
  await emit('.', html);
}

// =================== SECTION LISTINGS ===================
const SECTION_META = {
  movies: ['Movies', 'Film reviews, from blockbusters to the quietly brilliant.'],
  videogames: ['Video Games', 'Game reviews across every console and genre.'],
  articles: ['News', 'Trailers, announcements and the occasional hot take.'],
  podcast: ['Podcast', 'The Late Title Card Podcast.'],
  tv: ['TV', 'Television coverage.'],
};
for (const [cat, [label, blurb]] of Object.entries(SECTION_META)) {
  const root = '../';
  const items = byDate.filter((p) => p.category === cat);
  const body = items.length
    ? `<ul class="list">${items.map((p) => rowItem(p, root)).join('')}</ul>`
    : `<p style="color:var(--muted);padding:30px 0">No archived entries were recovered for this section.</p>`;
  const html = head(`${label} — LateTitleCard`, root, blurb) +
  `<div class="wrap">
    <div class="page-head"><h1>${esc(label)}</h1><p>${esc(blurb)}</p></div>
    <section class="section" style="padding-top:24px">${body}</section>
  </div>` + footer(root);
  await emit(cat, html);
}

// =================== ABOUT ===================
function cleanAbout(html) {
  const $ = cheerio.load(html, null, false);
  $('img').remove();                       // drop hot-linked/broken external logos
  $('[style]').removeAttr('style');
  $('a[href]').each((_, a) => {            // external links open safely
    const $a = $(a); const href = $a.attr('href') || '';
    if (/^https?:/i.test(href)) $a.attr('target', '_blank').attr('rel', 'noopener');
  });
  return $.html();
}
{
  const root = '../';
  const html = head('About — LateTitleCard', root, 'About LateTitleCard.') +
  `<div class="wrap"><article class="about">
    <h1>About</h1>
    ${about ? cleanAbout(about.body) : '<p>LateTitleCard was founded in 2014.</p>'}
    <a class="backlink" href="${root}index.html">&larr; Back home</a>
  </article></div>` + footer(root);
  await emit('about', html);
}

// =================== ARTICLE / COVER STORY PAGES ===================
// Drop figures whose images weren't recovered; prefix surviving asset paths with root.
function processBody(bodyHtml, root) {
  const $ = cheerio.load(bodyHtml, null, false);
  $('figure').each((_, fig) => {
    const $fig = $(fig);
    if ($fig.find('iframe').length) return; // keep video embeds
    const $img = $fig.find('img').first();
    const src = $img.attr('src') || '';
    if (!src || !haveImgs.has(path.basename(src))) { $fig.remove(); return; }
    $img.attr('src', root + src);
    $img.attr('loading', 'lazy');
  });
  // any stray inline imgs
  $('img').each((_, im) => {
    const $im = $(im); const src = $im.attr('src') || '';
    if (src.startsWith('assets/')) {
      if (haveImgs.has(path.basename(src))) $im.attr('src', root + src);
      else $im.closest('p,figure').remove();
    }
  });
  return $.html();
}

function wrapReveals(bodyHtml) {
  // add .reveal to top-level paragraphs and figures, and .full to standalone figures
  return bodyHtml
    .replace(/<figure(\s[^>]*)?>/g, (m, attrs = '') => {
      const cls = (attrs.match(/class="([^"]*)"/) || [])[1] || '';
      const isFloat = /wy-figure-(right|left|medium)/.test(cls);
      const extra = isFloat ? '' : ' full';
      const newCls = (cls + ' reveal' + extra).trim();
      attrs = attrs.replace(/class="[^"]*"/, '').trim();
      return `<figure class="${newCls}"${attrs ? ' ' + attrs : ''}>`;
    })
    .replace(/<p>/g, '<p class="reveal">');
}

for (const p of pages) {
  const root = '../../';
  const score = parseScore(p.score);
  let coverScore = '';
  if (score) {
    coverScore = score.pct == null
      ? `<div class="bigscore"><b>${esc(score.label)}</b></div>`
      : `<div class="bigscore"><b>${esc(score.num)}/${esc(score.den)}</b><small>SCORE</small></div>`;
  }

  let main;
  if (p.category === 'podcast') {
    const L = p.links || {};
    main = `<div class="podcast-block reveal">
      ${p.audio && haveImgs.has(path.basename(p.audio)) ? `<audio controls src="${root}${p.audio}"></audio>` : '<p style="color:var(--muted)">Audio could not be recovered from the archive.</p>'}
      <div class="pcast-links">
        ${p.audio && haveImgs.has(path.basename(p.audio)) ? `<a class="dl" href="${root}${p.audio}" download>Download</a>` : ''}
        ${L.itunes ? `<a class="it" href="${esc(L.itunes)}" target="_blank" rel="noopener">iTunes</a>` : ''}
        ${L.rss ? `<a class="rss" href="${esc(L.rss)}" target="_blank" rel="noopener">RSS</a>` : ''}
      </div>
    </div>`;
  } else {
    main = `<div class="story"><div class="body">${wrapReveals(processBody(p.body || '', root))}</div></div>`;
  }

  const html = head(`${p.title} — LateTitleCard`, root, p.excerpt) +
  `<section class="cover">
    <div ${bg(heroOf(p), root, p.slug)}></div>
    <div class="inner">
      <div class="cat">${esc(p.categoryLabel)}${p.category !== 'articles' && p.category !== 'podcast' ? ' Review' : ''}</div>
      <h1>${esc(p.title)}</h1>
      ${p.subtitle && p.subtitle !== p.title ? `<p class="dek">${esc(p.subtitle)}</p>` : ''}
      ${coverScore}
      <p class="byline">${p.author ? 'By <b>' + esc(p.author) + '</b>' : ''}${p.author && p.date ? ' &middot; ' : ''}${esc(p.date || '')}</p>
    </div>
    <div class="scroll-cue">Scroll &darr;</div>
  </section>
  <div class="wrap">
    ${main}
    <div style="max-width:var(--readw);margin:0 auto;padding-bottom:40px">
      <a class="backlink" href="${root}${p.category}/index.html">&larr; More ${esc((SECTION_META[p.category] || [p.categoryLabel])[0])}</a>
    </div>
  </div>` + footer(root);
  await emit(`${p.category}/${p.slug}`, html);
}

console.log(`Generated: home, ${Object.keys(SECTION_META).length} sections, about, ${pages.length} articles.`);
console.log(`Images present: ${haveImgs.size}. Pages with hero: ${withHero.length}/${pages.length}.`);
