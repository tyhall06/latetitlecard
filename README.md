# LateTitleCard 3.0

**Live:** https://tyhall06.github.io/latetitlecard/

A modern, static rebuild of **latetitlecard.com** (2014–2016), restored from the
Internet Archive's Wayback Machine. Every recoverable review, news post, podcast,
score, byline, date and image was pulled from the archive and rebuilt into a fast,
responsive, host-anywhere static site — with the review pages reimagined as
immersive, scroll-driven "cover stories" (the original Pitchfork-inspired ambition).

## Preview it locally
```
node serve.mjs
# open http://localhost:8080
```
Or just double-click `site/index.html` (links use relative paths, so it works from
the file system too).

## Deploy it (free, permanent)
The whole site is the static `site/` folder — no server, no database, nothing that
can "lose everything" again.

- **Netlify / Cloudflare Pages:** drag-and-drop the `site/` folder.
- **GitHub Pages:** push `site/` to a repo and enable Pages.

## How it was built (the `build/` pipeline)
| Step | Script | What it does |
|------|--------|--------------|
| 1 | `build/1-fetch.mjs` | Lists every archived page (CDX API) and downloads the raw HTML into `archive/`. |
| 2 | `build/2-parse.mjs` | Parses each page into structured JSON (`build/data.json`) + an image manifest. |
| 3 | `build/3-assets.mjs` | Resolves & downloads recoverable image/audio files from Wayback into `site/assets/img/`. |
| 3b | `build/3b-listing-images.mjs` | Harvests per-review thumbnails from well-crawled 2014–16 listing pages. |
| 5 | `build/5-live-images.mjs` | Re-fetches images at full resolution from Google's live CDN (the big quality win). |
| 4 | `build/4-generate.mjs` | Generates the final static site into `site/` (run last). |

Re-run any step with `node build/<script>`. Re-running step 3 skips files already
downloaded, and step 4 regenerates all HTML from `build/data.json`.

## What was recoverable
- **All 32 review/news/podcast pages** that the Wayback Machine ever captured — full
  text, scores, dates and bylines — are restored. (Several titles that appeared only as
  links in old listing pages, e.g. *Snowpiercer*, *John Wick*, *Gone Girl*, were never
  archived as actual pages, so no content exists to restore.)
- **All 32 reviews have a high-resolution hero image, and 51 of 54 in-article photos
  are restored.** Key insight: the images were hosted on Google's CDN
  (`googleusercontent.com`/`ggpht.com`), which *still serves them years later* — so
  `build/5-live-images.mjs` fetches the originals live at ~1600px, bypassing the
  archive entirely. (Google caps requests above ~1600px, so that's the max.) Any image
  that can't be fetched falls back to a per-review cinematic "title card" gradient.
- **Podcast audio** (2 MP3s) still pending — the files live only on the Wayback Machine
  (their domain is dead) and archive.org was rate-limiting/503-ing during the rebuild.
  Re-run `node build/3-assets.mjs` later to retry; it skips files already downloaded.

## Notes
- The original live "box office" sidebar pulled from a Rotten Tomatoes feed that no
  longer exists, so it's been replaced with an archival note.
- Original CMS: **Webhook**. Original authors: Tyler Hall & Matt Whitesides.
  Original repo reference: https://github.com/mattwhitesides/LateTitleCard
- Fonts are self-hosted (`site/assets/fonts/`) so nothing depends on an external CDN.
