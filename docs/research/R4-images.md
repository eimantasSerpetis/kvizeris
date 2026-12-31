# R4: Image sourcing

**Answer:** query Wikimedia Commons by keyword, take licence and author from its `extmetadata`, download the file once,
and commit a resized WebP to `data/media/images/<question-id>.webp` so the game reads local files only (D013, D002). [I]

## 1. Wikimedia Commons API — keyless [E]
Search + metadata in one call: `https://commons.wikimedia.org/w/api.php?action=query&generator=search&gsrsearch=filetype:bitmap%20Vilnius&gsrnamespace=6&gsrlimit=10&prop=imageinfo&iiprop=url|extmetadata&format=json`
By known title: `https://commons.wikimedia.org/w/api.php?action=query&titles=File:Vilnius_Old_Town.jpg&prop=imageinfo&iiprop=url|extmetadata&format=json`
- Keys verified in a live response: `imageinfo[0].url` (original download), `descriptionurl` (file page), and under
  `extmetadata`: `LicenseShortName` ("CC BY-SA 3.0"), `LicenseUrl`, `Artist` (HTML link), `Credit`, `UsageTerms`,
  `License` (`cc-by-sa-3.0`), `AttributionRequired`. Adding `iiurlwidth=1280` also returns `thumburl`. [E]
- Send a descriptive `User-Agent` (`<client>/<version> (<contact>)`); generic agents such as `curl` get 403. [E]
- `generator=search` currently answers `{ "error": { "code": "cirrussearch-too-busy-error" } }`
  for every query (HTTP 200, no `query.pages`), so the CLI's primary topic resolver is the
  Wikipedia page-image API instead: `https://en.wikipedia.org/w/api.php?action=query&titles=<topic>&prop=pageimages&piprop=thumbnail|name&pithumbsize=1280&format=json&formatversion=2`
  gives the page's lead image as `pageimage`, and that file's metadata is then read from
  Commons by title (`action=query&titles=File:<pageimage>&prop=imageinfo&iiprop=url|extmetadata&iiurlwidth=1280`).
  The Commons search stays as the fallback when the page has no `pageimage` or its entry is
  unusable, and its `error` body is surfaced as a warning rather than reported as zero hits.
  [E live Wikipedia + Commons response for `--topic "Bengal tiger"`, fix batch 9]
- Live responses now serve the `iiurlwidth=1280` `thumburl` from `https://thumb.wikimedia.org/...`
  (not `upload.wikimedia.org`) and append tracking parameters (`utm_source`, `utm_campaign`,
  `utm_content`) to `thumburl` and `descriptionurl`. The CLI therefore allows three https hosts —
  `commons.wikimedia.org`, `upload.wikimedia.org` and `thumb.wikimedia.org` — and strips `utm_*`
  parameters from both URLs before storing them in a question. [E live API response, S21 pilot
  question `geografija-607`]
- Limits: 10 req/min unidentified, 200 req/min with a compliant User-Agent; serial requests, concurrency ≤ 3, honour `Retry-After` on 429. [E]

## 2. Other sources [E]
- **Openverse** `https://api.openverse.org/v1/images/?q=vilnius` — no key, returns `license`, `license_url`, `creator`, `attribution`, `url`; anonymous search only 10/day (100/min burst).
- **Unsplash** — access key required and its guidelines require hotlinking API URLs, so it cannot work offline.
- **Pexels** — API key required; its docs page returned 403 to fetching, so terms are unverified here.
[I] Commons is the only one of the three that is keyless, licence-clean and gives attribution in the same response.

## 3. Licence fields → R2 `source` [I]
`source.text` ← `Artist` (HTML stripped) · `source.url` ← `descriptionurl` · `source.license` ← `LicenseShortName` (keep `LicenseUrl` as the deed link, `License` as a machine filter). Save raw `extmetadata` beside the image so attribution can be re-read without a network call.

## 4. Storage [I]
- `data/media/images/<question-id>.webp` as R2 proposes; file name is the question id — no spaces, no source name.
- One WebP, 1280 px wide, for a 1080p TV; sharp re-encodes while resizing.
- Commit the WebPs (a few hundred kB each) because the game has no network (D013, D002). Keep originals out of git — download into a `.gitignore`d `media-cache/`.

## 5. Download + resize in Node: sharp
sharp 0.35.6, Apache-2.0, 970 058 bytes unpacked, Node ≥ 20.9, bundled libvips. [E registry.npmjs.org/sharp/latest]
One script, `scripts/fetch-image.mjs`: takes `--id` and `--title`, calls the API once with a fixed User-Agent, fetches `url`, resizes to 1280 px WebP at the R2 path, prints the `source` block. [I]

**Sources:** [E] commons.wikimedia.org/w/api.php (live) · mediawiki.org/wiki/API:Imageinfo · foundation.wikimedia.org/wiki/Policy:User-Agent_policy · mediawiki.org/wiki/API:Etiquette · mediawiki.org/wiki/Wikimedia_APIs/Rate_limits · api.openverse.org/v1/images/ · unsplash.com/documentation · registry.npmjs.org/sharp/latest

## Recommendation
Use Wikimedia Commons only — keyless, licence metadata and attribution in one response. Search with the
`generator=search` + `imageinfo` URL above, send a descriptive User-Agent and one request at a time; download once and
resize to a 1280 px WebP with sharp (Apache-2.0, ~0.97 MB unpacked), committed at `data/media/images/<question-id>.webp`.
Fill the R2 `source` from `LicenseShortName`, `LicenseUrl`, `Artist` and `descriptionurl`. Skip Openverse (10/day
anonymous), Unsplash (forced hotlinking) and Pexels (API key).
