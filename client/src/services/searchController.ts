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
  const cancel = () => { generation++; clearTimeout(timer); abort?.abort(); };
  return {
    cancel,
    schedule(params: PlacesSearchParams, immediate: boolean) {
      cancel();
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
        receive(response);
      }, immediate ? 0 : 500);
    },
  };
}
