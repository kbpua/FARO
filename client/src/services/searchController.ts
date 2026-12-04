import { PlacesSearchParams, SearchResponse } from './api';

// One scheduling path for edits, explicit submission and retry. Cancellation and
// generation checks protect against providers that resolve after abort.
export function createSearchController(
  fetcher: (params: PlacesSearchParams) => Promise<SearchResponse>,
  receive: (response: SearchResponse) => void,
  loading: () => void,
  now = Date.now,
) {
  let generation = 0;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let abort: AbortController | undefined;
  const cache = new Map<string, { at: number; data: SearchResponse }>();
  let activeParams: PlacesSearchParams | undefined;
  let activeResponse: SearchResponse | undefined;
  let paging=false;
  const cancel = () => { generation++; clearTimeout(timer); abort?.abort(); };
  return {
    cancel,
    async loadMore() {
      if(paging || !activeParams || !activeResponse?.nextCursor) return;
      const current=generation, previous=activeResponse;
      const controller=new AbortController();abort=controller;paging=true;
      receive({...previous,paging:true,pageError:undefined});
      try {
        const next=await fetcher({...activeParams,cursor:previous.nextCursor!,signal:controller.signal});
        if(current!==generation || controller.signal.aborted) return;
        if(next.status==='failed') throw Error('Next page unavailable');
        const ids=new Set(previous.results.map(p=>p.id));
        activeResponse={...previous,nextCursor:next.nextCursor,results:[...previous.results,...next.results.filter(p=>!ids.has(p.id))],paging:false,pageError:undefined};
        receive(activeResponse);
      }catch(error) {
        if(current!==generation || controller.signal.aborted) return;
        const expired=(error as {response?:{status?:number}}).response?.status===409;
        activeResponse={...previous,paging:false,pageError:expired?'Results expired. Refresh this search to continue.':'Could not load more places. Try again.'};
        receive(activeResponse);
      }finally {if(current===generation)paging=false;}
    },
    schedule(params: PlacesSearchParams, immediate: boolean) {
      cancel();
      activeParams=params;activeResponse=undefined;paging=false;
      const current = generation;
      const key = JSON.stringify(params);
      loading();
      timer = setTimeout(async () => {
        abort = new AbortController();
        const signal = abort.signal;
        let response: SearchResponse;
        try { response = await fetcher({ ...params, signal }); }
        catch { response = { results: [], status: 'failed' }; }
        if (current !== generation || signal.aborted) return;
        const cached = cache.get(key);
        if (response.status === 'failed' && cached && now() - cached.at <= 600000) {
          response = { ...cached.data, status: 'stale', stale: true, degraded: true };
        } else if (response.status === 'results' && !response.degraded && !response.stale) {
          cache.delete(key);
          const updatedAt = Date.parse(response.updatedAt || '');
          cache.set(key, { at: Number.isFinite(updatedAt) ? Math.min(updatedAt, now()) : now(), data: response });
          while (cache.size > 20) cache.delete(cache.keys().next().value!);
        }
        activeResponse=response;receive(response);
      }, immediate ? 0 : 500);
    },
  };
}
