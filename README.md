# FARO

Find real cafes, dining venues, bars, dessert shops, malls and scenic places near a selected location. React/TypeScript, Vite, Tailwind, Leaflet and Zustand power the client; Express provides the API. Favorites, itineraries and personal journals stay in browser localStorage. There are no accounts or server-side journal storage.

## Run locally

Use Node.js 22 and npm. From the repository root:

```sh
npm run install:all
npm start
```

Frontend: http://localhost:3000. Express: http://localhost:5000. Vite proxies `/api` to port 5000. If you change `PORT`, update the Vite proxy too.

## Providers and credentials

OpenStreetMap discovery works without a key. Covered searches use the packaged Metro Manila venue snapshot; other searches use live providers. Copy `.env.local.example` to **root `.env.local`**, which is ignored by Git. Keep real keys there or in deployment environment variables. The server loads root `.env.local`, root `.env`, then `server/.env`, without overriding existing environment variables.

```dotenv
PORT=5000
FOURSQUARE_API_KEY=
FOURSQUARE_PREMIUM=false
GOOGLE_PLACES_API_KEY=
WIKIMEDIA_CONTACT=
```

- **OSM:** worldwide Overpass mirrors at overpass-api.de and overpass.private.coffee. Queries cover nodes, ways and relations, including `shop=mall`, parks, gardens, nature reserves, recreation grounds, viewpoints and beaches. Category-specific requests use narrower selectors unless an all-category response is already cached. Only named places with real coordinates are returned. A name search is escaped as literal text. Open status is unknown unless confirmed (OSM `24/7` is supported; other opening-hours expressions are displayed without guessing the current status).
- **Foursquare:** optional backup using the current Places API (`places-api.foursquare.com`, version `2025-06-17`) and a Bearer service API key. Pro fields are requested by default. Set `FOURSQUARE_PREMIUM=true` only when your account can access ratings, price, hours, photos and tips. A Pro-only response can legitimately lack that metadata. See [Foursquare setup and API reference](https://docs.foursquare.com/fsq-developers-places/reference/place-search).
- **Google:** optional backup using **Places API (New)**, including Nearby/Text Search, Place Details and Photo Media. Enable that API and billing for the server-side key. An older Legacy-only key may need reconfiguration. See [Google Places API setup](https://developers.google.com/maps/documentation/places/web-service/get-api-key).

Venue photos load lazily, independently of search, with no paid key or new account required for Wikimedia Commons. OSM `wikimedia_commons=File:...` links resolve through Commons imageinfo to a small thumbnail and file credit/license/source. Wikidata P18 is used only for a single image on an exact-name item with one precise coordinate within 150 m of the venue; ambiguous items are skipped. Ordinary OSM image URLs, category links, stock photos and name-only matches are never used. Supported reuse terms are CC BY, CC BY-SA, CC0 and public domain with identifiable authorship; unknown or restricted terms are withheld. Photos are resized without cropping. Expand the photo credit to see attribution, source and license links. Configured provider photos retain their provider attribution. Rows without a usable photo stay compact; details say **Photo unavailable**. The bounded image cache and in-flight request sharing avoid duplicate lookups.

## Search behavior and reliability

1. When the whole search circle is inside the packaged coverage rectangle, query the local spatial index immediately, applying existing radius/category/cuisine/keyword/metadata filters. No Overpass, paid provider, or photo request is needed. Empty indexed matches are successful empty searches. Indexed current opening status is unknown even for a saved `24/7` expression, since hours may have changed since the extract. Rating/price/open filters therefore exclude unknown snapshot metadata.
2. A boundary search starts with indexed matches and supplements them with live OSM, then configured Foursquare and Google if fewer than five usable live matches are available. If supplementation fails, keep indexed results and disclose partial coverage. Outside coverage, keep the existing live OSM → configured backups flow. Apply the same supported metadata filters to each provider's results before merging.
3. Deduplicate exact provider IDs and conservatively match the same name/address at nearby entrances. Keep original provider IDs in `providerRefs`. Different chain branches and units are retained; ambiguous duplicates can remain rather than risk deleting a real branch.
4. Return venue records immediately after search providers finish. Optional image requests never block the search response. The client debounces edits and has one request path for explicit submission and retry; superseded responses are ignored.

The requested radius and filters never widen automatically. Unknown scalar metadata is `null`, including rating, rating count, price and opening status. An Open Now filter requires `true`; price and rating filters require known values. Cuisine matching requires source tags/types, not guesses based on the venue's name. Occasion and subjective vibe metadata is rarely supplied by these providers, so those filters can return no matches. Price-based vibes use known prices. No ambiance, reviews, hours, ratings or prices are invented.

Searches distinguish results, successful empties and provider failures. A failed provider cannot prove there are no matching places. Partial failures are disclosed. Failures offer retry without changing the search.

Caches are bounded and process-local: up to 200 raw OSM responses for two minutes, 100 equivalent-search snapshots for ten minutes (fresh for two), 3,000 venue records for lazy images for ten minutes, and 500 image resolutions for one hour. Raw successful empty responses are separate from failures. Filtered empties never poison another cuisine/category search. Concurrent equivalent requests share an in-flight request. Worldwide mirrors race; pending HTTP requests are aborted after a winner. Region-only mirrors are not used to establish an empty search.

During a provider outage, a recent successful equivalent search can be reused with a visible **last updated** timestamp. The browser also retains at most 20 successful searches for ten minutes for network failures. These caches do not survive process/browser reloads and are not shared across serverless instances. Provider result limits (50 Foursquare / 20 Google per request) mean search is not exhaustive.

Details use the venue's `provider` and original `providerId`; OSM IDs include their element type, e.g. `relation/123`. Failed details return **Additional details unavailable**. The UI retains the search result's real name, address and coordinates and clears the previous venue's details. Legacy `mock_place_` favorites, itinerary entries and journal records remain saved and are labeled **unverified**. User notes, personal ratings, dates and stop notes are preserved. Legacy records never enter live search results or provider lookups. `server/mockData.js` is retained only as historical fixture data and is not imported at runtime.

For indexed OSM IDs, a failed live details lookup instead returns the index's known address, coordinates, tags, contact and opening-hours expression, with its data date. Photos can also resolve from indexed tags without a preceding live lookup. Personal browser storage is unchanged.

## Packaged Metro Manila snapshot

The prepared snapshot contains **17,480 venues**, **646,996 compressed bytes** (about 632 KiB), from the real Geofabrik Philippines extract dated **2026-12-03 23:00:51 UTC**, generated **2026-12-04**. Coverage is WGS84 west **120.90**, south **14.32**, east **121.15**, north **14.85**. This is a service rectangle including neighboring areas, not an administrative NCR polygon. The import reported zero incomplete candidate geometries. OSM completeness and tag accuracy still vary.

The read-only gzip JSON file is `server/data/metro-manila.json.gz`, loaded relative to the server module in development and Vercel. It retains original OSM IDs so saved places still resolve. See [snapshot format, source, ODbL attribution and refresh commands](server/data/README.md). Only the processed file is packaged. The 616 MB raw extract, importer and test fixtures are excluded from deployment. The root build verifies the snapshot before building the frontend. No persistent `/tmp` storage is used. Missing/unreadable runtime data logs `snapshot_unavailable` and permits live search.

## Commons diagnostics

The deployed path is browser → `/api/places/image?provider=osm&providerId=...` → Express → Commons/Wikidata. The browser then loads the credited thumbnail from Wikimedia's returned image host. No Commons API credentials or name-based image search are involved. Vercel rewrites keep `/api/` requests on `api/[...path].js`.

Set **`WIKIMEDIA_CONTACT`** to a real public operator contact URL or email, or set **`WIKIMEDIA_USER_AGENT`** to a complete identifying string such as `FARO/2.1 (https://your-site/contact)`. With no explicit setting, Vercel's production/deployment system URL is used as the application URL. Locally, a missing contact is reported as a configuration failure. Wikimedia calls for meaningful client identification with contact information; see its [access policy](https://www.mediawiki.org/wiki/Wikimedia_APIs/Access_policy) and [rate-limit guidance](https://www.mediawiki.org/wiki/Wikimedia_APIs/Rate_limits). The former client string had no contact information; this is a plausible cause of 403s, not proof of the cause on a particular Vercel deployment. Shared egress IP limits, 429s, timeouts and invalid responses remain possible.

Structured `upstream` logs record provider, HTTP status, content type, duration and category (`forbidden`, `rate_limit`, `timeout`, `unexpected_format`, `network_error`, etc.). They omit API keys, request URLs/configurations and raw upstream bodies. Overpass mirror diagnostics remain separate from valid empties. API responses distinguish `photoStatus: available | no_eligible_photo | transient_failure`; transient photo failures are never stored in the definitive image cache or browser photo cache. The HTTP image endpoint is `no-store`. Two concurrent Wikimedia requests and a bounded queue limit bursts; 403/429/backoff requests honor cooldown/Retry-After. Supported photos and definitive misses use the existing bounded cache and in-flight sharing. Details offer photo retry; failed photos keep rows compact.

A successful HTTP 200 can still mean a deleted Commons file, ambiguous Wikidata identity, or unsupported reuse terms. These are not provider outages. Live verification found OSM's SM City Molino file link missing, while `node/1318753524` (SM Foodcourt, SM Southmall branch) resolved to a JPEG with SuperArticleGuy's CC BY-SA 4.0 credit and source link. The thumbnail returned HTTP 200. This verifies live API/photo bytes; browser decoding and presentation still require the Preview checks below.

## API

- `GET /api/places` (aliases `/api/places/search`, `/api/places/nearby`): `lat`, `lng`, `radius` in meters (1–25,000), `category`, `cuisine`, `occasion`, `vibe`, `minRating`, comma-separated `priceLevels`, `onlyOpenNow`, `keyword`, `sort=nearest|name`, `pageSize` (default 40, maximum 100), and optional `cursor`. Returns the page in `results`, global `total`, and `nextCursor` (`null` at the end).
- `GET /api/places/map`: the same search/sort, plus `bounds=west,south,east,north` and `zoom=0..22`. Returns viewport/radius intersection matches as `places`, counted `clusters`, and viewport `total`. At most 160 venue/aggregate records are returned, independent of list pagination. Selected pins may add one overlay, and the search-origin pin is separate.
- `GET /api/places/random`: the same active search, plus `surpriseCategory`, `maxPrice` (0 means any), and `maxDistanceKm`. Chooses uniformly from all eligible resolved matches, returning one `place` or `null`; it never broadens filters or falls back to the first list page.
- `GET /api/places/details?provider=osm&providerId=relation%2F123` (also `foursquare` and `google`). Never falls through to another provider or generated data.
- `GET /api/places/image?provider=osm&providerId=node%2F123`: optional lazy image for a recently returned venue, or an explicit null image when unavailable.
- `GET /api/places/photo?photoRef=...`: Google photo media proxy; the API key stays on the server.
- `GET /api/geocode?address=...`: Nominatim geocoding.
- `GET /api/health`: server status and booleans indicating configured providers; never includes credentials.

Search responses include `status: results | empty | failed | stale`, `results`, `providers`, `updatedAt`, `degraded`, `stale` and provider diagnostics. Failures return HTTP 503; valid empty searches return HTTP 200. Unknown hours are `null`; absent photo/review collections are empty arrays. Invalid searches return HTTP 400.

## Discovery performance and UX phases

1. **Pagination:** radius, filters, deduplication and global sorting run on the full eligible set before slicing 40 records. Equal sort values use the original stable venue ID as a tie-breaker. Load more appends, retains rows after failure, and offers inline retry. Search and sort changes reset/cancel paging; generation checks reject obsolete responses. Up to 30 resolved sets are retained for ten minutes, so paging, viewport queries and Surprise Me reuse provider data. Covered snapshot cursors can be reproduced on another serverless instance using the same snapshot. An expired live cursor returns HTTP 409 with a refresh action rather than silently re-querying providers or mixing pages. Explicit search/retry still revalidates through the existing discovery freshness/outage policy.
2. **Map:** settled pan/zoom/resize events trigger a separate debounced request. It uses the visible bounds intersected with the original filtered search circle, without moving the list or changing its search. Wide views use Web Mercator grid aggregates with accurate counts; clicking them zooms to their members. Smaller views return individual venues, including venues beyond the first list page. Previous relevant markers remain while updating; canceled/obsolete viewports cannot replace newer results. Both panes remain mounted, selection survives List/Map changes, and list scroll is remembered independently.
3. **UX:** location and radius remain visible, with “Use my location” and “Choose a city or neighborhood” together in the location menu. The existing browser storage remembers the last location. Active filter chips can be removed individually or cleared. Sorting and counts wrap at narrow widths; mobile controls account for safe-area insets. The selected map preview shows name, known distance, plan action and details. Empty-filter actions and outage retry actions are distinct. Lazy Commons photos/credits, snapshot date, Saved, visit plan and journal remain intact.

Baseline and after measurements use **14.5654, 121.0366, 5,000 m**, no filters, and the same snapshot SHA-256. Before: **4,393 records**, **3,042,266 bytes**, **628 ms** local HTTP + JSON parsing. After: **40 of 4,393**, **28,205 bytes**, **67 ms** in the recorded local run. A modeled **900×600 px, zoom 15** map viewport returns **113 records** (24 individual venues + 89 aggregates), representing **1,035 matching venues**, in **28,960 bytes**. The old map received all 4,393 venue records. These counts describe component inputs/Leaflet marker records, not manually observed DOM nodes; visible cluster icons can be fewer. Browser first-paint time was not measured. App debounce and map settling are additional to API latency, and individual local timings vary.

`node server/check-discovery-performance.js` checks the snapshot checksum, repeats the after measurement, walks all **110 pages** and verifies **4,393 unique venues** without skipped/duplicate IDs or live provider calls. See `server/rockwell-baseline.json` and `server/rockwell-comparison.json`. Tests cover failed/late Load more, global sorting/filtering, random selection beyond page one, viewport bounds/aggregation counts, pan/zoom cancellation, scroll memory and existing saved/planned venue actions. The phases were checked in order before continuing. The final suites contain **31 backend and 9 client tests**.

Browser access reported “browser access host is unavailable”; therefore phone-width layout, actual scroll restoration, keyboard/touch interactions, image presentation and browser first paint remain manual/Preview checks. No Vercel CLI/build artifact was available locally. The root production build still validates the unchanged 17,480-venue gzip and the function's explicit `server/data/**` inclusion; raw extracts, fixtures and performance reports are excluded from deployment.

After an authorized Preview deployment, repeat the Rockwell search and check **40 of 4,393**, Load more through the last page, and global Name sorting. Block a next-page request and confirm rows remain with inline retry. On a 320–390 px phone viewport, scroll the list, switch Map/List twice, and check the restored position and safe-area toggle. Pan/zoom and verify at most 160 map records per response with exact counts; select a venue absent from page one, open details, save it and add it to a plan. Check geolocation denial/manual location entry, remembered location after reload, individual filter removal/Clear filters, keyboard focus, no horizontal page overflow, snapshot date and Commons credit/source links. Use throttling to check that old viewport/page responses cannot overwrite a new filter/search. After local authorized `vercel build`, run `node server/verify-vercel-artifact.js` to verify the actual function bundle. No commit, push or deployment was performed for these phases.

## Verification

```sh
npm run typecheck --prefix client
npm test --prefix client
npm test --prefix server
npm run build --prefix client
node server/check-live.js
```

The automated suites use controlled responses at the HTTP API boundary and test search success, empty data, outages, filtered fallback, unknown metadata, deduplication, provider-specific details, stale-cache isolation/expiry, Overpass selectors and mirror failures. Client tests exercise debounce/submission/retry, cancellation/late responses, snapshot expiry and preservation of legacy saved records. They do not require real provider credentials.

Photo tests cover Commons attribution and license validation, absent/broken links, ambiguous Wikidata items, shared lookups, provider attribution and saved-venue lookup after search-cache expiry. For isolated manual UI checks, run `node server/preview-discovery.js` after building and open `http://127.0.0.1:5056`. This test-only harness supplies three clearly labeled fixtures, delays photos four seconds, and accepts `empty` or `outage` as search keywords. It is not connected to production search.

Verification on 2026-12-04: TypeScript, root production build, 25 backend tests and 6 client tests pass. Snapshot tests include an actual binary PBF fixture, original ID/category/tag preservation, covered empties, boundary/outside outages, strict metadata filtering and indexed details fallback. The existing slow-image test verifies venue responses while a photo request is indefinitely pending. Client rendering checks include photo author, license and Commons source links. Automated checks do not verify browser image decoding.

Run `node server/check-snapshot.js` for real packaged data with controlled live-provider outages. Recorded local results in `server/snapshot-check-results.json`: 5 km around SM Megamall returned 4,009 unique matching venues in 618 ms (1,060 ms including cold startup), malls 65 in 42 ms, Korean cuisine 79 in 42 ms, with zero live calls. Covered empty returned 200; boundary outage kept 5,764 indexed matches and partial-coverage notice; outside outage returned 503. These are local timings, not Vercel performance claims. Run `node server/check-commons.js` with `WIKIMEDIA_CONTACT` set to repeat the live Commons check; it writes `server/commons-check-results.json`. Fixture suites require no network. The older `live-check-results.json` remains separate.

`check-live.js` measures API time to first venue records, unique matching venues, and providers for all venues, malls and Korean cuisine within 5 km of SM Megamall (14.5844, 121.0568). It prints diagnostics/metrics and records them in `server/live-check-results.json`, never credentials. Failed searches record unknown coverage and time to first results as `null`, alongside the measured failure-response time. Network failures and missing keys must not be interpreted as zero venue coverage.

## Deploy on Vercel

`vercel.json` builds `client/dist` and serves the Express app through `api/[...path].js`, with a 60-second function limit. Set optional provider credentials in Vercel environment variables. No keys belong in frontend code or tracked configuration. Verify `/api/health` and `/api/places` after deployment.

The function explicitly includes `server/data/**`. `.vercelignore` and function exclusions keep raw extracts, importer scripts and fixtures out of the deployment. Dependencies are installed once by `installCommand`; the build validates the snapshot and builds the client without reinstalling over a running local Vite/esbuild process. Vercel CLI and a linked local Vercel project were unavailable here, so the actual Vercel function artifact has not been inspected. After an authorized `vercel build`, run `node server/verify-vercel-artifact.js` to require a byte-identical packaged index and reject raw extracts/test files. No push, merge or deployment was performed.

### Vercel Preview verification (after authorization)

1. Prepare/refresh the index locally using the commands in `server/data/README.md`. Run `npm run snapshot:verify`, backend/client tests and the production build. Include the prepared gzip file when authorizing a commit or upload. Set a real `WIKIMEDIA_CONTACT` for Preview. If using local Vercel tooling, run `vercel pull --environment=preview`, then `vercel build`, then `node server/verify-vercel-artifact.js`; creating a Preview deployment is a separate authorized step.
2. On the authorized Preview URL, open `/api/health`: require `snapshot.available: true`, venue count 17,480 and the expected data date/bounds. In Runtime Logs, there should be no `snapshot_unavailable` event.
3. Open `/api/places?lat=14.5844&lng=121.0568&radius=5000`. Require `mode: snapshot`, `snapshotCoverage: full`, dated real venues including SM Megamall, and only a snapshot diagnostic (no Overpass wait). Repeat with `&category=mall` and `&cuisine=korean`. The current file yields 4,009 / 65 / 79 unique matches. Check the quiet data-date/OSM attribution label in the UI. Network timing on a new function instance is the Preview cold-start measurement.
4. Add `&keyword=faro_no_such_venue_739128`: require HTTP 200 and `status: empty`, with the radius unchanged. For a boundary search use `/api/places?lat=14.5844&lng=121.14&radius=12000`: require indexed results plus live supplementation; if live providers fail, require `partialCoverage: true`, HTTP 200 when indexed matches exist, and the partial-coverage notice with Retry. For outside coverage use `/api/places?lat=10.3&lng=123.9&radius=5000`: require live results or the normal outage/retry state, with no snapshot label. Forced outages are reproducible locally through `check-snapshot.js`; Preview outage behavior needs an observed or controlled upstream outage, not a claim based on a healthy response.
5. Open `/api/places/image?provider=osm&providerId=node%2F1318753524`. Require `photoStatus: available`, `imageSource: Wikimedia`, SuperArticleGuy credit, CC BY-SA 4.0 license/source URLs and a thumbnail URL. Search near SM Southmall (`lat=14.4332&lng=121.0103`, radius 1 km), select SM Foodcourt, and check the thumbnail and expandable credit/source in both the list and details. Inspect both the image API and the separate Wikimedia thumbnail request. A valid JSON API response with a blocked JPEG request is a browser/CDN/image-host issue, not a failed venue search.
6. Compare `/api/places/image?provider=osm&providerId=way%2F451510463`: the currently missing file returns `no_eligible_photo` and `photoReason: missing_file`; its row stays compact. For actual 403/429/timeout responses, require `transient_failure`, inspect safe `upstream` log fields, retry after the cooldown, and confirm venue results remain visible. Browser request blocking can check thumbnail-load failure and the details retry state; controlled API tests cover upstream failure recovery. Also verify a venue with no linked photo stays compact.
7. Save a venue, add it to the visit plan, open its details and journal, and switch mobile List/Map. Existing browser favorites, plans and notes should remain intact. Confirm author/license/source text is readable and links open correctly. These browser/Preview checks remain to be completed; no live deployment access was used in this change.
