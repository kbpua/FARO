const { test } = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const fs = require('node:fs');
const Module = require('node:module');
const ts = require('typescript');
// Exercise the actual pure TS controller/migration code without adding a browser
// test framework or writing compiled JS into src.
function loadTs(file) {
  const filename = path.join(__dirname, file);
  const source = fs.readFileSync(filename, 'utf8');
  const compiled = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 } }).outputText;
  const compiledModule = new Module(filename);
  compiledModule.filename = filename;
  compiledModule.paths = Module._nodeModulePaths(path.dirname(filename));
  compiledModule._compile(compiled, filename);
  return compiledModule.exports;
}
const { createSearchController } = loadTs('src/services/searchController.ts');
const { normalizeStoredVenues } = loadTs('src/utils/storedVenues.ts');
const { formatPrice, getPriceSymbols } = loadTs('src/utils/distance.ts');
const pause = ms => new Promise(resolve => setTimeout(resolve, ms));
const params = { lat: 14.5844, lng: 121.0568, radius: 5000, cuisine: 'all' };
const response = name => ({ status: 'results', results: [{ id: name }], updatedAt: '2026-12-04T00:00:00Z' });
test('list scroll survives hidden-pane events and resets only for a new search',()=>{
  const {createListScrollMemory}=loadTs('src/utils/listScrollMemory.ts');const memory=createListScrollMemory();
  memory.changeSearch('Rockwell');memory.save(720,true);memory.save(0,false);assert.equal(memory.read(),720);
  memory.changeSearch('Rockwell');assert.equal(memory.read(),720);memory.changeSearch('Rockwell-cafes');assert.equal(memory.read(),0);
});
test('viewport requests debounce pan/zoom, abort old requests and reject late viewport responses',async()=>{
  const {createViewportController}=loadTs('src/services/viewportController.ts');const pending=[],received=[];
  const c=createViewportController((_p,b,_z,signal)=>new Promise(resolve=>pending.push({b,signal,resolve})),d=>received.push(d),()=>{},5);
  c.schedule(params,{bounds:'one',zoom:12});c.schedule(params,{bounds:'two',zoom:13});await pause(15);assert.equal(pending.length,1);
  c.schedule(params,{bounds:'three',zoom:14});await pause(15);assert.equal(pending[0].signal.aborted,true);
  pending[1].resolve({total:3,places:[],clusters:[]});await pause(1);pending[0].resolve({total:99,places:[],clusters:[]});await pause(1);assert.deepEqual(received.map(d=>d.total),[3]);c.cancel();
});

test('Load more appends, keeps rows after failure, retries and ignores late pages after filter changes',async()=>{
  let fail=true;const received=[],pending=[];
  const controller=createSearchController(async p=>{
    if(p.cursor) {if(fail)throw Error('down');return new Promise(resolve=>pending.push(resolve));}
    return {...response(p.cuisine),nextCursor:'next',total:3};
  },r=>received.push(r),()=>{});
  controller.schedule(params,true);await pause(10);
  await controller.loadMore();assert.equal(received.at(-1).results[0].id,'all');assert.match(received.at(-1).pageError,/Could not/);
  fail=false;const retry=controller.loadMore();await pause(1);pending.shift()({...response('page2'),nextCursor:null});await retry;
  assert.deepEqual(received.at(-1).results.map(p=>p.id),['all','page2']);assert.equal(received.at(-1).nextCursor,null);
  controller.schedule(params,true);await pause(10);const late=controller.loadMore();await pause(1);
  controller.schedule({...params,cuisine:'korean'},true);await pause(10);pending.shift()({...response('obsolete'),nextCursor:null});await late;
  assert.deepEqual(received.at(-1).results.map(p=>p.id),['korean']);controller.cancel();
});

test('explicit submit replaces pending debounce; following filter change fetches once', async () => {
  let calls = 0;
  const received = [];
  const controller = createSearchController(async () => { calls++; return response('result'); }, r => received.push(r), () => {});
  controller.schedule(params, false);
  controller.schedule(params, true);
  await pause(600);
  assert.equal(calls, 1); assert.equal(received.length, 1);
  controller.schedule({ ...params, cuisine: 'korean' }, false);
  await pause(600);
  assert.equal(calls, 2); assert.equal(received.length, 2);
  controller.schedule(params, true); // explicit retry has only one path
  await pause(600);
  assert.equal(calls, 3);
  controller.cancel();
});
test('aborted late responses cannot overwrite newer results', async () => {
  const pending = [], received = [];
  const controller = createSearchController(p => new Promise(resolve => pending.push({ resolve, signal: p.signal })), r => received.push(r), () => {});
  controller.schedule(params, true); await pause(5);
  controller.schedule({ ...params, radius: 1000 }, true); await pause(5);
  assert.equal(pending[0].signal.aborted, true);
  pending[1].resolve(response('new')); await pause(5);
  pending[0].resolve(response('old')); await pause(5);
  assert.deepEqual(received.map(r => r.results[0].id), ['new']);
  controller.cancel();
});
test('browser snapshot fallback is bounded by equivalent search and expiry', async () => {
  let clock = 0, down = false;
  const received = [];
  const controller = createSearchController(async () => { if (down) throw Error('offline'); return response('saved'); }, r => received.push(r), () => {}, () => clock);
  controller.schedule(params, true); await pause(5);
  down = true; clock = 100;
  controller.schedule(params, true); await pause(5);
  assert.equal(received.at(-1).status, 'stale'); assert.equal(received.at(-1).updatedAt, '2026-12-04T00:00:00Z');
  controller.schedule({ ...params, cuisine: 'korean' }, true); await pause(5);
  assert.equal(received.at(-1).status, 'failed');
  clock = 600001;
  controller.schedule(params, true); await pause(5);
  assert.equal(received.at(-1).status, 'failed');
  controller.cancel();
});
test('legacy mock records keep favorites, stop notes and personal journal ratings while losing unverified venue claims', () => {
  const mock = { id: 'mock_place_1_cafe', name: 'Old saved name', address: 'Old saved address', lat: 14, lng: 121,
    rating: 4.8, totalRatings: 380, priceLevel: 2, openNow: true, types: [], photoUrl: 'https://generic.example/photo',
    ambianceOverview: { lighting: 'Romantic' } };
  const journal = { placeId: mock.id, placeName: mock.name, notes: 'My private memory', personalRating: 3, dateVisited: '2025-01-01' };
  const original = { favorites: [mock], itinerary: [{ id: 'stop1', place: mock, note: 'Book window table', time: '19:00', order: 1 }], visitedRecords: [journal] };
  const copy = structuredClone(original);
  const state = normalizeStoredVenues(original);
  assert.deepEqual(original, copy, 'migration must not mutate source data');
  assert.equal(state.favorites[0].verification, 'unverified');
  assert.equal(state.favorites[0].name, mock.name); assert.equal(state.favorites[0].address, mock.address);
  assert.equal(state.favorites[0].rating, null); assert.equal(state.favorites[0].openNow, null);
  assert.equal(state.favorites[0].photoUrl, null); assert.equal(state.favorites[0].ambianceOverview, undefined);
  assert.equal(state.itinerary[0].note, 'Book window table');
  assert.equal(state.visitedRecords[0].notes, journal.notes); assert.equal(state.visitedRecords[0].personalRating, 3);
  assert.equal(state.visitedRecords[0].dateVisited, journal.dateVisited); assert.equal(state.visitedRecords[0].verification, 'unverified');
});
test('stored live records retain provider provenance and known metadata; old OSM fabricated values become unknown', () => {
  const stored = { id: 'node/1', source: 'OpenStreetMap', name: 'Real', lat: 14, lng: 121, rating: 4.5, totalRatings: 0, priceLevel: 2, openNow: true };
  const old = normalizeStoredVenues({ favorites: [stored] }).favorites[0];
  assert.equal(old.provider, 'osm'); assert.equal(old.providerId, 'node/1'); assert.equal(old.rating, null);
  const live = { ...stored, provider: 'osm', providerId: 'node/1', verification: 'live', rating: null, priceLevel: null, openNow: null };
  assert.equal(normalizeStoredVenues({ favorites: [live] }).favorites[0].openNow, null);
  assert.equal(formatPrice(null), 'Price unavailable'); assert.equal(getPriceSymbols(null), 'Price unavailable'); assert.equal(formatPrice(0), 'Free');
  const fsq = { ...stored, id: 'old-fsq-id', source: 'Foursquare' };
  const state = normalizeStoredVenues({ favorites: [fsq], itinerary: [{ id: 'stop', place: fsq, note: 'Keep reservation', order: 1 }],
    visitedRecords: [{ placeId: fsq.id, placeName: fsq.name, notes: 'Keep memory', personalRating: 4, dateVisited: '2025-01-01' }] });
  assert.equal(state.favorites[0].id, 'foursquare:old-fsq-id');
  assert.equal(state.favorites[0].providerId, 'old-fsq-id');
  assert.equal(state.itinerary[0].place.id, state.favorites[0].id); assert.equal(state.itinerary[0].note, 'Keep reservation');
  assert.equal(state.visitedRecords[0].placeId, state.favorites[0].id); assert.equal(state.visitedRecords[0].notes, 'Keep memory');
});
test('rendered compact rows and details retain real identity without invented metadata or empty photos', () => {
  const oldTs = require.extensions['.ts'], oldTsx = require.extensions['.tsx'];
  // This installed lucide build marks its published CJS entry as ESM. Load that
  // CJS entry explicitly for Node-only rendering; Vite uses its ESM entry.
  const lucidePath = require.resolve('lucide-react');
  const oldLucide = require.cache[lucidePath];
  const lucide = new Module(lucidePath, module);
  lucide.filename = lucidePath;
  lucide.paths = Module._nodeModulePaths(path.dirname(lucidePath));
  lucide._compile(fs.readFileSync(lucidePath, 'utf8'), lucidePath);
  lucide.loaded = true;
  require.cache[lucidePath] = lucide;
  const compile = (loaded, filename) => loaded._compile(ts.transpileModule(fs.readFileSync(filename, 'utf8'), {
    fileName: filename,
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020, jsx: ts.JsxEmit.ReactJSX, esModuleInterop: true },
  }).outputText, filename);
  require.extensions['.ts'] = compile;
  require.extensions['.tsx'] = compile;
  try {
    const React = require('react');
    const { renderToStaticMarkup } = require('react-dom/server');
    const { PlaceCard } = require('./src/components/places/PlaceCard.tsx');
    const { PlaceDetailsModal } = require('./src/components/places/PlaceDetailsModal.tsx');
    const place = { id: 'node/1', provider: 'osm', providerId: 'node/1', verification: 'live', source: 'OpenStreetMap',
      name: 'Actual venue name', address: 'Actual search address', lat: 14.5844, lng: 121.0568,
      rating: null, totalRatings: null, priceLevel: null, openNow: null, types: ['cafe'], category: 'cafe' };
    const card = renderToStaticMarkup(React.createElement(PlaceCard, { place, onSelect() {} }));
    assert.match(card, /Actual venue name/); assert.match(card, /Actual search address/);
    assert.match(card, /Save Actual venue name/); assert.doesNotMatch(card, /<img|Placeholder|4\.8/);
    const { useDateStore } = require('./src/store/useDateStore.ts');
    const initial = useDateStore.getState();
    useDateStore.getState().setSelectedPlaceId(place.id);
    useDateStore.getState().addFavorite(place);
    useDateStore.getState().addToItinerary(place);
    assert.equal(useDateStore.getState().selectedPlaceId,place.id);
    assert.equal(useDateStore.getState().favorites[0].id,place.id);
    assert.equal(useDateStore.getState().itinerary[0].place.id,place.id);
    for (const view of ['split','list','map']) { useDateStore.getState().setActiveViewMode(view); assert.equal(useDateStore.getState().activeViewMode,view); }
    useDateStore.setState(initial);
    const { VenuePhotoCredit } = require('./src/components/places/VenueImage.tsx');
    const credit = renderToStaticMarkup(React.createElement(VenuePhotoCredit, { photo: { imageSource:'Wikimedia', photoCredit: { title:'Venue photo', author:'Photographer', credit:'Own work', attribution:'', license:'CC BY-SA 4.0', licenseUrl:'https://creativecommons.org/licenses/by-sa/4.0/', sourceUrl:'https://commons.wikimedia.org/wiki/File:Venue.jpg', changes:'Resized; not cropped' } } }));
    assert.match(credit,/Photographer/); assert.match(credit,/CC BY-SA 4.0/); assert.match(credit,/href="https:\/\/commons.wikimedia.org\/wiki\/File:Venue.jpg"/); assert.match(credit,/Source on Commons/);
    const details = renderToStaticMarkup(React.createElement(PlaceDetailsModal, { place, onClose() {} }));
    assert.match(details, /Actual venue name/); assert.match(details, /Actual search address/);
    assert.match(details, /14.5844%2C121.0568/); assert.match(details, /Rating unavailable/);
    assert.match(details, /Opening status unknown/); assert.match(details, /Opening hours unavailable/);
    assert.doesNotMatch(details, /4\.8|Warm &amp; Candlelit|Cozy &amp; Intimate|380 ratings/);
  } finally {
    if (oldTs) require.extensions['.ts'] = oldTs; else delete require.extensions['.ts'];
    if (oldTsx) require.extensions['.tsx'] = oldTsx; else delete require.extensions['.tsx'];
    if (oldLucide) require.cache[lucidePath] = oldLucide; else delete require.cache[lucidePath];
  }
});
