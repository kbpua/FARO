import { useEffect, useRef, useState } from 'react';
import { fetchNearbyPlaces, PlacesSearchParams, SearchResponse } from '../services/api';
import { createSearchController } from '../services/searchController';

export function useVenueSearch(params: PlacesSearchParams, submitNonce: number) {
  const [response, setResponse] = useState<SearchResponse>({ results: [], status: 'empty' });
  const [loading, setLoading] = useState(true);
  const previousSubmit = useRef(submitNonce);
  const controller = useRef<ReturnType<typeof createSearchController>>();
  if (!controller.current) controller.current = createSearchController(fetchNearbyPlaces,
    data => { setResponse(data); setLoading(false); }, () => setLoading(true));
  useEffect(() => {
    const explicit = previousSubmit.current !== submitNonce;
    previousSubmit.current = submitNonce;
    controller.current!.schedule(params, explicit);
    return () => controller.current!.cancel();
  }, [params, submitNonce]);
  return { response, loading, loadMore: () => controller.current!.loadMore() };
}
