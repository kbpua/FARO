const fs = require('node:fs');
const path = require('node:path');
const { gzipSync } = require('node:zlib');
const { createHash } = require('node:crypto');
const { pipeline } = require('node:stream/promises');
const { Writable } = require('node:stream');
const { COVERAGE, SOURCE, pack } = require('../snapshot-format');
const { mapOverpassElement } = require('../overpass');

// Read the extract three times; retain only candidate features and their geometry.
// Centers are bounding-box centers, matching Overpass's `out center` convention.
async function readPbf(filename, visit) {
  const pbf = require('osm-pbf-parser');
  const primitives = new pbf.PrimitivesParser();
  await pipeline(fs.createReadStream(filename), new pbf.BlobParser(), new pbf.BlobDecompressor(), primitives, new Writable({objectMode:true, write(batch, _encoding, next) {
    try { for (const item of batch) visit(item); next(); } catch(error) {next(error);}
  }}));
  // Pinned parser 2.3.0 retains the decoded PBF HeaderBlock here.
  return primitives._osmheader;
}
const union = boxes => boxes.length && boxes.every(Boolean) ? boxes.reduce((a,b)=>[Math.min(a[0],b[0]),Math.min(a[1],b[1]),Math.max(a[2],b[2]),Math.max(a[3],b[3])],[Infinity,Infinity,-Infinity,-Infinity]) : null;
function candidate(item) { return Boolean(mapOverpassElement({...item, ...(item.type === 'node' ? {} : {center:{lat:0,lon:0}})})?.category); }
async function assemble(read) {
  const nodes=[], ways=new Map(), relations=new Map(), candidates=[];
  await read(item=> {
    if (item.type==='node') { const row=pack(item); if(row) nodes.push(row); }
    else if(item.type==='way' && candidate(item)) { ways.set(item.id,item); candidates.push(item); }
    else if(item.type==='relation') { relations.set(item.id,item); if(candidate(item)) candidates.push(item); }
  });
  const neededWays=new Set(ways.keys()), neededNodes=new Set(), visited=new Set();
  function needRelation(id) {
    if(visited.has(id)) return; visited.add(id);
    for(const member of relations.get(id)?.members || []) {
      if(member.type==='way') neededWays.add(member.id);
      else if(member.type==='node') neededNodes.add(member.id);
      else if(member.type==='relation') needRelation(member.id);
    }
  }
  for(const item of candidates) if(item.type==='relation') needRelation(item.id);
  await read(item=> { if(item.type==='way' && neededWays.has(item.id)) { ways.set(item.id,item); for(const ref of item.refs) neededNodes.add(ref); } });
  const locations=new Map();
  await read(item=> { if(item.type==='node' && neededNodes.has(item.id)) locations.set(item.id,[item.lon,item.lat,item.lon,item.lat]); });
  const wayBounds=new Map();
  for(const [id,way] of ways) wayBounds.set(id,union(way.refs.map(ref=>locations.get(ref))));
  const relationBounds=new Map();
  function bounds(id, stack=new Set()) {
    if(stack.has(id)) return null;
    if(relationBounds.has(id)) return relationBounds.get(id);
    const relation=relations.get(id); if(!relation) return null;
    const next=new Set([...stack,id]);
    const box=union(relation.members.map(m=>m.type==='node'?locations.get(m.id):m.type==='way'?wayBounds.get(m.id):bounds(m.id,next)));
    relationBounds.set(id,box); return box;
  }
  let skippedGeometry=0;
  for(const item of candidates) {
    const box=item.type==='way'?wayBounds.get(item.id):bounds(item.id);
    if(!box) {skippedGeometry++;continue;}
    const row=pack({...item,center:{lat:(box[1]+box[3])/2,lon:(box[0]+box[2])/2}});
    if(row) nodes.push(row);
  }
  nodes.sort((a,b)=>a[0].localeCompare(b[0]) || Number(a[1])-Number(b[1]));
  return { rows:nodes, skippedGeometry };
}
function documentFor(rows, provenance, extra={}) {
  if(!Number.isFinite(Date.parse(provenance.dataDate))) throw Error('A valid source data date is required');
  return {version:1, metadata:{source:SOURCE,dataDate:provenance.dataDate,generatedAt:new Date().toISOString(),sourceSha256:provenance.sha256,coverage:COVERAGE,license:'ODbL-1.0',attribution:'© OpenStreetMap contributors',licenseUrl:'https://opendatacommons.org/licenses/odbl/1-0/',sourceAttributionUrl:'https://www.openstreetmap.org/copyright',coordinateMethod:'OSM nodes; complete member bounding-box centers for ways and relations',venueCount:rows.length,...extra},venues:rows};
}
async function main(args) {
  const input=args[0];
  if(!input) throw Error('Usage: node server/scripts/import-snapshot.js imports/philippines-latest.osm.pbf [output.json.gz]');
  const provenance=JSON.parse(fs.readFileSync(`${input}.source.json`,'utf8'));
  if(provenance.source!==SOURCE) throw Error('Expected Geofabrik Philippines source provenance');
  const hash=createHash('sha256'); for await(const chunk of fs.createReadStream(input)) hash.update(chunk);
  if(hash.digest('hex')!==provenance.sha256) throw Error('Source checksum does not match download provenance');
  console.log('Importing named FARO categories (three streaming PBF passes)...');
  let header;
  const {rows,skippedGeometry}=await assemble(async visit=>{const h=await readPbf(input,visit);header ||= h;});
  const timestamp=header?.osmosis_replication_timestamp;
  if(!Number.isFinite(timestamp) || timestamp<=0) throw Error('PBF is missing its replication timestamp; refusing an undated snapshot');
  provenance.dataDate=new Date(timestamp*1000).toISOString();
  if(!rows.length) throw Error('Refusing to package an empty production snapshot');
  const doc=documentFor(rows,provenance,{skippedGeometry});
  const output=path.resolve(args[1] || path.join(__dirname,'../data/metro-manila.json.gz'));
  fs.mkdirSync(path.dirname(output),{recursive:true});
  const compressed=gzipSync(JSON.stringify(doc),{level:9});
  fs.writeFileSync(`${output}.part`,compressed);fs.renameSync(`${output}.part`,output);
  console.log(JSON.stringify({...doc.metadata,output,compressedBytes:compressed.length},null,2));
}
if(require.main===module) main(process.argv.slice(2)).catch(error=>{console.error(error.message);process.exitCode=1;});
module.exports={assemble,documentFor,readPbf};
