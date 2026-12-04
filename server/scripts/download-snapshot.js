const fs = require('node:fs');
const path = require('node:path');
const { Readable } = require('node:stream');
const { pipeline } = require('node:stream/promises');
const { createHash } = require('node:crypto');
const { SOURCE } = require('../snapshot-format');
async function main() {
  const directory = path.resolve(__dirname, '../../imports');
  fs.mkdirSync(directory, {recursive:true});
  const state = await fetch(SOURCE.replace('-latest.osm.pbf', '-updates/state.txt'), {signal:AbortSignal.timeout(30000)});
  if (!state.ok) throw Error(`Geofabrik state HTTP ${state.status}`);
  const stateText = await state.text();
  const timestamp = stateText.match(/^timestamp=(.+)$/m)?.[1].replace(/\\:/g, ':');
  if (!timestamp || !Number.isFinite(Date.parse(timestamp))) throw Error('Missing source replication date');
  const response = await fetch(SOURCE, {signal:AbortSignal.timeout(600000)});
  if (!response.ok) throw Error(`Geofabrik extract HTTP ${response.status}`);
  const target = path.join(directory, 'philippines-latest.osm.pbf');
  const hash = createHash('sha256');
  const stream = Readable.fromWeb(response.body);
  let bytes=0, last=0;
  stream.on('data', chunk => {hash.update(chunk); bytes+=chunk.length; if(Date.now()-last>10000) {console.log(`Downloaded ${Math.round(bytes/1048576)} MiB`);last=Date.now();}});
  await pipeline(stream, fs.createWriteStream(`${target}.part`));
  fs.renameSync(`${target}.part`, target);
  const provenance = { source:SOURCE, dataDate:timestamp, downloadedAt:new Date().toISOString(), sha256:hash.digest('hex'), bytes };
  fs.writeFileSync(`${target}.source.json`, JSON.stringify(provenance,null,2)+'\n');
  console.log(JSON.stringify(provenance));
}
main().catch(error=>{ console.error(error.message); process.exitCode=1; });
