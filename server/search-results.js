const {createHash,randomInt}=require('node:crypto');
const {BoundedCache}=require('./cache');
const hash=value=>createHash('sha256').update(JSON.stringify(value)).digest('hex').slice(0,24);
const compareId=(a,b)=>a.id<b.id?-1:a.id>b.id?1:0;
function sortPlaces(places,sort='nearest') {
  return [...places].sort((a,b)=>(sort==='name'?a.name.localeCompare(b.name,'en',{sensitivity:'base'}):(a.distance??Infinity)-(b.distance??Infinity)) || compareId(a,b));
}
const invalid=message=>Object.assign(Error(message),{status:400});
const expired=()=>Object.assign(Error('Search results expired. Refresh this search to continue.'),{status:409});
function createSearchResults(discover,snapshot) {
  const sets=new BoundedCache(30,600000),pending=new Map();
  async function resolve(params,sort='nearest',cursor,reuse=false) {
    if(!['nearest','name'].includes(sort)) throw invalid('Invalid sort');
    const key=hash([params,sort]);let token;
    if(cursor) {
      try {if(typeof cursor!=='string'||cursor.length>600)throw Error();token=JSON.parse(Buffer.from(cursor,'base64url'));if(token.key!==key||!Number.isSafeInteger(token.offset)||token.offset<0||typeof token.version!=='string')throw Error();}
      catch {throw invalid('Invalid page token for this search');}
    }
    let set=sets.get(key)?.value;
    if(!cursor && !reuse) set=undefined; // Explicit search/retry revalidates via discovery's existing freshness/outage policy.
    // A covered snapshot can reproduce a page on another serverless instance.
    // Live continuations never silently re-query providers when their set expires.
    if(!set && token && snapshot?.coverage(params)!=='full') throw expired();
    if(!set) {
      if(!pending.has(key)) pending.set(key,discover(params).then(payload=>{
        const results=sortPlaces(payload.results,sort);
        const value={...payload,results,key,version:hash([results.map(p=>p.id),payload.snapshotDataDate || payload.updatedAt])};
        if(payload.status!=='failed')sets.set(key,value);
        return value;
      }).finally(()=>pending.delete(key)));
      set=await pending.get(key);
    }
    if(token && (token.version!==set.version || token.offset>set.results.length)) throw expired();
    return {set,offset:token?.offset||0};
  }
  function page(set,offset,size=40) {
    size=Number(size);if(!Number.isInteger(size)||size<1||size>100)throw invalid('Page size must be between 1 and 100');
    const {results,key,version,...metadata}=set;
    const end=Math.min(results.length,offset+size);
    return {...metadata,results:results.slice(offset,end),total:results.length,nextCursor:end<results.length?Buffer.from(JSON.stringify({key,version,offset:end})).toString('base64url'):null};
  }
  function random(set,query) {
    const distance=Number(query.maxDistanceKm ?? 25),price=Number(query.maxPrice ?? 0),category=String(query.surpriseCategory || 'all');
    if(!Number.isFinite(distance)||distance<=0||distance>25||!Number.isInteger(price)||price<0||price>4||!['all','cafe','restaurant','dessert','rooftop','mall','scenic'].includes(category))throw invalid('Invalid Surprise Me filters');
    const pool=set.results.filter(p=>(category==='all'||p.categories?.includes(category)||p.category===category) && (!price||(p.priceLevel!=null&&p.priceLevel<=price)) && p.distance!=null && p.distance<=distance);
    return {place:pool.length?pool[randomInt(pool.length)]:null,total:pool.length};
  }
  return {resolve,page,random};
}
module.exports={createSearchResults,sortPlaces};
