import React, { useState } from 'react';
import { Place, SearchStatus } from '../../types/place';
import { PlaceCard } from './PlaceCard';
import { EmptyPlacesState } from './EmptyPlacesState';
import { useDateStore } from '../../store/useDateStore';

export const PlaceList: React.FC<{ places: Place[]; isLoading: boolean; searchStatus?: SearchStatus; cuisineDataLimited?: boolean; onSelectPlace: (place: Place) => void; onOpenDetails?: (place: Place) => void; onRefresh?: () => void }> = ({ places, isLoading, searchStatus, cuisineDataLimited, onSelectPlace, onOpenDetails, onRefresh }) => {
  const location = useDateStore(s => s.selectedLocation);
  const [sort, setSort] = useState('nearest');
  const sorted = [...places].sort((a,b) => sort === 'name' ? a.name.localeCompare(b.name) : (a.distance ?? Infinity) - (b.distance ?? Infinity));
  return <section aria-label="Venue results" aria-busy={isLoading}>
    <div className="results-heading"><div><h1>Places near {location.name.replace(/^Near /i, '').split(',')[0]}</h1><p>{isLoading ? 'Searching live venues…' : `${places.length} places found`}</p></div><select aria-label="Sort places" value={sort} onChange={e => setSort(e.target.value)}><option value="nearest">Nearest</option><option value="name">Name</option></select></div>
    {cuisineDataLimited && <p className="text-sm px-4 pb-3 text-stone-600">Only places with known matching cuisine are included.</p>}
    {isLoading ? <div role="status" className="p-5 space-y-8">{[1,2,3,4].map(i => <div key={i} className="animate-pulse border-b pb-7 space-y-3"><div className="h-4 w-2/3 bg-stone-200" /><div className="h-3 w-1/2 bg-stone-100" /></div>)}</div> : places.length ? sorted.map(place => <PlaceCard key={place.id} place={place} onSelect={onSelectPlace} onOpenDetails={onOpenDetails} />) : <EmptyPlacesState searchStatus={searchStatus} onReset={onRefresh || (() => {})} onRefresh={onRefresh} />}
  </section>;
};
