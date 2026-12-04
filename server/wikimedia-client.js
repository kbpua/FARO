const axios = require('axios');
const { upstream } = require('./diagnostics');
function userAgent(env=process.env) {
  const contact=env.WIKIMEDIA_CONTACT || (env.VERCEL_PROJECT_PRODUCTION_URL ? `https://${env.VERCEL_PROJECT_PRODUCTION_URL}` : env.VERCEL_URL ? `https://${env.VERCEL_URL}` : '');
  const agent=env.WIKIMEDIA_USER_AGENT || (contact ? `FARO/2.1 (${contact}) axios/${axios.VERSION}` : '');
  if(!agent || /[\r\n]/.test(agent) || !/(https?:\/\/|[^\s]+@[^\s]+)/.test(agent)) throw Object.assign(Error('Wikimedia client contact is not configured'),{code:'CLIENT_CONFIGURATION'});
  return agent;
}
function createWikimediaClient() {
  let active=0, cooldown=0;
  const queue=[];
  async function get(url,params) {
    if(Date.now()<cooldown) throw Object.assign(Error('Wikimedia backoff'),{code:'BACKOFF'});
    if(queue.length>=16) throw Object.assign(Error('Wikimedia queue full'),{code:'QUEUE_FULL'});
    const agent=userAgent();
    await new Promise(resolve=> {if(active<2) {active++;resolve();} else queue.push(resolve);});
    try {
      if(Date.now()<cooldown) throw Object.assign(Error('Wikimedia backoff'),{code:'BACKOFF'});
      const response=await upstream(url.includes('wikidata')?'wikidata':'commons',async()=>{
        const response=await axios.get(url,{params:{...params,maxlag:5},timeout:6000,headers:{'User-Agent':agent,Accept:'application/json'}});
        if(['maxlag','ratelimited'].includes(response.data?.error?.code)) throw Object.assign(Error('Wikimedia throttled'),{code:'UPSTREAM_RATE_LIMIT',response});
        return response;
      },data=> typeof data==='object' && data!==null && !data.error && (data.query || data.entities));
      return response.data;
    } catch(error) {
      if(error.response?.status===429 || error.response?.status===403 || error.code==='UPSTREAM_RATE_LIMIT') {
        const retry=error.response.headers?.['retry-after'];
        const delay=Number.isFinite(Number(retry))?Number(retry)*1000:Math.max(0,Date.parse(retry)-Date.now()) || 30000;
        cooldown=Date.now()+Math.max(1000,delay);
      }
      throw error;
    } finally {const next=queue.shift();if(next)next();else active--;}
  }
  return get;
}
module.exports={userAgent,createWikimediaClient};
