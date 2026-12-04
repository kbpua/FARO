import { ActiveFilters } from './components/places/ActiveFilters';
import { useListScroll } from './hooks/useListScroll';
import { formatDistance } from './utils/distance';
import { useMapVenues } from './hooks/useMapVenues';
import React, { useEffect, useMemo, useState, useCallback } from 'react';
import { Place } from './types/place';
import { useVenueSearch } from './hooks/useVenueSearch';
import { useDateStore } from './store/useDateStore';
import { Navbar } from './components/layout/Navbar';
import { SearchAndFilterBar } from './components/search/SearchAndFilterBar';
import { DateMap } from './components/map/DateMap';
import { PlaceList } from './components/places/PlaceList';
import { PlaceDetailsModal } from './components/places/PlaceDetailsModal';
import { ItineraryModal } from './components/planner/ItineraryModal';
import { SurpriseDateModal } from './components/planner/SurpriseDateModal';
import { FavoritesDrawer } from './components/favorites/FavoritesDrawer';
import { VisitedJournalModal } from './components/journal/VisitedJournalModal';


export const App: React.FC = () => {
  const {
    selectedLocation,
    selectedCategory,
    selectedCuisine,
    selectedOccasion,
    selectedVibe,
    searchRadiusKm,
    minRating,
    selectedPriceLevels,
    onlyOpenNow,
    searchKeyword,
    selectedPlaceId,
    setSelectedPlaceId,
    activeViewMode,
    setActiveViewMode,
  } = useDateStore();

  const [activeModalPlace, setActiveModalPlace] = useState<Place | null>(null);
  const [immediateFetchNonce, setImmediateFetchNonce] = useState(0);
  const [detailsOpen, setDetailsOpen] = useState(false);
  const [sort, setSort] = useState<'nearest'|'name'>('nearest');

  const searchParams = useMemo(
    () => ({
      lat: selectedLocation.lat,
      lng: selectedLocation.lng,
      radius: searchRadiusKm * 1000,
      category: selectedCategory,
      cuisine: selectedCuisine,
      occasion: selectedOccasion,
      vibe: selectedVibe,
      minRating,
      priceLevels: selectedPriceLevels,
      onlyOpenNow,
      keyword: searchKeyword, sort,
    }),
    [
      selectedLocation.lat,
      selectedLocation.lng,
      searchRadiusKm,
      selectedCategory,
      selectedCuisine,
      selectedOccasion,
      selectedVibe,
      minRating,
      selectedPriceLevels,
      onlyOpenNow,
      searchKeyword, sort,
    ]
  );

  const { response, loading, loadMore } = useVenueSearch(searchParams, immediateFetchNonce);
  const places = response.results;
  const [viewport,setViewport] = useState<{bounds:string;zoom:number}|null>(null);
  const updateViewport=useCallback((next:{bounds:string;zoom:number})=>setViewport(previous=>previous?.bounds===next.bounds&&previous.zoom===next.zoom?previous:next),[]);
  const listScroll=useListScroll(activeViewMode!=='map',JSON.stringify(searchParams));
  const selectionKey=JSON.stringify({...searchParams,sort:undefined});
  useEffect(()=>{setSelectedPlaceId(null);setDetailsOpen(false);},[selectionKey,setSelectedPlaceId]);
  const mapState=useMapVenues(searchParams,viewport,activeViewMode !== 'list');
  const filteredPlaces = loading ? [] : places;
  const cuisineDataLimited = Boolean(response.cuisineDataLimited);
  const searchStatus = loading ? 'loading' : response.status === 'failed' ? 'failed' : places.length ? 'success' : 'no_data';

  const loadPlaces = useCallback(() => {
    setImmediateFetchNonce(n => n + 1);
  }, []);

  const { favorites, itinerary, visitedRecords } = useDateStore();
  useEffect(() => {
    if (!selectedPlaceId) { setActiveModalPlace(null); return; }
    const journal = visitedRecords.find(r => r.placeId === selectedPlaceId);
    const found = places.find(p => p.id === selectedPlaceId) || favorites.find(p => p.id === selectedPlaceId) ||
      itinerary.find(stop => stop.place.id === selectedPlaceId)?.place || journal?.place;
    setActiveModalPlace(current => found || (current?.id === selectedPlaceId ? current : {
      id: selectedPlaceId, name: journal?.placeName || 'Saved venue', address: '',
      lat: null, lng: null, rating: null, totalRatings: null, priceLevel: null,
      openNow: null, types: [], verification: 'unverified',
    }));
  }, [selectedPlaceId, places, favorites, itinerary, visitedRecords]);

  const handleSelectPlace = useCallback((place: Place) => {
    setActiveModalPlace(place);
    setSelectedPlaceId(place.id);
    setDetailsOpen(true);
  }, [setSelectedPlaceId]);

  const handlePreviewPlace = useCallback((place: Place) => {
    setActiveModalPlace(place);
    setSelectedPlaceId(place.id);
  }, [setSelectedPlaceId]);

  const handleCloseModal = () => {
    setDetailsOpen(false);
  };

  useEffect(() => {
    const media = window.matchMedia('(max-width: 1023px)');
    const update = () => { if (media.matches && useDateStore.getState().activeViewMode === 'split') setActiveViewMode('list'); };
    update(); media.addEventListener('change', update);
    return () => media.removeEventListener('change', update);
  }, [setActiveViewMode]);

  return (
    <div className="discovery-app min-h-screen flex flex-col bg-[#FAF7F2] text-[#2B2825] selection:bg-[#E7C8BB] selection:text-[#2B2825]">
      <Navbar />

      <SearchAndFilterBar onSearchSubmit={loadPlaces} />

      <div className="discovery-status" role="status" aria-live="polite">
        {response.snapshotDataDate && <p className="text-xs">Venue data updated {new Date(response.snapshotDataDate).toLocaleDateString()} · <a className="underline" href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer">© OpenStreetMap contributors</a></p>}
        {!loading && response.partialCoverage && <p>Part of this search is outside indexed coverage. Live providers are temporarily unavailable; showing available indexed venues. <button className="underline" onClick={loadPlaces}>Retry</button></p>}
        {!loading && response.stale && <p>Temporary provider failure. Showing recent results, last updated {response.updatedAt ? new Date(response.updatedAt).toLocaleString() : 'at an unknown time'}. <button className="underline" onClick={loadPlaces}>Retry</button></p>}
        {!loading && response.degraded && !response.stale && !response.partialCoverage && <p>Some providers are temporarily unavailable; results may be incomplete. <button className="underline" onClick={loadPlaces}>Retry</button></p>}
        {loading && activeViewMode === 'map' && <p>Searching venues near {selectedLocation.name}...</p>}
        {(minRating > 0 || onlyOpenNow || selectedPriceLevels.length > 0) && <p>Unknown ratings, prices and opening status do not match active filters.</p>}
        {!loading && activeViewMode === 'map' && places.length === 0 && <p>{response.status === 'failed' ? 'Venue providers are temporarily unavailable.' : 'No matches for this radius and these filters.'} <button className="underline" onClick={loadPlaces}>Retry search</button></p>}
      </div>
      <main className={`discovery-main mode-${activeViewMode}`}>
        {<div ref={listScroll.ref} onScroll={listScroll.onScroll} className={`results-pane ${activeViewMode === 'map' ? 'pane-hidden' : ''}`}><PlaceList total={response.total} nextCursor={response.nextCursor} paging={response.paging} pageError={response.pageError} onLoadMore={loadMore} sort={sort} onSort={setSort} places={filteredPlaces} isLoading={loading} searchStatus={searchStatus} cuisineDataLimited={cuisineDataLimited} onSelectPlace={handlePreviewPlace} onOpenDetails={handleSelectPlace} onRefresh={loadPlaces} /></div>}
        {<div className={`map-pane ${activeViewMode === 'list' ? 'pane-hidden' : ''}`}><DateMap places={mapState.data.places} clusters={mapState.data.clusters} selectedPlace={activeModalPlace} onViewport={updateViewport} onSelectPlace={handlePreviewPlace} /><div className="map-status" role="status">{mapState.loading ? 'Updating map?' : mapState.error ? <><span>Map update unavailable. </span><button className="underline" onClick={mapState.retry}>Retry map</button></> : `${mapState.data.total.toLocaleString()} places in view`}</div><div className="map-filter-summary"><ActiveFilters /></div>{activeModalPlace && <div className="map-selection"><span>{activeModalPlace.name}{activeModalPlace.distance!=null && <small className="block text-stone-500">{formatDistance(activeModalPlace.distance)}</small>}</span><button className="rust-button" disabled={itinerary.some(s => s.place.id === activeModalPlace.id)} onClick={() => useDateStore.getState().addToItinerary(activeModalPlace)}>{itinerary.some(s => s.place.id === activeModalPlace.id) ? 'Added to plan' : 'Add to plan'}</button><button className="underline" onClick={() => handleSelectPlace(activeModalPlace)}>View details</button></div>}</div>}
      </main>
      <div className="mobile-view-toggle" aria-label="View mode">{(['list','map'] as const).map(mode => <button key={mode} aria-pressed={activeViewMode === mode || mode === 'list' && activeViewMode === 'split'} onClick={() => setActiveViewMode(mode)}>{mode === 'list' ? 'List' : 'Map'}</button>)}</div>
      {detailsOpen && activeModalPlace && activeModalPlace.id === selectedPlaceId && <PlaceDetailsModal
        key={activeModalPlace.id}
        place={activeModalPlace}
        onClose={handleCloseModal}
      />}

      <ItineraryModal />

      <SurpriseDateModal
        searchParams={searchParams}
        onSelectPlace={handleSelectPlace}
      />

      <FavoritesDrawer onSelectPlace={handleSelectPlace} />

      <VisitedJournalModal onOpenVenue={() => setDetailsOpen(true)} />
    </div>
  );
};
