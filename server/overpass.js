const axios = require('axios');
const { BoundedCache } = require('./cache');
// Only worldwide mirrors can establish a legitimate empty search.
const ENDPOINTS = ['https://overpass-api.de/api/interpreter', 'https://overpass.private.coffee/api/interpreter'];
const rawCache = new BoundedCache(200, 120000);
const inFlight = new Map();

function haversine(lat1, lng1, lat2, lng2) {
  const rad = n => n * Math.PI / 180;
  const a = Math.sin(rad(lat2 - lat1) / 2) ** 2 + Math.cos(rad(lat1)) * Math.cos(rad(lat2)) * Math.sin(rad(lng2 - lng1) / 2) ** 2;
  return 6371 * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}
function parseCuisineTags(value) {
  return String(value || '').toLowerCase().split(/[;,]/).map(s => s.trim()).filter(Boolean);
}
function matchesCuisine(value, selected) {
  if (!selected || selected === 'all') return true;
  const tags = parseCuisineTags(value);
  if (!tags.length) return null;
  const aliases = {
    filipino: ['filipino', 'pinoy'], italian: ['italian', 'pizza', 'pasta'], japanese: ['japanese', 'sushi', 'ramen'],
    korean: ['korean'], american: ['american', 'burger'], chinese: ['chinese', 'dim_sum', 'dim sum'],
    mediterranean: ['mediterranean', 'greek', 'lebanese'], mexican: ['mexican', 'taco', 'tex-mex'],
    cafe_bakery: ['cafe_bakery', 'cafe', 'coffee', 'bakery', 'pastry', 'tea', 'cake', 'dessert'],
  };
  return tags.some(tag => (aliases[selected] || [selected]).some(n => tag === n || tag.startsWith(`${n}_`) || tag.endsWith(`_${n}`)));
}
function buildOverpassQuery({ lat, lng, radius, keyword = '', category = 'all' }) {
  // Escape the literal regex first, then quote it for Overpass QL.
  const escaped = keyword.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const name = keyword ? `["name"~${JSON.stringify(escaped)},i]` : '';
  const allSelectors = [
    '["amenity"~"^(restaurant|cafe|bar|pub|fast_food|ice_cream|food_court|biergarten)$"]',
    '["shop"~"^(bakery|coffee|mall)$"]',
    '["leisure"~"^(park|garden|nature_reserve|recreation_ground)$"]',
    '["tourism"="viewpoint"]', '["natural"="beach"]',
  ];
  const selectors = ({
    cafe: ['["amenity"="cafe"]', '["shop"="coffee"]'],
    restaurant: ['["amenity"~"^(restaurant|fast_food|food_court)$"]'],
    rooftop: ['["amenity"~"^(bar|pub|biergarten)$"]'],
    dessert: ['["amenity"="ice_cream"]', '["shop"="bakery"]'],
    mall: ['["shop"="mall"]'],
    scenic: allSelectors.slice(2),
  })[category] || allSelectors;
  return `[out:json][timeout:14];(${selectors.map(s => `nwr${s}${name}(around:${radius},${lat},${lng});`).join('\n')});out center tags;`;
}
async function fetchOverpassData(query) {
  const controllers = ENDPOINTS.map(() => new AbortController());
  const attempts = [];
  let empty = null;
  const requests = ENDPOINTS.map(async (endpoint, i) => {
    const start = Date.now();
    try {
      const resp = await axios.post(endpoint, new URLSearchParams({ data: query }).toString(), {
        headers: { 'Content-Type': 'application/x-www-form-urlencoded', 'User-Agent': 'Faro/2.0' },
        timeout: 15000, signal: controllers[i].signal,
      });
      if (!Array.isArray(resp.data?.elements)) throw Object.assign(new Error('Invalid Overpass response'), { code: 'INVALID_RESPONSE' });
      if (resp.data.remark) throw Object.assign(new Error('Incomplete Overpass response'), { code: 'OVERPASS_RUNTIME', providerReason: String(resp.data.remark).slice(0, 200) });
      const result = { elements: resp.data.elements, endpoint, attempts };
      attempts.push({ mirror: endpoint, status: result.elements.length ? 'results' : 'empty', durationMs: Date.now() - start });
      if (!result.elements.length) { empty = result; throw new Error('valid_empty'); }
      return result;
    } catch (error) {
      if (error.message !== 'valid_empty' && !controllers[i].signal.aborted) {
        attempts.push({ mirror: endpoint, status: 'failed', durationMs: Date.now() - start, error: error.code || (error.response ? `HTTP_${error.response.status}` : 'provider_error'), ...(error.providerReason ? { reason: error.providerReason } : {}) });
      }
      throw error;
    }
  });
  try { return await Promise.any(requests); }
  catch {
    if (empty) return empty;
    const error = new Error('OpenStreetMap is temporarily unavailable');
    error.attempts = attempts;
    throw error;
  } finally { controllers.forEach(c => c.abort()); }
}
function mapOverpassElement(el, searchLat, searchLng) {
  const tags = el.tags || {};
  const lat = el.type === 'node' ? el.lat : el.center?.lat;
  const lng = el.type === 'node' ? el.lon : el.center?.lon;
  if (!tags.name || !Number.isFinite(lat) || !Number.isFinite(lng)) return null;
  let category = null;
  if (tags.shop === 'mall') category = 'mall';
  else if (['park', 'garden', 'nature_reserve', 'recreation_ground'].includes(tags.leisure) || tags.tourism === 'viewpoint' || tags.natural === 'beach') category = 'scenic';
  else if (tags.amenity === 'cafe' || tags.shop === 'coffee') category = 'cafe';
  else if (['bar', 'pub', 'biergarten'].includes(tags.amenity)) category = 'rooftop';
  else if (tags.amenity === 'ice_cream' || tags.shop === 'bakery') category = 'dessert';
  else if (['restaurant', 'fast_food', 'food_court'].includes(tags.amenity)) category = 'restaurant';
  const id = `${el.type}/${el.id}`;
  return {
    id, provider: 'osm', providerId: id, source: 'OpenStreetMap', providerRefs: [{ provider: 'osm', providerId: id }], verification: 'live',
    name: tags.name,
    address: [tags['addr:unit'] ? `Unit ${tags['addr:unit']}` : '', tags.level ? `Level ${tags.level}` : '', tags['addr:housenumber'], tags['addr:street'], tags['addr:city'] || tags['addr:town'] || tags['addr:village'], tags['addr:state'], tags['addr:postcode']].filter(Boolean).join(', '),
    lat, lng, rating: null, totalRatings: null, priceLevel: null, openNow: tags.opening_hours === '24/7' ? true : null,
    photoUrl: null, imageUrl: null, imageSource: null,
    distance: Number.isFinite(searchLat) ? haversine(searchLat, searchLng, lat, lng) : null,
    category, categories: category ? [category] : [], types: [tags.amenity || tags.shop || tags.leisure || tags.tourism || tags.natural].filter(Boolean),
    cuisine: tags.cuisine || (category === 'cafe' || tags.shop === 'bakery' ? 'cafe_bakery' : null), occasion: null, vibe: null, tags,
  };
}
async function searchPlacesOverpass(params) {
  const keyFor = category => JSON.stringify([params.lat, params.lng, params.radius, params.keyword || '', category]);
  const key = keyFor(params.category || 'all');
  // A successful all-category response can safely serve narrower filters.
  // Otherwise query only the requested category, without broadening it.
  let cached = rawCache.get(keyFor('all')) || rawCache.get(key);
  const rawCacheHit = Boolean(cached);
  if (!cached) {
    if (!inFlight.has(key)) {
      const pending = fetchOverpassData(buildOverpassQuery(params)).then(data => {
        rawCache.set(key, data); // Cache only valid raw responses; never cache filtered empties as raw empties.
        return data;
      }).finally(() => inFlight.delete(key));
      inFlight.set(key, pending);
    }
    cached = { value: await inFlight.get(key), at: Date.now() };
  }
  const all = cached.value.elements.map(el => mapOverpassElement(el, params.lat, params.lng)).filter(Boolean);
  return {
    results: all.filter(p => (!params.category || params.category === 'all' || p.category === params.category) && matchesCuisine(p.cuisine, params.cuisine) === true),
    cuisineDataLimited: Boolean(params.cuisine && params.cuisine !== 'all' && all.some(p => !p.cuisine)),
    updatedAt: new Date(cached.at).toISOString(),
    diagnostics: { mirror: cached.value.endpoint, attempts: cached.value.attempts, rawCacheHit },
  };
}
async function getPlaceDetailsOverpass(id) {
  if (!/^(node|way|relation)\/\d+$/.test(id)) throw new Error('Invalid OpenStreetMap ID');
  const [type, number] = id.split('/');
  const data = await fetchOverpassData(`[out:json][timeout:14];${type}(${number});out center tags;`);
  const el = data.elements.find(item => item.type === type && String(item.id) === number);
  const place = el && mapOverpassElement(el);
  if (!place) throw new Error('OpenStreetMap venue not found');
  return {
    ...place, phone: place.tags['contact:phone'] || place.tags.phone || null,
    website: place.tags['contact:website'] || place.tags.website || null,
    openingHours: place.tags.opening_hours ? [place.tags.opening_hours] : null,
    photos: [], reviews: [], pros: [], cons: [],
  };
}
module.exports = { searchPlacesOverpass, getPlaceDetailsOverpass, parseCuisineTags, matchesCuisine, haversine, buildOverpassQuery };
