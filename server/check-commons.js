const fs=require('node:fs');
const path=require('node:path');
async function main() {
  const {loadSnapshot}=require('./snapshot');const {getPlaceImage}=require('./imageService');const {upstream}=require('./diagnostics');const axios=require('axios');
  const venue=loadSnapshot()?.details(process.argv[2] || 'node/1318753524');
  if(!venue) throw Error('Linked venue is not in the packaged snapshot');
  const start=performance.now();const photo=await getPlaceImage(venue);
  const report={checkedAt:new Date().toISOString(),venue:{id:venue.id,name:venue.name,file:venue.tags.wikimedia_commons},photo,durationMs:Math.round(performance.now()-start)};
  if(photo.imageUrl) {
    try {const response=await upstream('commons_thumbnail',()=>axios.get(photo.imageUrl,{responseType:'arraybuffer',timeout:10000,headers:{'User-Agent':require('./wikimedia-client').userAgent()}}),()=>true);report.thumbnail={...response.diagnostic,bytes:response.data.length};}
    catch(error) {report.thumbnail=error.diagnostic;}
  }
  fs.writeFileSync(path.join(__dirname,'commons-check-results.json'),JSON.stringify(report,null,2)+'\n');console.log(JSON.stringify(report,null,2));
  if(photo.photoStatus!=='available') process.exitCode=1;
}
main().catch(error=>{console.error(error.message);process.exitCode=1;});
