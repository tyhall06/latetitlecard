// Parse archived LateTitleCard pages into structured JSON + image download list.
import { readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import crypto from 'node:crypto';
import * as cheerio from 'cheerio';

const ARCHIVE = path.resolve('archive');
const manifest = JSON.parse(await readFile(path.join(ARCHIVE, '_manifest.json'), 'utf8'));

const SITE = 'http://www.latetitlecard.com';
const audios = new Map(); // originalUrl -> { url, timestamp, file }
function localAudio(src, timestamp) {
  if (!src) return null;
  let url = src.startsWith('http') ? src : SITE + src;
  if (!audios.has(url)) {
    const hash = crypto.createHash('md5').update(url).digest('hex').slice(0, 12);
    audios.set(url, { url, timestamp, file: `${hash}.mp3` });
  }
  return 'assets/img/' + audios.get(url).file;
}

const images = new Map(); // originalUrl -> { url, timestamp, file }
function localImage(url, timestamp) {
  if (!url) return null;
  url = url.trim();
  if (!url || url.startsWith('data:')) return null;
  // normalise protocol-relative / archive-prefixed urls back to original
  url = url.replace(/^\/\//, 'https://');
  const key = url;
  if (!images.has(key)) {
    const hash = crypto.createHash('md5').update(key).digest('hex').slice(0, 12);
    const ext = (url.match(/\.(jpg|jpeg|png|gif|webp)(?=$|[?=])/i)?.[1] || 'jpg').toLowerCase();
    images.set(key, { url: key, timestamp, file: `${hash}.${ext}` });
  }
  return 'assets/img/' + images.get(key).file;
}

const CONTENT_RE = /^latetitlecard\.com\/(movies|videogames|articles|podcast)\/[^/]+$/;
const CATEGORY = {
  movies: { label: 'Movie', section: 'movies' },
  videogames: { label: 'Video Game', section: 'videogames' },
  articles: { label: 'News', section: 'articles' },
  podcast: { label: 'Podcast', section: 'podcast' },
};

const text = (el) => el.text().replace(/\s+/g, ' ').trim();

function cleanBody($, $article, timestamp) {
  // Rewrite figures/images to local; produce a normalised node list.
  $article.find('img').each((_, img) => {
    const $img = $(img);
    const src = $img.attr('data-resize-src') || $img.attr('src');
    const local = localImage(src, timestamp);
    if (local) $img.attr('src', local); else $img.remove();
    $img.removeAttr('data-resize-src').removeAttr('data-img-width').removeAttr('data-img-height');
  });
  // Unwrap any link that just wraps an image (keep the img); strip dead webhook links
  $article.find('a').each((_, a) => {
    const $a = $(a);
    const href = $a.attr('href') || '';
    if ($a.find('img').length || /webhook-uploads/.test(href)) $a.replaceWith($a.html());
  });
  // Normalise youtube/embedly iframes -> clean youtube embed url
  $article.find('iframe').each((_, ifr) => {
    const $ifr = $(ifr);
    let src = $ifr.attr('src') || '';
    let yt = src.match(/youtube\.com\/embed\/([A-Za-z0-9_-]+)/);
    if (!yt) {
      const m = decodeURIComponent(src).match(/youtube\.com\/(?:embed\/|watch\?v=)([A-Za-z0-9_-]+)/);
      if (m) yt = m;
    }
    if (yt) {
      $ifr.attr('src', `https://www.youtube.com/embed/${yt[1]}`);
      $ifr.removeAttr('width').removeAttr('height').removeAttr('class')
          .removeAttr('scrolling').removeAttr('style');
      $ifr.attr('loading', 'lazy');
      $ifr.attr('allowfullscreen', '');
      $ifr.closest('figure').addClass('ltc-video');
    }
  });
  // Drop empty paragraphs (just <br> or whitespace)
  $article.find('p').each((_, p) => {
    const $p = $(p);
    if (!text($p) && !$p.find('img,iframe').length) $p.remove();
  });
  return $article.html().trim();
}

const pages = [];
for (const m of manifest) {
  if (!m.file) continue;
  if (!CONTENT_RE.test(m.key)) continue;
  if (/\/page-\d+$/.test(m.key)) continue; // pagination listing, not content
  const slugMatch = m.key.match(CONTENT_RE);
  const category = slugMatch[1];
  const slug = m.key.split('/').pop();
  const html = await readFile(path.join(ARCHIVE, m.file), 'utf8');
  const $ = cheerio.load(html);
  const isPodcast = category === 'podcast';
  if (!$('article').length && !isPodcast) continue; // listing/other page, skip

  const $hero = $('#articleHero');
  const heroStyle = $hero.attr('style') || '';
  const heroUrl = (heroStyle.match(/url\(['"]?([^'")]+)['"]?\)/) || [])[1];
  const heroLocal = localImage(heroUrl, m.timestamp);

  const $heroText = $hero.find('.content-b').first();
  const title = text($heroText.find('h2').first());
  const subtitle = text($heroText.find('h3').first());
  // dates / author live in h4
  let date = '', author = '';
  $heroText.find('h4').each((_, h) => {
    const t = text($(h));
    if (/^By\b/i.test(t)) author = t.replace(/^By\s*/i, '').trim();
    else if (t) date = t;
  });
  const score = text($hero.find('.circle h2').first()) || null;

  let body, excerpt, audio = null, links = null;
  if (isPodcast) {
    const audioSrc = $('.pCastAudio audio').attr('src') || $('audio').attr('src');
    audio = localAudio(audioSrc, m.timestamp);
    links = {};
    $('.pCastItems a').each((_, a) => {
      const $a = $(a);
      const label = text($a).toLowerCase();
      let href = $a.attr('href') || '';
      if (/download/.test(label)) { links.download = audio; }
      else if (/itunes/.test(label)) links.itunes = href;
      else if (/rss/.test(label)) links.rss = href.startsWith('http') ? href : SITE + href;
    });
    excerpt = subtitle && subtitle !== title ? subtitle : 'Late Title Card Podcast';
  } else {
    const $article = $('article').first();
    body = cleanBody($, $article, m.timestamp);
    const firstPara = text($article.find('p').first()) || subtitle;
    excerpt = (firstPara || subtitle || '').slice(0, 180);
  }

  pages.push({
    key: m.key, slug, category,
    categoryLabel: CATEGORY[category].label,
    section: CATEGORY[category].section,
    url: `${category}/${slug}/`,
    title, subtitle, date, author, score,
    hero: heroLocal,
    excerpt,
    body,
    audio, links,
    timestamp: m.timestamp,
  });
}

// About page (raw article html, lightly cleaned)
const aboutM = manifest.find((m) => m.key === 'latetitlecard.com/about');
let about = null;
if (aboutM?.file) {
  const $ = cheerio.load(await readFile(path.join(ARCHIVE, aboutM.file), 'utf8'));
  const $article = $('article').first();
  $article.find('[style]').removeAttr('style');
  about = { title: 'About', body: $article.html().trim() };
}

pages.sort((a, b) => a.title.localeCompare(b.title));
await writeFile('build/data.json', JSON.stringify({ pages, about }, null, 2));
await writeFile('build/images.json', JSON.stringify([...images.values()], null, 2));
await writeFile('build/audio.json', JSON.stringify([...audios.values()], null, 2));

console.log(`Parsed ${pages.length} content pages.`);
console.log('By category:', Object.fromEntries(
  Object.keys(CATEGORY).map((c) => [c, pages.filter((p) => p.category === c).length])));
console.log(`Scores: ${pages.filter((p) => p.score).length} | Images to fetch: ${images.size}`);
console.log('Missing hero:', pages.filter((p) => !p.hero).map((p) => p.slug));
