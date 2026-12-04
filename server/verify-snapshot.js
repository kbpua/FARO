const fs = require('node:fs');
const { SNAPSHOT_PATH, loadSnapshot } = require('./snapshot');
const snapshot=loadSnapshot();
if(!snapshot) {console.error('Snapshot is missing or unreadable. Generate it before deploying; runtime will fall back to live providers.');process.exitCode=1;}
else console.log(JSON.stringify({...snapshot.metadata,compressedBytes:fs.statSync(SNAPSHOT_PATH).size},null,2));
