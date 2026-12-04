import { VenuePhoto } from '../types/place';
import axios from 'axios';
import { Place, PlaceDetails, GeocodeResult } from '../types/place';
const api = axios.create({ baseURL: '/api', timeout: 35000 });

export interface PlacesSearchParams {
  lat: number; lng: number; radius?: number; category?: string; type?: string;
  cuisine?: string; occasion?: string; vibe?: string; minRating?: number;
  priceLevels?: number[]; onlyOpenNow?: boolean; keyword?: string; query?: string; signal?: AbortSignal;
}
export interface SearchResponse {
  snapshotDataDate?: string; snapshotCoverage?: 'full' | 'partial'; partialCoverage?: boolean;
  results: Place[];
  status: 'results' | 'empty' | 'failed' | 'stale';
  stale?: boolean; degraded?: boolean; updatedAt?: string; providers?: string[];
  cuisineDataLimited?: boolean; metadataNotice?: string;
}
export async function fetchNearbyPlaces(params: PlacesSearchParams): Promise<SearchResponse> {
  const { signal, priceLevels, ...search } = params;
  const res = await api.get('/places', {
    params: { ...search, priceLevels: priceLevels?.join(',') }, signal,
    validateStatus: status => status === 200 || status === 503,
  });
  if (!Array.isArray(res.data?.results) || !['results', 'empty', 'failed', 'stale'].includes(res.data.status)) throw new Error('Invalid venue response');
  return { ...res.data, results: res.data.results.filter((p: Place) => p.verification === 'live' && !p.id.startsWith('mock_place_')) };
}
export async function fetchPlaceDetails(place: Place, signal?: AbortSignal): Promise<PlaceDetails | null> {
  if (place.verification === 'unverified' || !place.provider || !place.providerId) return null;
  const res = await api.get('/places/details', {
    params: { provider: place.provider, providerId: place.providerId }, signal,
    validateStatus: status => status === 200 || status === 503,
  });
  return res.data?.success ? res.data.details : null;
}
export async function fetchPlaceImage(place: Place, signal?: AbortSignal): Promise<VenuePhoto> {
  const res = await api.get('/places/image', { params: { provider: place.provider, providerId: place.providerId }, signal });
  return res.data;
}
export async function geocodeAddress(address: string): Promise<GeocodeResult | null> {
  try {
    const { data } = await api.get('/geocode', { params: { address } });
    return data?.success ? { lat: data.lat, lng: data.lng, displayName: data.displayName, city: data.city } : null;
  } catch { return null; }
}
export async function fetchGeocodeSuggestions(query: string): Promise<GeocodeResult[]> {
  if (!query.trim()) return [];
  try {
    const { data } = await api.get('/geocode', { params: { address: query.trim() } });
    return data?.success && Array.isArray(data.results) ? data.results.slice(0, 5) : [];
  } catch { return []; }
}
