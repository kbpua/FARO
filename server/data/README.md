# Metro Manila OSM venue index

`metro-manila.json.gz` is the only processed data file required by the function. It is a derived OpenStreetMap database, © OpenStreetMap contributors, under [ODbL 1.0](https://opendatacommons.org/licenses/odbl/1-0/). Source: [Geofabrik Philippines](https://download.geofabrik.de/asia/philippines.html). Attribution: https://www.openstreetmap.org/copyright.

Coverage is the rectangle west 120.90°, south 14.32°, east 121.15°, north 14.85° (WGS84). It deliberately includes adjacent areas and is not an NCR administrative polygon. Inclusion is based on each venue's representative coordinate. Nodes retain their OSM coordinates; ways and relations use bounding-box centers of complete member geometry, matching the existing Overpass center convention. Invalid/incomplete geometries are skipped and counted in metadata.

The gzip JSON schema has `version: 1`, `metadata`, and `venues` tuples `[elementType, originalId, latitude, longitude, tags]`. It records the PBF header's replication timestamp, generation timestamp, source SHA-256, source URL, coverage, coordinate method, license, attribution, and venue count. The runtime rebuilds a small spatial grid in memory on cold start. No runtime database writes or persistent `/tmp` files are required.

Refresh from the repository root:

```sh
npm ci --prefix server
npm run snapshot:download --prefix server
npm run snapshot:import --prefix server -- ../imports/philippines-latest.osm.pbf
npm run snapshot:verify
npm test --prefix server
```

The downloader saves the original extract and checksum provenance under ignored `imports/`. To reproduce a previous import, retain those two source files privately and pass the same PBF to `snapshot:import`; venue content is deterministic for that file (generation time differs). The importer uses three streaming passes and up to 4 GB of Node heap for Philippines geometry assembly. It keeps named cafes, restaurants/fast food/food courts, bars/pubs/beer gardens, bakeries/ice cream, malls, parks/gardens/nature reserves/recreation grounds/viewpoints/beaches. Classification uses FARO's existing OSM mapper. Address, cuisine, opening hours, contact, website, category, Wikidata and Commons tags are retained; user/contributor metadata and unrelated tags are dropped. Ratings, prices, review counts, and current open status remain unknown.

Review the generated file and its metadata together. Refresh before deployment when fresher venue data is needed; nothing downloads the Philippines extract during Vercel builds. Track the processed gzip file in source control when authorizing a commit/deployment. Do not track the full extract or deploy fixtures. The root production build verifies the processed index before building the client. Runtime startup still permits live providers if an index is missing/unreadable and logs `snapshot_unavailable`.
