const { mapOverpassElement } = require('./overpass');
// Deliberately rectangular coverage, not an administrative NCR boundary.
const COVERAGE = { name: 'Metro Manila service rectangle (includes adjacent areas)', bounds: [120.90, 14.32, 121.15, 14.85] };
const SOURCE = 'https://download.geofabrik.de/asia/philippines-latest.osm.pbf';
const keepTag = key => /^(name(?::.*)?|amenity|shop|leisure|tourism|natural|cuisine|opening_hours|wikimedia_commons|wikidata|brand:wikidata|phone|website|contact:phone|contact:website|level|addr:.*)$/.test(key);
function inside(lat, lon, bounds = COVERAGE.bounds) { return lon >= bounds[0] && lat >= bounds[1] && lon <= bounds[2] && lat <= bounds[3]; }
function pack(element) {
  const place = mapOverpassElement(element);
  if (!place?.category || !inside(place.lat, place.lng)) return null;
  return [element.type, String(element.id), place.lat, place.lng, Object.fromEntries(Object.entries(element.tags || {}).filter(([key]) => keepTag(key)))];
}
function unpack(row) {
  const [type, id, lat, lon, tags] = row;
  return { type, id, tags, ...(type === 'node' ? {lat, lon} : {center:{lat, lon}}) };
}
module.exports = { COVERAGE, SOURCE, inside, pack, unpack };
