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

OpenStreetMap discovery works without a key. Copy `.env.local.example` to **root `.env.local`**, which is ignored by Git. Keep real keys there or in deployment environment variables. This older checkout also contains a tracked `server/.env`; do not put credentials in that tracked file. The server loads root `.env.local`, root `.env`, then `server/.env`, without overriding existing environment variables.

```dotenv
PORT=5000
FOURSQUARE_API_KEY=
FOURSQUARE_PREMIUM=false
GOOGLE_PLACES_API_KEY=
```

- **OSM:** worldwide Overpass mirrors at overpass-api.de and overpass.private.coffee. Queries cover nodes, ways and relations, including `shop=mall`, parks, gardens, nature reserves, recreation grounds, viewpoints and beaches. Category-specific requests use narrower selectors unless an all-category response is already cached. Only named places with real coordinates are returned. A name search is escaped as literal text. Open status is unknown unless confirmed (OSM `24/7` is supported; other opening-hours expressions are displayed without guessing the current status).
- **Foursquare:** optional backup using the current Places API (`places-api.foursquare.com`, version `2025-06-17`) and a Bearer service API key. Pro fields are requested by default. Set `FOURSQUARE_PREMIUM=true` only when your account can access ratings, price, hours, photos and tips. A Pro-only response can legitimately lack that metadata. See [Foursquare setup and API reference](https://docs.foursquare.com/fsq-developers-places/reference/place-search).
- **Google:** optional backup using **Places API (New)**, including Nearby/Text Search, Place Details and Photo Media. Enable that API and billing for the server-side key. An older Legacy-only key may need reconfiguration. See [Google Places API setup](https://developers.google.com/maps/documentation/places/web-service/get-api-key).

Venue photos load lazily, independently of search, with no paid key or new account required for Wikimedia Commons. OSM `wikimedia_commons=File:...` links resolve through Commons imageinfo to a small thumbnail and file credit/license/source. Wikidata P18 is used only for a single image on an exact-name item with one precise coordinate within 150 m of the venue; ambiguous items are skipped. Ordinary OSM image URLs, category links, stock photos and name-only matches are never used. Supported reuse terms are CC BY, CC BY-SA, CC0 and public domain with identifiable authorship; unknown or restricted terms are withheld. Photos are resized without cropping. Expand the photo credit to see attribution, source and license links. Configured provider photos retain their provider attribution. Rows without a usable photo stay compact; details say **Photo unavailable**. The bounded image cache and in-flight request sharing avoid duplicate lookups.

## Search behavior and reliability

1. Search OSM and apply the requested category, cuisine, radius, rating, price, open status, occasion and vibe filters.
2. If fewer than five usable unique venues remain, try configured Foursquare, then Google if still needed. Apply the same supported metadata filters to each provider's results before merging.
3. Deduplicate exact provider IDs and conservatively match the same name/address at nearby entrances. Keep original provider IDs in `providerRefs`. Different chain branches and units are retained; ambiguous duplicates can remain rather than risk deleting a real branch.
4. Return venue records immediately after search providers finish. Optional image requests never block the search response. The client debounces edits and has one request path for explicit submission and retry; superseded responses are ignored.

The requested radius and filters never widen automatically. Unknown scalar metadata is `null`, including rating, rating count, price and opening status. An Open Now filter requires `true`; price and rating filters require known values. Cuisine matching requires source tags/types, not guesses based on the venue's name. Occasion and subjective vibe metadata is rarely supplied by these providers, so those filters can return no matches. Price-based vibes use known prices. No ambiance, reviews, hours, ratings or prices are invented.

Searches distinguish results, successful empties and provider failures. A failed provider cannot prove there are no matching places. Partial failures are disclosed. Failures offer retry without changing the search.

Caches are bounded and process-local: up to 200 raw OSM responses for two minutes, 100 equivalent-search snapshots for ten minutes (fresh for two), 3,000 venue records for lazy images for ten minutes, and 500 image resolutions for one hour. Raw successful empty responses are separate from failures. Filtered empties never poison another cuisine/category search. Concurrent equivalent requests share an in-flight request. Worldwide mirrors race; pending HTTP requests are aborted after a winner. Region-only mirrors are not used to establish an empty search.

During a provider outage, a recent successful equivalent search can be reused with a visible **last updated** timestamp. The browser also retains at most 20 successful searches for ten minutes for network failures. These caches do not survive process/browser reloads and are not shared across serverless instances. Provider result limits (50 Foursquare / 20 Google per request) mean search is not exhaustive.

Details use the venue's `provider` and original `providerId`; OSM IDs include their element type, e.g. `relation/123`. Failed details return **Additional details unavailable**. The UI retains the search result's real name, address and coordinates and clears the previous venue's details. Legacy `mock_place_` favorites, itinerary entries and journal records remain saved and are labeled **unverified**. User notes, personal ratings, dates and stop notes are preserved. Legacy records never enter live search results or provider lookups. `server/mockData.js` is retained only as historical fixture data and is not imported at runtime.

## API

- `GET /api/places` (aliases `/api/places/search`, `/api/places/nearby`): `lat`, `lng`, `radius` in meters (1–25,000), `category`, `cuisine`, `occasion`, `vibe`, `minRating`, comma-separated `priceLevels`, `onlyOpenNow`, `keyword`.
- `GET /api/places/details?provider=osm&providerId=relation%2F123` (also `foursquare` and `google`). Never falls through to another provider or generated data.
- `GET /api/places/image?provider=osm&providerId=node%2F123`: optional lazy image for a recently returned venue, or an explicit null image when unavailable.
- `GET /api/places/photo?photoRef=...`: Google photo media proxy; the API key stays on the server.
- `GET /api/geocode?address=...`: Nominatim geocoding.
- `GET /api/health`: server status and booleans indicating configured providers; never includes credentials.

Search responses include `status: results | empty | failed | stale`, `results`, `providers`, `updatedAt`, `degraded`, `stale` and provider diagnostics. Failures return HTTP 503; valid empty searches return HTTP 200. Unknown hours are `null`; absent photo/review collections are empty arrays. Invalid searches return HTTP 400.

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

Verification on 2026-12-04: TypeScript, production build, 17 backend tests and 6 client tests passed. Live Commons API access returned HTTP 403; no live Commons venue photo was verified. Desktop/mobile end-to-end interaction checks remain unverified because browser control was interrupted by user activity and screenshot capture did not reliably match the target window. Automated checks cover rendering and store/search/API behavior, not browser layout or image decoding.

`check-live.js` measures API time to first venue records, unique matching venues, and providers for all venues, malls and Korean cuisine within 5 km of SM Megamall (14.5844, 121.0568). It prints diagnostics/metrics and records them in `server/live-check-results.json`, never credentials. Failed searches record unknown coverage and time to first results as `null`, alongside the measured failure-response time. Network failures and missing keys must not be interpreted as zero venue coverage.

## Deploy on Vercel

`vercel.json` builds `client/dist` and serves the Express app through `api/[...path].js`, with a 60-second function limit. Set optional provider credentials in Vercel environment variables. No keys belong in frontend code or tracked configuration. Verify `/api/health` and `/api/places` after deployment.
