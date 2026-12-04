const path = require('path');
const dotenv = require('dotenv');
for (const file of ['../.env.local', '../.env', '.env']) dotenv.config({ path: path.join(__dirname, file) });
const express = require('express');
const axios = require('axios');
const cors = require('cors');
const { BoundedCache } = require('./cache');
const { searchPlacesOverpass, getPlaceDetailsOverpass } = require('./overpass');
const { searchFoursquare, searchGoogle, detailsFoursquare, detailsGoogle, safeUrl } = require('./providers');
const { parseSearch, createDiscovery } = require('./discovery');
const { getPlaceImage, getPlaceholder } = require('./imageService');
const { loadSnapshot } = require('./snapshot');
const defaultSnapshot = loadSnapshot();

function createApp(overrides = {}) {
  const app = express();
  app.use(cors());
  app.use(express.json());
  const keys = overrides.keys || (() => process.env);
  const snapshot = overrides.snapshot === undefined ? defaultSnapshot : overrides.snapshot;
  const discover = overrides.discover || createDiscovery({ osm: overrides.osm || searchPlacesOverpass, foursquare: overrides.foursquare || searchFoursquare, google: overrides.google || searchGoogle, snapshot, keys });
  const venues = new BoundedCache(3000, 600000);
  const detailRequests = new Map();
  async function lookupDetails(provider, providerId) {
    const key = `${provider}:${providerId}`;
    if (detailRequests.has(key)) return detailRequests.get(key);
    const request = (async () => {
      const config = keys();
      let details;
      if (provider === 'osm') details = await (overrides.osmDetails || getPlaceDetailsOverpass)(providerId);
      else if (provider === 'foursquare' && config.FOURSQUARE_API_KEY) details = await (overrides.foursquareDetails || detailsFoursquare)(providerId, config.FOURSQUARE_API_KEY);
      else if (provider === 'google' && config.GOOGLE_PLACES_API_KEY) details = await (overrides.googleDetails || detailsGoogle)(providerId, config.GOOGLE_PLACES_API_KEY);
      else throw new Error('Provider is not configured');
      venues.set(key, details);
      return details;
    })().finally(() => detailRequests.delete(key));
    detailRequests.set(key, request);
    return request;
  }
  async function handleSearch(req, res) {
    let params;
    try { params = parseSearch(req.query); }
    catch (error) { return res.status(400).json({ success: false, error: error.message }); }
    try {
      const payload = await discover(params);
      for (const place of payload.results) venues.set(`${place.provider}:${place.providerId}`, place);
      return res.status(payload.status === 'failed' ? 503 : 200).json(payload);
    } catch {
      return res.status(503).json({ success: false, status: 'failed', mode: 'live', results: [], error: 'Venue providers are temporarily unavailable' });
    }
  }
  for (const route of ['/api/places', '/api/places/search', '/api/places/nearby']) app.get(route, handleSearch);

  app.get('/api/places/details', async (req, res) => {
    const provider = String(req.query.provider || '');
    const providerId = String(req.query.providerId || '');
    if (!['osm', 'foursquare', 'google'].includes(provider) || !providerId || providerId.length > 300 || providerId.startsWith('mock_place_')) {
      return res.status(400).json({ success: false, details: null, error: 'A live provider and its original venue ID are required' });
    }
    try {
      const details = await lookupDetails(provider, providerId);
      return res.json({ success: true, mode: 'live', details });
    } catch {
      const indexed = provider === 'osm' && snapshot?.details(providerId);
      if(indexed) {venues.set(`${provider}:${providerId}`,indexed);return res.json({success:true,mode:'snapshot',details:indexed,detailsNotice:'Live details unavailable; showing indexed venue data',snapshotDataDate:snapshot.metadata.dataDate});}
      return res.status(503).json({ success: false, details: null, error: 'Additional details unavailable' });
    }
  });
  app.get('/api/places/image', async (req, res) => {
    res.set('Cache-Control','no-store');
    const provider = String(req.query.provider || ''), providerId = String(req.query.providerId || '');
    if (!['osm', 'foursquare', 'google'].includes(provider) || !providerId || providerId.length > 300 || providerId.startsWith('mock_place_')) return res.status(400).json(getPlaceholder());
    try {
      const venue = venues.get(`${provider}:${providerId}`)?.value || (provider === 'osm' && snapshot?.details(providerId)) || await lookupDetails(provider, providerId);
      return res.json({ success: true, ...await (overrides.image || getPlaceImage)(venue) });
    }
    catch { return res.json({ success: false, ...getPlaceholder(), photoStatus:'transient_failure' }); }
  });
  app.get('/api/places/photo', async (req, res) => {
    const photoRef = String(req.query.photoRef || '');
    const config = keys();
    if (!config.GOOGLE_PLACES_API_KEY || !/^places\/[^/]+\/photos\/[^/]+$/.test(photoRef)) return res.sendStatus(404);
    try {
      const { data } = await axios.get(`https://places.googleapis.com/v1/${photoRef}/media`, {
        headers: { 'X-Goog-Api-Key': config.GOOGLE_PLACES_API_KEY }, params: { maxWidthPx: 800, skipHttpRedirect: true }, timeout: 7000,
      });
      const url = safeUrl(data.photoUri);
      if (!url) return res.sendStatus(404);
      return res.redirect(url);
    } catch { return res.sendStatus(502); }
  });

  app.get('/api/geocode', async (req, res) => {
    const { address } = req.query;
    if (typeof address !== 'string' || !address.trim()) return res.status(400).json({ success: false, error: 'Address parameter required' });
    try {
      const response = await axios.get('https://nominatim.openstreetmap.org/search', {
        params: { q: address.trim(), format: 'json', limit: 5, addressdetails: 1 },
        headers: { 'User-Agent': 'FaroApp/2.0 (contact: info@faro.local)' }, timeout: 8000,
      });
      if (!response.data?.length) return res.json({ success: false, error: 'Location not found' });
      const results = response.data.map(item => ({
        lat: parseFloat(item.lat), lng: parseFloat(item.lon), displayName: item.display_name,
        city: item.address?.city || item.address?.town || item.address?.village || item.address?.state || '',
      }));
      return res.json({ success: true, ...results[0], results });
    } catch { return res.status(503).json({ success: false, error: 'Geocoding request failed' }); }
  });
  app.get('/api/health', (_req, res) => res.json({ status: 'ok', app: 'Faro', timestamp: new Date().toISOString(), snapshot: snapshot ? {available:true,...snapshot.metadata} : {available:false}, hasFoursquareApiKey: Boolean(keys().FOURSQUARE_API_KEY), hasGoogleApiKey: Boolean(keys().GOOGLE_PLACES_API_KEY) }));
  return app;
}
const app = createApp();
if (require.main === module) {
  const port = process.env.PORT || 5000;
  app.listen(port, () => console.log(`Faro API listening on http://localhost:${port}`));
}
module.exports = app;
module.exports.createApp = createApp;
