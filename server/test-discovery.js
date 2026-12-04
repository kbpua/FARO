const { test } = require('node:test');
const assert = require('node:assert/strict');
const { once } = require('node:events');
const { createApp } = require('./server');
const { parseSearch, createDiscovery, mergePlaces, applyFilters } = require('./discovery');
const { normalizeFsq, normalizeGoogle } = require('./providers');
const { BoundedCache } = require('./cache');
const defaults = () => parseSearch({});
function venue(id = 'node/1', changes = {}) {
  return { id, provider: 'osm', providerId: id, providerRefs: [{ provider: 'osm', providerId: id }],
    verification: 'live', source: 'OpenStreetMap', name: 'Real Cafe', address: '10 Test Street',
    lat: 14.5844, lng: 121.0568, rating: null, totalRatings: null, priceLevel: null, openNow: null,
    category: 'cafe', categories: ['cafe'], cuisine: 'italian', distance: 0, types: ['cafe'], ...changes };
}
async function boundary(overrides, fn) {
  const server = createApp({ snapshot: null, keys: () => ({}), ...overrides }).listen(0, '127.0.0.1');
  await once(server, 'listening');
  const get = async (path, options) => {
    const res = await fetch(`http://127.0.0.1:${server.address().port}${path}`, options);
    return { status: res.status, data: await res.json() };
  };
  try { return await fn(get); }
  finally { server.closeAllConnections(); await new Promise(resolve => server.close(resolve)); }
}
test('API returns live records with explicit unknowns before any optional image request', async () => {
  let imageCalls = 0;
  let releaseImage, imageStarted;
  const startedImage = new Promise(resolve => { imageStarted = resolve; });
  await boundary({ osm: async () => ({ results: [venue()] }), image: async () => { imageCalls++; imageStarted(); return new Promise(resolve => { releaseImage = resolve; }); } }, async get => {
    const started = Date.now();
    const { status, data } = await get('/api/places');
    assert.equal(status, 200);
    assert.equal(data.status, 'results');
    assert.equal(data.results[0].providerId, 'node/1');
    for (const key of ['rating', 'totalRatings', 'priceLevel', 'openNow']) assert.equal(data.results[0][key], null);
    assert.equal(imageCalls, 0);
    assert.ok(Date.now() - started < 1000, 'venues must not wait for the indefinitely slow image service');
    const image = get('/api/places/image?provider=osm&providerId=node%2F1');
    await startedImage;
    const whilePhotoIsPending = await get('/api/places?radius=1234');
    assert.equal(whilePhotoIsPending.data.status, 'results');
    assert.equal(imageCalls, 1);
    releaseImage({ imageUrl: 'data:image/svg+xml,test', imageSource: 'placeholder' });
    await image;
  });
});
test('API distinguishes legitimate empty data from outage and never generates places', async () => {
  await boundary({ osm: async () => ({ results: [] }) }, async get => {
    const { status, data } = await get('/api/places');
    assert.equal(status, 200); assert.equal(data.status, 'empty'); assert.deepEqual(data.results, []);
    assert.equal(data.mode, 'live');
  });
  await boundary({ osm: async () => { throw new Error('down'); } }, async get => {
    const { status, data } = await get('/api/places');
    assert.equal(status, 503); assert.equal(data.status, 'failed'); assert.deepEqual(data.results, []);
  });
});
test('fallback runs after rating/cuisine/open/price filters and preserves radius', async () => {
  let called = 0;
  const fsq = venue('foursquare:original', { provider: 'foursquare', providerId: 'original', providerRefs: [{ provider: 'foursquare', providerId: 'original' }], rating: 4.7, priceLevel: 2, openNow: true });
  await boundary({ keys: () => ({ FOURSQUARE_API_KEY: 'controlled-test-key' }),
    osm: async () => ({ results: Array.from({ length: 8 }, (_, i) => venue(`node/${i + 1}`)) }),
    foursquare: async params => {
      called++; assert.equal(params.radius, 1234); assert.equal(params.cuisine, 'italian');
      return [fsq, { ...fsq, id: 'wrong-cuisine', cuisine: 'korean' }, { ...fsq, id: 'closed', openNow: false }, { ...fsq, id: 'unknown-price', priceLevel: null }];
    },
  }, async get => {
    const { data } = await get('/api/places?radius=1234&minRating=4.5&cuisine=italian&onlyOpenNow=true&priceLevels=2');
    assert.equal(called, 1); assert.equal(data.results.length, 1); assert.equal(data.results[0].providerId, 'original');
    assert.deepEqual(data.providers, ['foursquare']);
  });
});
test('fallback outages cannot be described as a successful empty search', async () => {
  await boundary({ keys: () => ({ GOOGLE_PLACES_API_KEY: 'controlled-test-key' }), osm: async () => ({ results: [] }), google: async () => { throw Error('down'); } }, async get => {
    const { status, data } = await get('/api/places'); assert.equal(status, 503); assert.equal(data.status, 'failed');
  });
});
test('outages reuse only bounded recent equivalent successful searches, with original timestamp', async () => {
  let clock = 1000000, down = false;
  const discover = createDiscovery({ osm: async () => { if (down) throw Error('down'); return { results: [venue()] }; }, keys: () => ({}), now: () => clock, freshMs: 1, staleMs: 100 });
  await boundary({ discover }, async get => {
    const first = (await get('/api/places')).data;
    clock += 2; down = true;
    const stale = (await get('/api/places')).data;
    assert.equal(stale.status, 'stale'); assert.equal(stale.updatedAt, first.updatedAt); assert.equal(stale.results.length, 1);
    const different = await get('/api/places?cuisine=korean'); assert.equal(different.status, 503); assert.equal(different.data.results.length, 0);
    clock += 101;
    assert.equal((await get('/api/places')).status, 503);
  });
});
test('dedup keeps provenance and distinct chain branches', () => {
  const a = venue();
  const duplicate = venue('google:g1', { provider: 'google', providerId: 'g1', providerRefs: [{ provider: 'google', providerId: 'g1' }] });
  const branch = venue('google:g2', { provider: 'google', providerId: 'g2', providerRefs: [{ provider: 'google', providerId: 'g2' }], address: 'Unit 2, 10 Test Street' });
  const otherBranch = venue('google:g3', { provider: 'google', providerId: 'g3', providerRefs: [{ provider: 'google', providerId: 'g3' }], lng: 121.06 });
  const merged = mergePlaces([a, duplicate, branch, otherBranch]);
  assert.equal(merged.length, 3); assert.equal(merged[0].providerRefs.length, 2);
});
test('filters require known values and exact radius, including coordinates at zero', () => {
  assert.equal(parseSearch({ lat: '0', lng: '0' }).lat, 0);
  assert.throws(() => parseSearch({ radius: '999999' }));
  assert.equal(applyFilters([venue()], { ...defaults(), onlyOpenNow: true }).length, 0);
  assert.equal(applyFilters([venue()], { ...defaults(), minRating: 4 }).length, 0);
  assert.equal(applyFilters([venue()], { ...defaults(), priceLevels: [2] }).length, 0);
  assert.equal(applyFilters([venue('mock_place_1')], defaults()).length, 0);
  assert.equal(applyFilters([venue('node/2', { lat: 15 })], defaults()).length, 0);
});
test('details dispatch uses the selected provider and original ID, never another provider or mock data', async () => {
  const calls = [];
  const lookup = provider => async id => { calls.push([provider, id]); return { ...venue(), provider, providerId: id, photos: [], reviews: [], openingHours: null }; };
  await boundary({ keys: () => ({ FOURSQUARE_API_KEY: 'test', GOOGLE_PLACES_API_KEY: 'test' }), osmDetails: lookup('osm'), foursquareDetails: lookup('foursquare'), googleDetails: lookup('google') }, async get => {
    for (const [provider, providerId] of [['osm', 'relation/10'], ['foursquare', 'abc123'], ['google', 'ChIJabc']]) {
      const response = await get(`/api/places/details?provider=${provider}&providerId=${encodeURIComponent(providerId)}`);
      assert.equal(response.status, 200); assert.equal(response.data.details.providerId, providerId);
    }
    assert.deepEqual(calls, [['osm', 'relation/10'], ['foursquare', 'abc123'], ['google', 'ChIJabc']]);
    assert.equal((await get('/api/places/details?provider=osm&providerId=mock_place_1')).status, 400);
  });
  await boundary({ osmDetails: async () => { throw Error('down'); } }, async get => {
    const response = await get('/api/places/details?provider=osm&providerId=node/1');
    assert.equal(response.status, 503); assert.equal(response.data.details, null); assert.equal(response.data.error, 'Additional details unavailable');
  });
});
test('provider adapters normalize current IDs and do not invent absent metadata or coordinates', () => {
  const fsq = normalizeFsq({ fsq_place_id: 'fsq1', name: 'Coffee', latitude: 0, longitude: 0, categories: [{ name: 'Coffee Shop' }] }, { lat: 0, lng: 0 });
  assert.equal(fsq.providerId, 'fsq1'); assert.equal(fsq.category, 'cafe'); assert.equal(fsq.rating, null); assert.equal(fsq.openNow, null);
  assert.equal(normalizeFsq({ fsq_place_id: 'bad', name: 'Missing location' }), null);
  const google = normalizeGoogle({ id: 'g1', displayName: { text: 'Mall' }, location: { latitude: 0, longitude: 0 }, types: ['shopping_mall'], priceLevel: 'PRICE_LEVEL_FREE', rating: 0, userRatingCount: 0 });
  assert.equal(google.providerId, 'g1'); assert.equal(google.priceLevel, 0); assert.equal(google.rating, 0); assert.equal(google.totalRatings, 0); assert.equal(google.openNow, null);
});
test('cache capacity and expiry are bounded', () => {
  let clock = 0;
  const cache = new BoundedCache(2, 10, () => clock);
  cache.set('a', 1); cache.set('b', 2); cache.set('c', 3);
  assert.equal(cache.get('a'), null); assert.equal(cache.entries.size, 2);
  clock = 11; assert.equal(cache.get('c'), null);
});
test('configured provider adapters use current search/details APIs and preserve original IDs', async () => {
  const axios = require('axios');
  const oldGet = axios.get, oldPost = axios.post;
  const { searchFoursquare, detailsFoursquare, searchGoogle, detailsGoogle } = require('./providers');
  const calls = [];
  const fsqData = { fsq_place_id: 'original-fsq', name: 'Italian Cafe', latitude: 14.5844, longitude: 121.0568, categories: [{ name: 'Italian Restaurant' }] };
  const googleData = { id: 'original-google', displayName: { text: 'Real Mall' }, formattedAddress: 'Test address', location: { latitude: 14.5844, longitude: 121.0568 }, types: ['shopping_mall'] };
  try {
    axios.get = async (url, config) => {
      calls.push({ url, config });
      if (url.includes('foursquare')) return { data: url.endsWith('/search') ? { results: [fsqData] } : fsqData };
      return { data: googleData };
    };
    axios.post = async (url, body, config) => { calls.push({ url, body, config }); return { data: { places: [googleData] } }; };
    const fsq = await searchFoursquare({ ...defaults(), cuisine: 'italian' }, 'test-key');
    assert.equal(fsq[0].providerId, 'original-fsq');
    assert.equal((await detailsFoursquare('original-fsq', 'test-key')).openingHours, null);
    const google = await searchGoogle({ ...defaults(), category: 'mall' }, 'test-key');
    assert.equal(google[0].providerId, 'original-google');
    assert.equal((await detailsGoogle('original-google', 'test-key')).openNow, null);
    assert.equal(calls[0].config.headers.Authorization, 'Bearer test-key');
    assert.equal(calls[0].config.headers['X-Places-Api-Version'], '2025-06-17');
    assert.match(calls[0].config.params.fields, /fsq_place_id/);
    assert.equal(calls[1].url, 'https://places-api.foursquare.com/places/original-fsq');
    assert.equal(calls[2].url, 'https://places.googleapis.com/v1/places:searchNearby');
    assert.deepEqual(calls[2].body.includedTypes, ['shopping_mall']);
    assert.equal(calls[2].body.locationRestriction.circle.radius, 5000);
    assert.equal(calls[3].url, 'https://places.googleapis.com/v1/places/original-google');
    assert.ok(calls.every(c => !c.url.includes('test-key')));
  } finally { axios.get = oldGet; axios.post = oldPost; }
});
test('Overpass boundary covers relations, malls, scenic tags; filter empties cannot poison raw cache; errors are not empties', async () => {
  const axios = require('axios');
  const original = axios.post;
  let captured, calls = 0;
  try {
    axios.post = async (_url, body) => {
      calls++; captured = new URLSearchParams(body).get('data');
      return { data: { elements: [
        { type: 'relation', id: 100, center: { lat: 14.5844, lon: 121.0568 }, tags: { name: 'Real Mall', shop: 'mall' } },
        { type: 'way', id: 101, center: { lat: 14.5844, lon: 121.0568 }, tags: { name: 'Garden', leisure: 'garden' } },
        { type: 'node', id: 102, lat: 14.5844, lon: 121.0568, tags: { name: 'Pizza', amenity: 'restaurant', cuisine: 'italian' } },
      ] } };
    };
    delete require.cache[require.resolve('./overpass')];
    const osm = require('./overpass');
    const params = { lat: 14.5844, lng: 121.0568, radius: 5000 };
    assert.equal((await osm.searchPlacesOverpass({ ...params, cuisine: 'korean' })).results.length, 0);
    assert.equal((await osm.searchPlacesOverpass(params)).results.length, 3);
    assert.equal(calls, 2, 'second filter must reuse raw cache, not return a poisoned negative');
    assert.ok(captured.includes('nwr')); assert.ok(captured.includes('mall')); assert.ok(captured.includes('garden'));
    assert.equal((await osm.searchPlacesOverpass({ ...params, category: 'mall' })).results[0].providerId, 'relation/100');
    assert.equal((await osm.searchPlacesOverpass({ ...params, category: 'scenic' })).results.length, 1);
    assert.match(osm.buildOverpassQuery({ ...params, keyword: '";.*\\x' }), /\\\"/);
    const details = await osm.getPlaceDetailsOverpass('relation/100'); assert.equal(details.priceLevel, null); assert.equal(details.openingHours, null);
    axios.post = async () => ({ data: { elements: [] } });
    assert.equal((await osm.searchPlacesOverpass({ ...params, lat: 1 })).results.length, 0);
    axios.post = async () => { throw Error('offline'); };
    await assert.rejects(osm.searchPlacesOverpass({ ...params, lat: 2 }));
    axios.post = async () => ({ data: { elements: [], remark: 'runtime error: timeout' } });
    await assert.rejects(osm.searchPlacesOverpass({ ...params, lat: 3 }));
  } finally { axios.post = original; }
});
