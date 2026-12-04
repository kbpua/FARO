const fs = require('node:fs');
const path = require('node:path');
const { gunzipSync } = require('node:zlib');
const { mapOverpassElement, haversine } = require('./overpass');
const { unpack } = require('./snapshot-format');
const SNAPSHOT_PATH = path.join(__dirname, 'data', 'metro-manila.json.gz');
function createSnapshot(doc) {
  const m=doc?.metadata,b=m?.coverage?.bounds;
  if(doc?.version!==1 || !Array.isArray(b) || b.length!==4 || !b.every(Number.isFinite) || b[0]>=b[2] || b[1]>=b[3] || !Number.isFinite(Date.parse(m.dataDate)) || m.venueCount!==doc.venues?.length || m.fixture) throw Error('Invalid snapshot metadata');
  const byId=new Map(), grid=new Map();
  const cell=(lat,lng)=>`${Math.floor(lat*100)}:${Math.floor(lng*100)}`;
  for(const row of doc.venues) {
    const p=mapOverpassElement(unpack(row));
    if(!p?.category || !/^(node|way|relation)\/\d+$/.test(p.id) || byId.has(p.id) || p.lng<b[0] || p.lng>b[2] || p.lat<b[1] || p.lat>b[3]) throw Error('Invalid snapshot venue');
    // Opening hours can change since the extract; snapshot data cannot confirm open now.
    p.openNow=null;
    byId.set(p.id,p); const key=cell(p.lat,p.lng); if(!grid.has(key)) grid.set(key,[]); grid.get(key).push(p);
  }
  function extent(p) {
    const angular=p.radius/6371000, dy=angular*180/Math.PI;
    const dx=Math.asin(Math.min(1,Math.sin(angular)/Math.cos(p.lat*Math.PI/180)))*180/Math.PI;
    return [p.lng-dx,p.lat-dy,p.lng+dx,p.lat+dy];
  }
  return {
    metadata:m,
    coverage(p) {
      const e=extent(p);
      if(e[0]>=b[0] && e[1]>=b[1] && e[2]<=b[2] && e[3]<=b[3]) return 'full';
      if(e[2]<b[0] || e[0]>b[2] || e[3]<b[1] || e[1]>b[3]) return 'outside';
      const lat=Math.max(b[1],Math.min(b[3],p.lat)),lng=Math.max(b[0],Math.min(b[2],p.lng));
      return haversine(lat,lng,p.lat,p.lng)*1000<=p.radius ? 'partial':'outside';
    },
    search(p) {
      const e=extent(p), results=[];
      for(let y=Math.floor(Math.max(e[1],b[1])*100);y<=Math.floor(Math.min(e[3],b[3])*100);y++) for(let x=Math.floor(Math.max(e[0],b[0])*100);x<=Math.floor(Math.min(e[2],b[2])*100);x++) {
        for(const venue of grid.get(`${y}:${x}`)||[]) results.push({...venue,distance:haversine(p.lat,p.lng,venue.lat,venue.lng)});
      }
      return results;
    },
    details(id) {
      const p=byId.get(id); if(!p) return null;
      return {...p,phone:p.tags['contact:phone']||p.tags.phone||null,website:p.tags['contact:website']||p.tags.website||null,openingHours:p.tags.opening_hours?[p.tags.opening_hours]:null,photos:[],reviews:[],pros:[],cons:[],snapshotDataDate:m.dataDate};
    }
  };
}
function loadSnapshot(filename=SNAPSHOT_PATH, log=console.warn) {
  try {const data=fs.readFileSync(filename);const snapshot=createSnapshot(JSON.parse(gunzipSync(data)));return snapshot;}
  catch(error) {log(JSON.stringify({event:'snapshot_unavailable',category:error.code==='ENOENT'?'missing':'unreadable',liveFallback:true}));return null;}
}
module.exports={SNAPSHOT_PATH,createSnapshot,loadSnapshot};
