const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto'),assert=require('node:assert/strict');
const {once}=require('node:events');
async function main() {
  const baseline=JSON.parse(fs.readFileSync(path.join(__dirname,'rockwell-baseline.json')));
  const checksum=crypto.createHash('sha256').update(fs.readFileSync(path.join(__dirname,'data/metro-manila.json.gz'))).digest('hex');
  assert.equal(checksum,baseline.snapshotSha256,'Use the same snapshot for a valid comparison');
  const {createApp}=require('./server');let liveCalls=0;
  const server=createApp({osm:async()=>{liveCalls++;throw Error('Controlled outage');},keys:()=>({})}).listen(0,'127.0.0.1');await once(server,'listening');
  const base=`http://127.0.0.1:${server.address().port}`,query=new URLSearchParams(baseline.coordinates).toString();
  const get=async route=>{const start=performance.now(),r=await fetch(base+route),body=await r.text();return {data:JSON.parse(body),bytes:Buffer.byteLength(body),ms:performance.now()-start};};
  try {
    const first=await get(`/api/places?${query}`);assert.equal(first.data.total,baseline.total);assert.equal(first.data.results.length,40);
    const ids=first.data.results.map(p=>p.id);let cursor=first.data.nextCursor,pages=1;
    while(cursor){const page=await get(`/api/places?${query}&cursor=${cursor}`);ids.push(...page.data.results.map(p=>p.id));cursor=page.data.nextCursor;pages++;}
    assert.equal(ids.length,baseline.total);assert.equal(new Set(ids).size,baseline.total);
    // Model Leaflet's viewport at the app's 5 km starting zoom: 900 x 600 CSS px.
    const {lat,lng}=baseline.coordinates,z=15,scale=256*2**z;
    const x=(lng+180)/360,y=(1-Math.log(Math.tan(lat*Math.PI/180)+1/Math.cos(lat*Math.PI/180))/Math.PI)/2;
    const toLat=y=>Math.atan(Math.sinh(Math.PI*(1-2*y)))*180/Math.PI;
    const bounds=[(x-450/scale)*360-180,toLat(y+300/scale),(x+450/scale)*360-180,toLat(y-300/scale)];
    const map=await get(`/api/places/map?${query}&bounds=${bounds.join(',')}&zoom=${z}`);
    assert.ok(map.data.places.length+map.data.clusters.length<=160);
    const count=map.data.places.length+map.data.clusters.reduce((n,c)=>n+c.count,0);assert.equal(count,map.data.total);assert.equal(liveCalls,0);
    const report={checkedAt:new Date().toISOString(),baseline,after:{responseBytes:first.bytes,responseMs:first.ms,total:first.data.total,initialRowRecords:40,mapViewport:{width:900,height:600,zoom:z,bounds},mapResponseBytes:map.bytes,mapResponseMs:map.ms,initialMapRecords:map.data.places.length+map.data.clusters.length,individualMarkers:map.data.places.length,aggregateMarkers:map.data.clusters.length,mapMatchingVenues:map.data.total,completePages:pages,uniquePagedVenues:new Set(ids).size,liveCalls},measurement:'Local HTTP including JSON parsing. Render counts are component input records, not observed browser DOM/paint. Viewport is modeled, not a manual observation; photos excluded from venue requests.'};
    fs.writeFileSync(path.join(__dirname,'rockwell-comparison.json'),JSON.stringify(report,null,2)+'\n');console.log(JSON.stringify(report,null,2));
  } finally{server.closeAllConnections();await new Promise(r=>server.close(r));}
}
main().catch(error=>{console.error(error.message);process.exitCode=1;});
