// Optional manual integration check. Never prints credentials or provider bodies.
const { once } = require('node:events');
const fs = require('node:fs');
const path = require('node:path');
const { createApp } = require('./server');
async function run() {
  const server = createApp().listen(0, '127.0.0.1');
  await once(server, 'listening');
  const configured = { osm: true, foursquare: Boolean(process.env.FOURSQUARE_API_KEY), google: Boolean(process.env.GOOGLE_PLACES_API_KEY) };
  console.log(JSON.stringify({ configured }));
  const measurements = [];
  let successes = 0;
  try {
    for (const [label, query] of [['all', 'category=all'], ['malls', 'category=mall'], ['korean', 'cuisine=korean']]) {
      const start = performance.now();
      const response = await fetch(`http://127.0.0.1:${server.address().port}/api/places?lat=14.5844&lng=121.0568&radius=5000&${query}`);
      const payload = await response.json();
      if (payload.status === 'results' || payload.status === 'empty') successes++;
      const completed = payload.status === 'results' || payload.status === 'empty';
      const responseTimeMs = Math.round(performance.now() - start);
      const measurement = { search: label, radiusMeters: 5000, httpStatus: response.status, status: payload.status,
        responseTimeMs, timeToFirstResultsMs: payload.results.length ? responseTimeMs : null,
        uniqueMatchingVenues: completed ? new Set(payload.results.map(p => p.id)).size : null,
        providers: payload.providers, updatedAt: payload.updatedAt, diagnostics: payload.diagnostics };
      measurements.push(measurement);
      console.log(JSON.stringify(measurement));
    }
  } finally {
    fs.writeFileSync(path.join(__dirname, 'live-check-results.json'), JSON.stringify({ checkedAt: new Date().toISOString(), configured, measurements }, null, 2) + '\n');
    server.closeAllConnections(); await new Promise(resolve => server.close(resolve));
  }
  if (!successes) process.exitCode = 2;
}
run().catch(error => { console.error(error.code || error.message); process.exitCode = 1; });
