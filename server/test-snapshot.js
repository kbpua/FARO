const {test}=require('node:test');
const assert=require('node:assert/strict');
const {once}=require('node:events');
const {assemble,documentFor,readPbf}=require('./scripts/import-snapshot');
const {pack,COVERAGE}=require('./snapshot-format');
const {createSnapshot,loadSnapshot}=require('./snapshot');
const {createDiscovery,parseSearch,applyFilters}=require('./discovery');
const node=(id,lat=14.5844,lon=121.0568,tags={})=>({type:'node',id,lat,lon,tags});
const fixture=[node(1,14.5844,121.0568,{name:'Fixture cafe',amenity:'cafe',wikimedia_commons:'File:Linked.jpg',cuisine:'korean',opening_hours:'24/7'}),node(2),node(3,14.585,121.057),{type:'way',id:10,refs:[2,3],tags:{name:'Fixture mall',shop:'mall'}},{type:'relation',id:20,members:[{type:'way',id:10}],tags:{name:'Fixture garden',leisure:'garden'}},node(4,10,120,{name:'Outside',amenity:'cafe'}),node(5,14.58,121.05,{name:'Not a FARO category',office:'lawyer'})];
async function sample() {const {rows}=await assemble(async visit=>fixture.forEach(visit));return createSnapshot(documentFor(rows,{dataDate:'2026-12-01T00:00:00Z',sha256:'fixture-only'}));}
test('import retains node/way/relation original IDs, complete geometry, category and photo tags, excludes unsupported/outside',async()=>{
  const snapshot=await sample();
  assert.equal(snapshot.metadata.venueCount,3);
  assert.equal(snapshot.details('way/10').category,'mall');
  assert.equal(snapshot.details('relation/20').category,'scenic');
  const detail=snapshot.details('node/1');assert.equal(detail.tags.wikimedia_commons,'File:Linked.jpg');assert.equal(detail.rating,null);assert.equal(detail.openNow,null);assert.deepEqual(detail.openingHours,['24/7']);
  assert.equal(snapshot.details('node/4'),null);assert.equal(snapshot.details('node/5'),null);
  const p=parseSearch({cuisine:'korean'});assert.equal(applyFilters(snapshot.search(p),p).length,1);
});
test('covered search and empty filters bypass indefinitely unavailable Overpass; partial and outside remain distinct',async()=>{
  const snapshot=await sample();let calls=0;
  const discover=createDiscovery({snapshot,osm:async()=>{calls++;throw Object.assign(Error('offline'),{code:'ETIMEDOUT'});},keys:()=>({})});
  const results=await discover(parseSearch({}));assert.equal(results.mode,'snapshot');assert.equal(results.results.length,3);assert.equal(calls,0);assert.equal(results.degraded,false);
  const empty=await discover(parseSearch({keyword:'nothing-matches'}));assert.equal(empty.status,'empty');assert.equal(calls,0);
  const partial=await discover(parseSearch({lng:121.14,radius:12000}));assert.equal(partial.status,'results');assert.equal(partial.partialCoverage,true);assert.ok(partial.results.length);assert.equal(calls,1);
  const outside=await discover(parseSearch({lat:10,lng:123}));assert.equal(outside.status,'failed');assert.equal(outside.snapshotDataDate,undefined);assert.equal(calls,2);
});
test('partial supplements deduplicate OSM IDs; unknown metadata filters stay strict',async()=>{
  const snapshot=await sample();
  const discover=createDiscovery({snapshot,osm:async()=>({results:[snapshot.details('node/1')]}),keys:()=>({})});
  const p=parseSearch({lng:121.14,radius:12000});const result=await discover(p);
  assert.equal(result.results.filter(p=>p.id==='node/1').length,1);assert.equal(result.partialCoverage,false);
  assert.equal((await discover({...p,onlyOpenNow:true})).results.length,0);
  assert.equal(applyFilters(snapshot.search(p),{...p,minRating:4}).length,0);
});
test('API serves indexed fallback details with original identity and photos never block covered results',async()=>{
  const {createApp}=require('./server');const snapshot=await sample();let imageCalls=0;
  const app=createApp({snapshot,osm:async()=>{throw Error('down');},osmDetails:async()=>{throw Error('down');},image:async()=>{imageCalls++;throw Error('403');},keys:()=>({})});
  const server=app.listen(0,'127.0.0.1');await once(server,'listening');const url=`http://127.0.0.1:${server.address().port}`;
  try {
    const start=Date.now();const search=await fetch(`${url}/api/places`).then(r=>r.json());assert.equal(search.results.length,3);assert.equal(imageCalls,0);assert.ok(Date.now()-start<1000);
    const details=await fetch(`${url}/api/places/details?provider=osm&providerId=way/10`).then(r=>r.json());assert.equal(details.mode,'snapshot');assert.equal(details.details.id,'way/10');
    const image=await fetch(`${url}/api/places/image?provider=osm&providerId=node/1`).then(r=>r.json());assert.equal(image.photoStatus,'transient_failure');
    assert.equal((await fetch(`${url}/api/places`).then(r=>r.json())).results.length,3);
  } finally {server.closeAllConnections();await new Promise(r=>server.close(r));}
});
test('missing snapshot logs safe diagnostic and permits live fallback; corrupt metadata rejected',()=>{
  const logs=[];assert.equal(loadSnapshot('missing-test-file',line=>logs.push(JSON.parse(line))),null);assert.equal(logs[0].category,'missing');
  assert.throws(()=>createSnapshot({version:1,metadata:{coverage:COVERAGE},venues:[]}));
});
test('actual binary PBF decoder feeds importer and reads source replication date',async()=>{
  const fs=require('node:fs'),os=require('node:os'),path=require('node:path');
  const parsers=require('osm-pbf-parser/lib/parsers');
  const strings=['','name','Binary fixture','amenity','cafe'];
  const raw=parsers.osm.PrimitiveBlock.encode({stringtable:{s:strings.map(s=>Buffer.from(s))},primitivegroup:[{dense:{id:[1],lat:[145844000],lon:[1210568000],keys_vals:[1,2,3,4,0]}}]});
  const header=parsers.osm.HeaderBlock.encode({required_features:['OsmSchema-V0.6','DenseNodes'],osmosis_replication_timestamp:1796083200});
  function block(type,data){const blob=parsers.file.Blob.encode({zlib_data:require('node:zlib').deflateSync(data),raw_size:data.length});const head=parsers.file.BlobHeader.encode({type,datasize:blob.length});const n=Buffer.alloc(4);n.writeUInt32BE(head.length);return Buffer.concat([n,head,blob]);}
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'faro-pbf-test-')),filename=path.join(dir,'fixture.osm.pbf');
  try {fs.writeFileSync(filename,Buffer.concat([block('OSMHeader',header),block('OSMData',raw)]));let metadata;const result=await assemble(async visit=>{metadata=await readPbf(filename,visit);});assert.equal(result.rows.length,1);assert.equal(result.rows[0][4].name,'Binary fixture');assert.equal(metadata.osmosis_replication_timestamp,1796083200);}
  finally {fs.rmSync(dir,{recursive:true,force:true});}
});
