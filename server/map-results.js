const inside=(p,b)=>(b[0]<=b[2]?p.lng>=b[0]&&p.lng<=b[2]:p.lng>=b[0]||p.lng<=b[2])&&p.lat>=b[1]&&p.lat<=b[3];
function mapResults(set,query) {
  const b=String(query.bounds||'').split(',').map(Number),zoom=Number(query.zoom);
  if(b.length!==4||!b.every(Number.isFinite)||Math.abs(b[0])>180||Math.abs(b[2])>180||b[1]<-85.051129||b[3]>85.051129||b[1]>b[3]||!Number.isFinite(zoom)||zoom<0||zoom>22)throw Object.assign(Error('Invalid map bounds or zoom'),{status:400});
  const matches=set.results.filter(p=>inside(p,b));
  const total=matches.length;
  if(total<=160)return {places:matches,clusters:[],total};
  const project=p=>[(p.lng+180)/360,(1-Math.log(Math.tan(p.lat*Math.PI/180)+1/Math.cos(p.lat*Math.PI/180))/Math.PI)/2];
  let cells,step=64/(256*2**Math.floor(zoom));
  do {
    cells=new Map();
    for(const p of matches){const [x,y]=project(p),key=`${Math.floor(x/step)}:${Math.floor(y/step)}`;if(!cells.has(key))cells.set(key,[]);cells.get(key).push(p);}
    if(cells.size>160)step*=2;
  }while(cells.size>160);
  const places=[],clusters=[];
  for(const [key,pool] of cells) {
    if(pool.length===1){places.push(pool[0]);continue;}
    const bounds=pool.reduce((b,p)=>[Math.min(b[0],p.lng),Math.min(b[1],p.lat),Math.max(b[2],p.lng),Math.max(b[3],p.lat)],[180,90,-180,-90]);
    clusters.push({id:`${step}:${key}`,count:pool.length,lat:pool.reduce((n,p)=>n+p.lat,0)/pool.length,lng:pool.reduce((n,p)=>n+p.lng,0)/pool.length,bounds});
  }
  return {places,clusters,total};
}
module.exports={mapResults,inside};
