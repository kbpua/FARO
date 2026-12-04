const fs=require('node:fs');
const path=require('node:path');
const {createHash}=require('node:crypto');
const {SNAPSHOT_PATH}=require('./snapshot');
const directory=path.resolve('.vercel/output/functions');
if(!fs.existsSync(directory)) {console.error('No local Vercel function artifact. After an authorized `vercel build`, run this check again.');process.exitCode=1;}
else {
  const files=fs.readdirSync(directory,{recursive:true}).map(p=>path.join(directory,p));
  const snapshots=files.filter(p=>p.endsWith(`${path.sep}server${path.sep}data${path.sep}metro-manila.json.gz`));
  const hash=file=>createHash('sha256').update(fs.readFileSync(file)).digest('hex');
  if(!snapshots.length || snapshots.some(file=>hash(file)!==hash(SNAPSHOT_PATH))) {console.error('Packaged snapshot is missing or differs from the prepared index.');process.exitCode=1;}
  else if(files.some(file=>/\.osm\.pbf(?:\.part)?$|[\\/]test-[^\\/]+$/.test(file))) {console.error('An extract or test fixture was included in the function artifact.');process.exitCode=1;}
  else console.log(`Verified ${snapshots.length} function snapshot(s), byte-identical to the prepared index; no raw extract or test files.`);
}
