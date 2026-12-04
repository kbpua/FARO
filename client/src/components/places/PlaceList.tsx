import React from 'react';
import { Place, SearchStatus } from '../../types/place';
import { PlaceCard } from './PlaceCard';
import { EmptyPlacesState } from './EmptyPlacesState';
import { useDateStore } from '../../store/useDateStore';
import {ActiveFilters} from './ActiveFilters';

export const PlaceList: React.FC<{ places: Place[]; total?: number; nextCursor?: string|null; paging?: boolean; pageError?: string; onLoadMore?: () => void; sort?: 'nearest'|'name'; onSort?: (sort:'nearest'|'name') => void; isLoading: boolean; searchStatus?: SearchStatus; cuisineDataLimited?: boolean; onSelectPlace: (place: Place) => void; onOpenDetails?: (place: Place) => void; onRefresh?: () => void }> = ({ places, total, nextCursor, paging, pageError, onLoadMore, sort='nearest', onSort, isLoading, searchStatus, cuisineDataLimited, onSelectPlace, onOpenDetails, onRefresh }) => {
  const location = useDateStore(s => s.selectedLocation);
  return <section aria-label="Venue results" aria-busy={isLoading}>
    <div className="results-heading"><div><h1>Places near {location.name.replace(/^Near /i, '').split(',')[0]}</h1><p>{isLoading ? 'Searching places…' : `${places.length.toLocaleString()} of ${(total ?? places.length).toLocaleString()} places`}</p></div><select aria-label="Sort places" value={sort} onChange={e => onSort?.(e.target.value as 'nearest'|'name')}><option value="nearest">Nearest</option><option value="name">Name</option></select></div>
    <ActiveFilters />
    {cuisineDataLimited && <p className="text-sm px-4 pb-3 text-stone-600">Only places with known matching cuisine are included.</p>}
    {isLoading ? <div role="status" className="p-5 space-y-8">{[1,2,3,4].map(i => <div key={i} className="animate-pulse border-b pb-7 space-y-3"><div className="h-4 w-2/3 bg-stone-200" /><div className="h-3 w-1/2 bg-stone-100" /></div>)}</div> : places.length ? places.map(place => <PlaceCard key={place.id} place={place} onSelect={onSelectPlace} onOpenDetails={onOpenDetails} />) : <EmptyPlacesState searchStatus={searchStatus} onReset={onRefresh || (() => {})} onRefresh={onRefresh} />}
    {!isLoading && nextCursor && <div className="p-5 text-center space-y-3">{pageError && <p role="alert" className="text-sm">{pageError}</p>}<button className="toolbar-button mx-auto" disabled={paging} onClick={onLoadMore}>{paging?'Loading more…':pageError?'Retry Load more':'Load more'}</button>{pageError?.includes('expired') && <button className="underline text-sm" onClick={onRefresh}>Refresh search</button>}</div>}
  </section>;
};
