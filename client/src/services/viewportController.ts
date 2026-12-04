import type {MapResponse,PlacesSearchParams} from './api';
export function createViewportController(fetcher:(params:PlacesSearchParams,bounds:string,zoom:number,signal:AbortSignal)=>Promise<MapResponse>,receive:(data:MapResponse,params:PlacesSearchParams)=>void,failed:()=>void,delay=250) {
  let generation=0,timer:ReturnType<typeof setTimeout>|undefined,request:AbortController|undefined;
  const cancel=()=>{generation++;clearTimeout(timer);request?.abort();};
  return {cancel,schedule(params:PlacesSearchParams,viewport:{bounds:string;zoom:number}) {
    cancel();const current=generation;request=new AbortController();const signal=request.signal;
    timer=setTimeout(async()=>{
      try{const data=await fetcher(params,viewport.bounds,viewport.zoom,signal);if(current===generation&&!signal.aborted)receive(data,params);}
      catch{if(current===generation&&!signal.aborted)failed();}
    },delay);
  }};
}
