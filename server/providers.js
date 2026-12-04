const { upstream } = require('./diagnostics');
const axios = require('axios');
const { haversine } = require('./overpass');
const FSQ_URL = 'https://places-api.foursquare.com/places';
const GOOGLE_URL = 'https://places.googleapis.com/v1';
const GOOGLE_FIELDS = 'id,displayName,formattedAddress,location,types,primaryType,rating,userRatingCount,priceLevel,currentOpeningHours,photos';
const GOOGLE_TYPES = {
  cafe: ['cafe', 'coffee_shop'], restaurant: ['restaurant'], rooftop: ['bar'],
  dessert: ['bakery', 'ice_cream_shop'], mall: ['shopping_mall'],
  scenic: ['park', 'garden', 'beach', 'hiking_area', 'observation_deck'],
};
const CATEGORY_QUERY = { cafe: 'cafe coffee', restaurant: 'restaurant', rooftop: 'bar', dessert: 'dessert bakery', mall: 'shopping mall', scenic: 'park garden viewpoint' };
const numberOrNull = n => typeof n === 'number' && Number.isFinite(n) ? n : null;
const boolOrNull = b => typeof b === 'boolean' ? b : null;
const safeUrl = value => typeof value === 'string' && /^https?:\/\//i.test(value) ? value : null;

function categoriesFor(labels) {
  const text = labels.join(' ').toLowerCase().replace(/_/g, ' ');
  const categories = [];
  if (/shopping mall|shopping cent(?:er|re)|\bmall\b/.test(text)) categories.push('mall');
  if (/\bpark\b|garden|beach|viewpoint|observation deck|hiking|nature reserve|scenic/.test(text)) categories.push('scenic');
  if (/cafe|café|coffee|tea room/.test(text)) categories.push('cafe');
  if (/\bbar\b|pub|lounge|beer garden|rooftop/.test(text)) categories.push('rooftop');
  if (/dessert|bakery|ice cream|pastry|gelato/.test(text)) categories.push('dessert');
  if (/restaurant|fast food|food court|diner|bistro|pizzeria/.test(text)) categories.push('restaurant');
  return categories;
}
function cuisineFor(labels) {
  const text = labels.join(' ').toLowerCase().replace(/_/g, ' ');
  const cuisines = ['filipino', 'italian', 'japanese', 'korean', 'american', 'chinese', 'mediterranean', 'mexican'].filter(c => text.includes(c));
  if (/pizza|pasta/.test(text)) cuisines.push('italian');
  if (/sushi|ramen/.test(text)) cuisines.push('japanese');
  if (/coffee|cafe|café|bakery|tea room/.test(text)) cuisines.push('cafe_bakery');
  return [...new Set(cuisines)].join(';') || null;
}
function basePlace(provider, providerId, name, address, lat, lng, labels, params) {
  if (!providerId || !name || !Number.isFinite(lat) || !Number.isFinite(lng)) return null;
  const categories = categoriesFor(labels);
  return {
    id: `${provider}:${providerId}`, provider, providerId,
    providerRefs: [{ provider, providerId }], verification: 'live',
    source: provider === 'google' ? 'Google' : 'Foursquare', name, address: address || '', lat, lng,
    categories, category: categories[0] || null, types: labels, cuisine: cuisineFor(labels),
    occasion: null, vibe: null, rating: null, totalRatings: null, priceLevel: null, openNow: null,
    photoUrl: null, imageUrl: null, imageSource: null,
    distance: params ? haversine(params.lat, params.lng, lat, lng) : null,
  };
}
function normalizeFsq(item, params) {
  const labels = (item.categories || []).map(c => c.name || '').filter(Boolean);
  const place = basePlace('foursquare', item.fsq_place_id || item.fsq_id, item.name,
    item.location?.formatted_address || [item.location?.address, item.location?.locality, item.location?.region].filter(Boolean).join(', '),
    item.latitude ?? item.geocodes?.main?.latitude, item.longitude ?? item.geocodes?.main?.longitude, labels, params);
  if (!place) return null;
  const photo = item.photos?.[0];
  return {
    ...place, rating: numberOrNull(item.rating) === null ? null : item.rating / 2,
    totalRatings: numberOrNull(item.stats?.total_ratings), priceLevel: numberOrNull(item.price),
    openNow: boolOrNull(item.hours?.open_now ?? item.hours?.is_open_now),
    photoUrl: photo ? safeUrl(`${photo.prefix}800x600${photo.suffix}`) : null,
    imageSource: photo ? 'Foursquare' : null,
  };
}
function googlePhoto(name) {
  return name ? `/api/places/photo?photoRef=${encodeURIComponent(name)}` : null;
}
function normalizeGoogle(item, params) {
  const place = basePlace('google', item.id, item.displayName?.text, item.formattedAddress,
    item.location?.latitude, item.location?.longitude, item.types || [], params);
  if (!place) return null;
  const price = { PRICE_LEVEL_FREE: 0, PRICE_LEVEL_INEXPENSIVE: 1, PRICE_LEVEL_MODERATE: 2, PRICE_LEVEL_EXPENSIVE: 3, PRICE_LEVEL_VERY_EXPENSIVE: 4 };
  return {
    ...place, rating: numberOrNull(item.rating), totalRatings: numberOrNull(item.userRatingCount),
    priceLevel: price[item.priceLevel] ?? null, openNow: boolOrNull(item.currentOpeningHours?.openNow),
    photoUrl: googlePhoto(item.photos?.[0]?.name), imageSource: item.photos?.length ? 'Google' : null,
    photoAttributions: (item.photos?.[0]?.authorAttributions || []).map(a => a.displayName),
  };
}
function fsqConfig(key) {
  return { headers: { Authorization: `Bearer ${key}`, 'X-Places-Api-Version': '2025-06-17', Accept: 'application/json' }, timeout: 7000 };
}
function fsqFields() {
  // Premium fields are opt-in: a Pro-only key must still return real venues.
  return 'fsq_place_id,name,location,latitude,longitude,categories,tel,website' +
    (process.env.FOURSQUARE_PREMIUM === 'true' ? ',rating,stats,price,hours,photos,tips' : '');
}
async function searchFoursquare(params, key) {
  const query = [params.keyword, params.cuisine !== 'all' ? params.cuisine.replace(/_/g, ' ') : '', CATEGORY_QUERY[params.category] || ''].filter(Boolean).join(' ');
  const response = await upstream('foursquare_search', () => axios.get(`${FSQ_URL}/search`, {
    ...fsqConfig(key), params: { ll: `${params.lat},${params.lng}`, radius: params.radius, query: query || undefined, limit: 50, sort: 'DISTANCE', fields: fsqFields(), ...(params.onlyOpenNow ? { open_now: true } : {}) },
  }), data => Array.isArray(data?.results));
  if (!Array.isArray(response.data?.results)) throw new Error('Invalid Foursquare response');
  return response.data.results.map(p => normalizeFsq(p, params)).filter(Boolean);
}
async function searchGoogle(params, key) {
  const types = GOOGLE_TYPES[params.category] || [...new Set(Object.values(GOOGLE_TYPES).flat())];
  const circle = { center: { latitude: params.lat, longitude: params.lng }, radius: params.radius };
  const text = [params.keyword, params.cuisine !== 'all' ? params.cuisine.replace(/_/g, ' ') : ''].filter(Boolean).join(' ');
  const path = text ? 'places:searchText' : 'places:searchNearby';
  const body = text
    ? { textQuery: `${text} ${CATEGORY_QUERY[params.category] || 'restaurant cafe'}`, locationBias: { circle }, ...(types.length === 1 ? { includedType: types[0], strictTypeFiltering: true } : {}) }
    : { includedTypes: types, maxResultCount: 20, rankPreference: 'DISTANCE', locationRestriction: { circle } };
  if (text && params.onlyOpenNow) body.openNow = true;
  const response = await upstream('google_search', () => axios.post(`${GOOGLE_URL}/${path}`, body, {
    headers: { 'X-Goog-Api-Key': key, 'X-Goog-FieldMask': GOOGLE_FIELDS.split(',').map(f => `places.${f}`).join(',') }, timeout: 7000,
  }), data => data && typeof data === 'object' && !Array.isArray(data) && !data.error && (data.places === undefined || Array.isArray(data.places)));
  if (response.data?.error || (response.data?.places !== undefined && !Array.isArray(response.data.places))) throw new Error('Invalid Google response');
  return (response.data?.places || []).map(p => normalizeGoogle(p, params)).filter(Boolean);
}
async function detailsFoursquare(id, key) {
  const { data } = await upstream('foursquare_details', () => axios.get(`${FSQ_URL}/${encodeURIComponent(id)}`, { ...fsqConfig(key), params: { fields: fsqFields() } }), data => Boolean(data?.name && (data.fsq_place_id || data.fsq_id)));
  const place = normalizeFsq(data);
  if (!place || place.providerId !== id) throw new Error('Foursquare venue not found');
  return {
    ...place, phone: data.tel || null, website: safeUrl(data.website), openingHours: data.hours?.display ? [data.hours.display] : null,
    photos: (data.photos || []).map(p => safeUrl(`${p.prefix}800x600${p.suffix}`)).filter(Boolean),
    reviews: (data.tips || []).map(t => ({ author: 'Foursquare member', rating: null, text: t.text })), pros: [], cons: [],
  };
}
async function detailsGoogle(id, key) {
  const { data } = await upstream('google_details', () => axios.get(`${GOOGLE_URL}/places/${encodeURIComponent(id)}`, {
    headers: { 'X-Goog-Api-Key': key, 'X-Goog-FieldMask': `${GOOGLE_FIELDS},nationalPhoneNumber,websiteUri,regularOpeningHours,reviews,googleMapsUri` }, timeout: 7000,
  }), data => Boolean(data?.id && data.displayName));
  const place = normalizeGoogle(data);
  if (!place || place.providerId !== id) throw new Error('Google venue not found');
  return {
    ...place, phone: data.nationalPhoneNumber || null, website: safeUrl(data.websiteUri),
    openingHours: data.currentOpeningHours?.weekdayDescriptions || data.regularOpeningHours?.weekdayDescriptions || null,
    photos: (data.photos || []).map(p => googlePhoto(p.name)).filter(Boolean),
    photoAttributions: (data.photos || []).flatMap(p => (p.authorAttributions || []).map(a => a.displayName)),
    reviews: (data.reviews || []).map(r => ({ author: r.authorAttribution?.displayName || 'Google reviewer', rating: numberOrNull(r.rating), text: r.text?.text || '', relativeTime: r.relativePublishTimeDescription })),
    googleMapsUrl: safeUrl(data.googleMapsUri), pros: [], cons: [],
  };
}
module.exports = { searchFoursquare, searchGoogle, detailsFoursquare, detailsGoogle, normalizeFsq, normalizeGoogle, safeUrl };
