const test = require('node:test');
const assert = require('node:assert/strict');
const { createImageService } = require('./imageService');
const venue = { provider: 'osm', providerId: 'node/1', name: 'Specific Venue', lat: 14.58, lng: 121.05, tags: { wikimedia_commons: 'File:Venue.jpg' } };
const commons = (extra = {}) => ({ query: { pages: { 1: { title: 'File:Venue.jpg', imageinfo: [{ thumburl: 'https://upload.wikimedia.org/venue.jpg', descriptionurl: 'https://commons.wikimedia.org/wiki/File:Venue.jpg', extmetadata: { Artist: { value: '<a>Photographer</a>' }, LicenseShortName: { value: 'CC BY-SA 4.0' }, LicenseUrl: { value: 'https://creativecommons.org/licenses/by-sa/4.0/' }, ...extra } }] } } } });
test('explicit Commons file returns a thumbnail, source and usable credit; concurrent requests share lookup', async () => {
  let calls = 0;
  const image = createImageService({ get: async (_url, params) => { calls++; assert.equal(params.titles, 'File:Venue.jpg'); await new Promise(r => setTimeout(r, 20)); return commons(); } });
  const [a,b] = await Promise.all([image(venue), image(venue)]);
  assert.equal(calls, 1); assert.deepEqual(a,b); assert.equal(a.photoCredit.author, 'Photographer'); assert.equal(a.photoCredit.license, 'CC BY-SA 4.0'); assert.match(a.photoCredit.sourceUrl, /commons/);
  await image(venue); assert.equal(calls, 1);
});
test('missing, ordinary image URLs, ambiguous category links, unknown licenses and broken requests yield no image', async () => {
  for (const tags of [{}, { image: 'https://example.org/photo.jpg' }, { wikimedia_commons: 'Category:Restaurants' }]) {
    const image = createImageService({ get: async () => { throw Error('Must not request'); } });
    assert.equal((await image({ ...venue, tags })).imageUrl, null);
  }
  for (const get of [async () => commons({ LicenseShortName: { value: 'All rights reserved' } }), async () => commons({ Artist: { value: '' } }), async () => { throw Error('broken'); }, async () => ({ query: { pages: {} } })]) assert.equal((await createImageService({ get })(venue)).imageUrl, null);
});
test('Wikidata P18 requires exact name, unique image and precise coordinates for this venue', async () => {
  const entity = (name, lat, count=1) => ({ entities: { Q123: { labels: { en: { value: name } }, claims: { P18: Array.from({length:count}, () => ({ mainsnak: { datavalue: { value: 'Venue.jpg' } } })), P625: [{ mainsnak: { datavalue: { value: { latitude: lat, longitude:121.05, precision:0.00001, globe:'http://www.wikidata.org/entity/Q2' } } } }] } } } });
  for (const [name, lat, count, valid] of [['Specific Venue',14.58,1,true], ['Chain',14.58,1,false], ['Specific Venue',15,1,false], ['Specific Venue',14.58,2,false]]) {
    let calls=0;
    const image=createImageService({ get: async url => { calls++; return url.includes('wikidata') ? entity(name,lat,count) : commons(); } });
    const result=await image({...venue,tags:{wikidata:'Q123'}});
    assert.equal(Boolean(result.imageUrl),valid); assert.equal(calls,valid ? 2 : 1);
  }
});
test('provider photos keep attribution and bypass Commons', async () => {
  const image=createImageService({get:async()=>{throw Error('unexpected');}});
  const result=await image({...venue,provider:'google',photoUrl:'/api/places/photo?photoRef=places/x/photos/y',photoAttributions:['Author']});
  assert.equal(result.imageSource,'Google'); assert.deepEqual(result.photoAttributions,['Author']);
});
test('saved venue image lookup rehydrates exact provider ID without a prior search', async () => {
  const { createApp } = require('./server');
  let lookups = 0;
  const app = createApp({ snapshot: null, osmDetails: async id => { lookups++; assert.equal(id,'node/1'); return venue; }, image: createImageService({get:async()=>commons()}) });
  const server = app.listen(0,'127.0.0.1');
  await new Promise(resolve => server.once('listening',resolve));
  try {
    const url=`http://127.0.0.1:${server.address().port}/api/places/image?provider=osm&providerId=node/1`;
    const result=await fetch(url).then(r=>r.json());
    assert.equal(result.imageSource,'Wikimedia'); assert.equal(lookups,1);
    await fetch(url); assert.equal(lookups,1);
  } finally { await new Promise(resolve=>server.close(resolve)); }
});
test('transient Commons failures are not negative cached and can recover with credits',async()=>{
  for(const status of [403,429,504]) {
    let calls=0;const image=createImageService({get:async()=>{if(++calls===1)throw Object.assign(Error('upstream secret body'),{response:{status,headers:{'content-type':'text/html'},data:'DO NOT LOG'}});return commons();}});
    const failure=await image(venue);assert.equal(failure.photoStatus,'transient_failure');assert.equal(failure.diagnostic.httpStatus,status);
    const success=await image(venue);assert.equal(success.photoStatus,'available');assert.equal(calls,2);assert.ok(success.photoCredit.sourceUrl);
  }
});
test('Wikimedia identification and diagnostics distinguish configuration, rate limiting, timeouts and formats',()=>{
  const {userAgent}=require('./wikimedia-client');const {describeFailure}=require('./diagnostics');
  assert.throws(()=>userAgent({}),/contact/);assert.match(userAgent({WIKIMEDIA_CONTACT:'https://faro.example/contact'}),/FARO\/2.1 \(https/);
  assert.match(userAgent({VERCEL_URL:'preview.example'}),/https:\/\/preview.example/);
  assert.equal(describeFailure({code:'ECONNABORTED'}).category,'timeout');assert.equal(describeFailure({response:{status:429,headers:{'content-type':'text/html'}}}).category,'rate_limit');assert.equal(describeFailure({code:'INVALID_RESPONSE'}).category,'unexpected_format');
});
