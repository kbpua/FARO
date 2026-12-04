import { Place, Provider, VisitedRecord, ItineraryStop } from '../types/place';

export function normalizeStoredPlace(place: Place): Place {
  const mock = place.id.startsWith('mock_place_');
  const provider: Provider | undefined = mock ? undefined : place.provider ||
    (/^(node|way|relation)\/\d+$/.test(place.id) ? 'osm' :
      place.source === 'Foursquare' ? 'foursquare' : place.source === 'Google' ? 'google' : undefined);
  const providerId = mock ? undefined : place.providerId || (provider ? place.id.replace(/^(foursquare|google):/, '') : undefined);
  const trusted = place.verification === 'live' && Boolean(provider && providerId) && !mock;
  return {
    ...place, id: provider && providerId && provider !== 'osm' ? `${provider}:${providerId}` : place.id,
    provider, providerId, verification: provider && providerId ? 'live' : 'unverified',
    rating: trusted ? place.rating ?? null : null, totalRatings: trusted ? place.totalRatings ?? null : null,
    priceLevel: trusted ? place.priceLevel ?? null : null, openNow: trusted ? place.openNow ?? null : null,
    vibe: trusted ? place.vibe : null, occasion: trusted ? place.occasion : null,
    ambiancePhotos: undefined, ambianceOverview: undefined,
    photoUrl: trusted ? place.photoUrl : null, imageUrl: trusted ? place.imageUrl : null,
    imageSource: trusted ? place.imageSource : null,
  };
}
export function normalizeStoredVenues(state: { favorites?: Place[]; itinerary?: ItineraryStop[]; visitedRecords?: VisitedRecord[] }) {
  const identities = new Map<string, string>();
  const normalize = (place: Place) => {
    const normalized = normalizeStoredPlace(place);
    identities.set(place.id, normalized.id);
    return normalized;
  };
  const favorites = (state.favorites || []).map(normalize);
  const itinerary = (state.itinerary || []).map(stop => ({ ...stop, place: normalize(stop.place) }));
  return {
    ...state,
    favorites,
    itinerary,
    visitedRecords: (state.visitedRecords || []).map(record => {
      const place = record.place ? normalize(record.place) : undefined;
      return {
        ...record, // Notes, visit dates and personal ratings are user data: never reset them.
        placeId: place?.id || identities.get(record.placeId) || record.placeId,
        verification: record.placeId.startsWith('mock_place_') ? 'unverified' as const : record.verification,
        ...(place ? { place } : {}),
      };
    }),
  };
}
