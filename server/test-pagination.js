const {test}=require('node:test');
const assert=require('node:assert/strict');
const {once}=require('node:events');
const {createApp}=require('./server');
const {sortPlaces}=require('./search-results');
const places=Array.from({length:109},(_,i)=>({id:`node/${i+1}`,provider:'osm',providerId:`node/${i+1}`,providerRefs:[{provider:'osm',providerId:`node/${i+1}`}],verification:'live',name:`Venue ${String(108-i).padStart(3,'0')}`,category:i===108?'mall':'cafe',categories:[i===108?'mall':'cafe'],cuisine:'korean',lat:14.5654,lng:121.0366,distance:i/100,rating:null,priceLevel:null,openNow:null}));
async function api(run) {
  let calls=0;const server=createApp({snapshot:null,discover:async()=>{calls++;return {status:'results',results:places,updatedAt:'2026-12-03T00:00:00Z'};}}).listen(0,'127.0.0.1');await once(server,'listening');
  const get=async path=>{const r=await fetch(`http://127.0.0.1:${server.address().port}${path}`);return {status:r.status,data:await r.json()};};
  try{await run(get,()=>calls);}finally{server.closeAllConnections();await new Promise(r=>server.close(r));}
}
test('first/next/last pages are globally sorted, stable, complete and provider data is reused',()=>api(async(get,calls)=>{
  const all=[];let cursor='',page=0;
  do {const r=await get('/api/places?sort=name'+(cursor?'&cursor='+cursor:''));assert.equal(r.status,200);assert.equal(r.data.total,109);assert.equal(r.data.results.length,page<2?40:29);all.push(...r.data.results);cursor=r.data.nextCursor;page++;}while(cursor);
  assert.equal(new Set(all.map(p=>p.id)).size,109);assert.deepEqual(all.map(p=>p.id),sortPlaces(places,'name').map(p=>p.id));assert.equal(calls(),1);
  const first=await get('/api/places');assert.equal(first.data.results.length,40);
  assert.equal((await get('/api/places?keyword=changed&cursor='+first.data.nextCursor)).status,400);
  const ties=sortPlaces([{id:'b',name:'Same',distance:1},{id:'a',name:'Same',distance:1}]);assert.equal(ties[0].id,'a');
}));
test('Surprise Me selects from eligible matches beyond the first page, without broadening filters',()=>api(async(get,calls)=>{
  await get('/api/places');
  const random=await get('/api/places/random?surpriseCategory=mall&maxDistanceKm=5');assert.equal(random.data.total,1);assert.equal(random.data.place.id,'node/109');assert.equal(calls(),1);
  const empty=await get('/api/places/random?surpriseCategory=mall&maxPrice=1');assert.equal(empty.data.place,null);assert.equal(empty.data.total,0);
}));
test('real snapshot filtering applies to every match before pages are cut',async()=>{
  const {loadSnapshot}=require('./snapshot');const {createDiscovery,parseSearch}=require('./discovery');const {createSearchResults}=require('./search-results');
  const snapshot=loadSnapshot();let calls=0;const discover=createDiscovery({snapshot,keys:()=>({}),osm:async()=>{calls++;throw Error('down');}});const sets=createSearchResults(discover,snapshot);
  const p=parseSearch({lat:14.5654,lng:121.0366,radius:5000,category:'mall'});
  const {set}=await sets.resolve(p,'name');assert.ok(set.results.every(p=>p.category==='mall'));assert.ok(set.results.length>40);assert.equal(sets.page(set,0).total,set.results.length);assert.equal(calls,0);
});
test('map sees matches beyond list pages and reuses resolved provider data',()=>api(async(get,calls)=>{
  const first=await get('/api/places');assert.equal(first.data.results.length,40);
  const map=await get('/api/places/map?bounds=121.03,14.56,121.04,14.57&zoom=16');assert.equal(map.status,200);assert.equal(map.data.total,109);assert.ok(map.data.places.some(p=>p.id==='node/109'));assert.equal(calls(),1);
  const empty=await get('/api/places/map?bounds=120,13,120.1,13.1&zoom=12');assert.equal(empty.data.total,0);assert.equal(calls(),1);
}));
test('wide map aggregation is bounded, viewport-limited and counts every matching venue exactly once',()=>{
  const {mapResults}=require('./map-results');
  const results=Array.from({length:4000},(_,i)=>({id:`node/${i}`,lat:14.54+(i%100)*0.0005,lng:121.01+Math.floor(i/100)*0.001}));
  const full=mapResults({results},{bounds:'121,14.5,121.1,14.65',zoom:12});assert.ok(full.clusters.length+full.places.length<=160);assert.equal(full.total,4000);assert.equal(full.places.length+full.clusters.reduce((n,c)=>n+c.count,0),4000);
  const close=mapResults({results},{bounds:'121.01,14.54,121.011,14.541',zoom:19});assert.ok(close.total<160);assert.equal(close.clusters.length,0);assert.equal(close.places.length,close.total);
  assert.throws(()=>mapResults({results},{bounds:'bad',zoom:12}));
  const wrapped=mapResults({results:[{id:'west',lat:0,lng:-179.9},{id:'east',lat:0,lng:179.9},{id:'outside',lat:0,lng:0}]},{bounds:'179,-1,-179,1',zoom:3});assert.equal(wrapped.total,2);
});
test('live continuation on another instance expires honestly without re-querying providers',async()=>{
  const {createSearchResults}=require('./search-results');let calls=0;
  const discover=async()=>{calls++;return {status:'results',results:places,updatedAt:'2026-12-03T00:00:00Z'};};
  const first=createSearchResults(discover,null),p=require('./discovery').parseSearch({});const {set}=await first.resolve(p);const token=first.page(set,0).nextCursor;
  const another=createSearchResults(discover,null);await assert.rejects(another.resolve(p,'nearest',token),error=>error.status===409);assert.equal(calls,1);
});
