const { BoundedCache } = require('./cache');
const { matchesCuisine, haversine } = require('./overpass');
const { describeFailure } = require('./diagnostics');

function parseSearch(query) {
  const numeric = (key, fallback) => query[key] === undefined || query[key] === '' ? fallback : Number(query[key]);
  const params = {
    lat: numeric('lat', 14.5844), lng: numeric('lng', 121.0568), radius: numeric('radius', 5000),
    category: String(query.category || query.type || 'all'), cuisine: String(query.cuisine || 'all'),
    occasion: String(query.occasion || 'all'), vibe: String(query.vibe || 'All Vibes'),
    minRating: numeric('minRating', 0), priceLevels: String(query.priceLevels || '').split(',').filter(Boolean).map(Number),
    onlyOpenNow: query.onlyOpenNow === true || query.onlyOpenNow === 'true', keyword: String(query.keyword || query.query || '').trim(),
  };
  if (![params.lat, params.lng, params.radius, params.minRating, ...params.priceLevels].every(Number.isFinite) ||
    Math.abs(params.lat) > 90 || Math.abs(params.lng) > 180 || params.radius <= 0 || params.radius > 25000 ||
    params.minRating < 0 || params.minRating > 5 || params.priceLevels.some(p => !Number.isInteger(p) || p < 0 || p > 4) ||
    !['all', 'cafe', 'restaurant', 'rooftop', 'dessert', 'mall', 'scenic'].includes(params.category) || params.keyword.length > 200) {
    throw new Error('Invalid search coordinates, radius, or filters');
  }
  params.priceLevels = [...new Set(params.priceLevels)].sort();
  return params;
}
function applyFilters(places, p) {
  return places.filter(place => {
    if (place.verification !== 'live' || place.id.startsWith('mock_place_') || !place.providerId) return false;
    if (!Number.isFinite(place.lat) || !Number.isFinite(place.lng) || haversine(p.lat, p.lng, place.lat, place.lng) * 1000 > p.radius) return false;
    if (!place.category) return false;
    if (p.category !== 'all' && !(place.categories || [place.category]).includes(p.category)) return false;
    if (matchesCuisine(place.cuisine, p.cuisine) !== true) return false;
    if (p.keyword && !place.name.toLowerCase().includes(p.keyword.toLowerCase())) return false;
    if (p.minRating > 0 && (place.rating === null || place.rating < p.minRating)) return false;
    if (p.priceLevels.length && (place.priceLevel === null || !p.priceLevels.includes(place.priceLevel))) return false;
    if (p.onlyOpenNow && place.openNow !== true) return false;
    if (p.occasion !== 'all' && place.occasion !== p.occasion) return false;
    if (p.vibe !== 'All Vibes') {
      if (p.vibe === 'Budget-Friendly ($)') { if (place.priceLevel === null || place.priceLevel > 1) return false; }
      else if (p.vibe === 'Special Occasion ($$$)') { if (place.priceLevel === null || place.priceLevel < 3) return false; }
      else if (place.vibe !== p.vibe) return false;
    }
    return true;
  });
}
const normalizeName = value => value.toLowerCase().normalize('NFKC').replace(/[^\p{L}\p{N}]/gu, '');
function mergePlaces(places) {
  const result = [], byRef = new Map(), byName = new Map();
  const refKey = ref => JSON.stringify([ref.provider, ref.providerId]);
  for (const place of places) {
    const name = normalizeName(place.name);
    const candidates = byName.get(name) || [];
    const existing = byRef.get(refKey(place)) || candidates.find(p =>
      (p.provider !== place.provider || (p.provider === 'osm' && p.providerId.split('/')[0] !== place.providerId.split('/')[0])) &&
      (p.categories || [p.category]).some(category => (place.categories || [place.category]).includes(category)) &&
      haversine(p.lat, p.lng, place.lat, place.lng) < 0.02 &&
      ((!p.address || !place.address) ? haversine(p.lat, p.lng, place.lat, place.lng) < 0.005 : normalizeName(p.address) === normalizeName(place.address)));
    if (!existing) {
      const copy = { ...place, providerRefs: [...place.providerRefs] };
      result.push(copy);
      byName.set(name, [...candidates, copy]);
      for (const ref of copy.providerRefs) byRef.set(refKey(ref), copy);
      continue;
    }
    for (const ref of place.providerRefs) {
      if (!existing.providerRefs.some(r => r.provider === ref.provider && r.providerId === ref.providerId)) existing.providerRefs.push(ref);
      byRef.set(refKey(ref), existing);
    }
    if(!existing.photoUrl && place.photoUrl) {existing.photoUrl=place.photoUrl;existing.imageSource=place.imageSource;existing.photoAttributions=place.photoAttributions;}
    for (const key of ['rating', 'totalRatings', 'priceLevel', 'openNow', 'cuisine']) {
      if (existing[key] == null && place[key] != null) existing[key] = place[key];
    }
    existing.categories = [...new Set([...(existing.categories || []), ...(place.categories || [])])];
  }
  return result.sort((a, b) => a.distance - b.distance);
}
function createDiscovery({ osm, foursquare, google, snapshot = null, keys = () => process.env, now = Date.now, freshMs = 120000, staleMs = 600000 }) {
  const recent = new BoundedCache(100, staleMs, now);
  const inFlight = new Map();
  async function run(params) {
    const key = JSON.stringify(params);
    const cached = recent.get(key);
    if (cached && now() - cached.at < freshMs) return { ...cached.value, cacheHit: true };
    const providers = [{ name: 'osm', search: osm }];
    const config = keys();
    if (config.FOURSQUARE_API_KEY) providers.push({ name: 'foursquare', search: p => foursquare(p, config.FOURSQUARE_API_KEY) });
    if (config.GOOGLE_PLACES_API_KEY) providers.push({ name: 'google', search: p => google(p, config.GOOGLE_PLACES_API_KEY) });
    const coverage = snapshot?.coverage(params) || 'outside';
    const indexed = coverage !== 'outside';
    let results = indexed ? mergePlaces(applyFilters(snapshot.search(params), params)) : [];
    const diagnostics = [];
    let cuisineDataLimited = false;
    let updatedAt = now();
    let liveMatches = 0;
    if(indexed) diagnostics.push({provider:'snapshot',status:'ok',matching:results.length,dataDate:snapshot.metadata.dataDate});
    for (const provider of providers) {
      if (coverage === 'full' || (coverage === 'partial' ? liveMatches >= 5 : results.length >= 5)) break;
      const start = now();
      try {
        const data = await provider.search(params);
        const raw = Array.isArray(data) ? data : data.results;
        if (!Array.isArray(raw)) throw new Error('Invalid provider response');
        cuisineDataLimited ||= Boolean(data.cuisineDataLimited);
        const providerUpdatedAt = Date.parse(data.updatedAt);
        if (Number.isFinite(providerUpdatedAt)) updatedAt = Math.min(updatedAt, providerUpdatedAt);
        const usable = applyFilters(raw, params);
        liveMatches += usable.length;
        results = mergePlaces([...results, ...usable]);
        diagnostics.push({ provider: provider.name, status: 'ok', received: raw.length, matching: usable.length, durationMs: now() - start, ...(data.diagnostics || {}) });
      } catch (error) {
        diagnostics.push({ provider: provider.name, status: 'failed', ...(error.diagnostic || describeFailure(error, now()-start)), attempts: error.attempts });
      }
    }
    const degraded = diagnostics.some(d => d.status === 'failed');
    // Failed providers cannot prove a negative result. Keep empties honest.
    if (degraded && cached?.value.results.length) {
      const combined = mergePlaces([...results, ...cached.value.results]);
      return { ...cached.value, results: combined, status: 'stale', stale: true, degraded: true, diagnostics, cacheHit: true,
        ...(indexed ? {partialCoverage:coverage==='partial'} : {}),
        providers: [...new Set(combined.flatMap(p => p.providerRefs.map(r => r.provider)))] };
    }
    const status = results.length ? 'results' : degraded ? 'failed' : 'empty';
    const payload = {
      success: status !== 'failed', mode: indexed ? coverage === 'full' ? 'snapshot' : 'mixed' : 'live', status, source: indexed ? 'snapshot' : results.length ? 'live' : status,
      ...(indexed ? {snapshotDataDate:snapshot.metadata.dataDate,snapshotCoverage:coverage,partialCoverage:coverage==='partial' && degraded,attribution:snapshot.metadata.attribution,attributionUrl:snapshot.metadata.sourceAttributionUrl} : {}),
      results, cuisineDataLimited, degraded, stale: false, updatedAt: new Date(updatedAt).toISOString(),
      providers: [...new Set(results.flatMap(p => p.providerRefs.map(r => r.provider)))], diagnostics,
      metadataNotice: 'Only confirmed metadata matches active filters. Cuisine, occasion, vibe, hours, rating and price may be unavailable.',
    };
    // Do not replace a successful snapshot with failed or partially failed data.
    if (!degraded) recent.set(key, payload, updatedAt);
    return payload;
  }
  return async params => {
    const key = JSON.stringify(params);
    if (!inFlight.has(key)) inFlight.set(key, run(params).finally(() => inFlight.delete(key)));
    return inFlight.get(key);
  };
}
module.exports = { parseSearch, applyFilters, mergePlaces, createDiscovery };
