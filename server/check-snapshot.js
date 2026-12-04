// Real packaged data; controlled provider outage. No provider credentials needed.
const fs=require('node:fs');
const path=require('node:path');
const assert=require('node:assert/strict');
const {once}=require('node:events');
async function main() {
  const cold=performance.now();
  const {createApp}=require('./server');let liveCalls=0;
  const fail=async()=>{liveCalls++;throw Object.assign(Error('Controlled provider outage'),{code:'ETIMEDOUT'});};
  const server=createApp({osm:fail,keys:()=>({})}).listen(0,'127.0.0.1');await once(server,'listening');
  const base=`http://127.0.0.1:${server.address().port}`;const metrics=[];
  try {
    for(const [name,query] of [['megamall-all',''],['megamall-malls','&category=mall'],['megamall-korean','&cuisine=korean'],['covered-empty','&keyword=faro_no_such_venue_739128'],['boundary-outage','&lng=121.14&radius=12000'],['outside-outage','&lat=10.3&lng=123.9']]) {
      const start=performance.now(),before=liveCalls;
      const params=new URLSearchParams('lat=14.5844&lng=121.0568&radius=5000'+query); // Last duplicate value wins below.
      const unique=Object.fromEntries(params.entries());
      const response=await fetch(`${base}/api/places?${new URLSearchParams(unique)}`);const data=await response.json();
      const result={name,httpStatus:response.status,status:data.status,coverage:data.snapshotCoverage || 'outside',partialCoverage:Boolean(data.partialCoverage),venues:data.total ?? data.results.length,returnedPage:data.results.length,uniqueVenues:data.total ?? new Set(data.results.map(p=>p.id)).size,providers:data.providers,timeToResultsMs:Math.round((performance.now()-start)*10)/10,liveCalls:liveCalls-before,sample:data.results.slice(0,3).map(p=>({id:p.id,name:p.name})),snapshotDataDate:data.snapshotDataDate};
      if(!metrics.length) result.coldStartToResultsMs=Math.round((performance.now()-cold)*10)/10;
      if(name==='megamall-all') {assert.ok(result.venues>0);assert.equal(result.liveCalls,0);assert.equal(data.mode,'snapshot');}
      if(name==='covered-empty') {assert.equal(response.status,200);assert.equal(data.status,'empty');assert.equal(result.liveCalls,0);}
      if(name==='boundary-outage') {assert.ok(result.venues>0);assert.equal(data.partialCoverage,true);}
      if(name==='outside-outage') {assert.equal(response.status,503);assert.equal(data.status,'failed');}
      metrics.push(result);
    }
    const report={checkedAt:new Date().toISOString(),data:'real Geofabrik processed snapshot',providers:'controlled outage',metrics};
    fs.writeFileSync(path.join(__dirname,'snapshot-check-results.json'),JSON.stringify(report,null,2)+'\n');console.log(JSON.stringify(report,null,2));
  } finally {server.closeAllConnections();await new Promise(r=>server.close(r));}
}
main().catch(error=>{console.error(error.message);process.exitCode=1;});
