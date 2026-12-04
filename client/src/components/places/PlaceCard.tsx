import React, { useEffect, useRef } from 'react';
import { Bookmark, Plus, Check } from 'lucide-react';
import { Place } from '../../types/place';
import { useDateStore } from '../../store/useDateStore';
import { formatDistance } from '../../utils/distance';
import { VenueImage } from './VenueImage';

export const PlaceCard: React.FC<{ place: Place; onSelect: (place: Place) => void; onOpenDetails?: (place: Place) => void }> = ({ place, onSelect, onOpenDetails }) => {
  const { favorites, addFavorite, removeFavorite, itinerary, addToItinerary, selectedPlaceId } = useDateStore();
  const saved = favorites.some(p => p.id === place.id), planned = itinerary.some(s => s.place.id === place.id), selected = selectedPlaceId === place.id;
  const row = useRef<HTMLElement>(null);
  useEffect(() => { if (selected) row.current?.scrollIntoView({ block: 'nearest' }); }, [selected]);
  return <article ref={row} className={`venue-row ${selected ? 'selected' : ''}`} data-venue-id={place.id}>
    <VenueImage place={place} mode="thumbnail" />
    <div className="min-w-0 flex-1">
      <button className="venue-select" onClick={() => onSelect(place)} aria-pressed={selected}>
        <h3>{place.name}</h3>
        <p className="capitalize">{place.category || 'Place'}{place.distance != null && <> · {formatDistance(place.distance)}</>}</p>
        <p>{place.address || 'Address unavailable'}</p>
      </button>
      {selected && <div className="mt-3 flex flex-wrap gap-3 items-center"><button className="rust-button" onClick={() => addToItinerary(place)} disabled={planned}>{planned ? <Check size={15} /> : <Plus size={15} />}{planned ? 'Added to plan' : 'Add to plan'}</button><button className="text-sm underline" onClick={() => (onOpenDetails || onSelect)(place)}>View details</button></div>}
    </div>
    <button className="save-button" aria-label={`${saved ? 'Unsave' : 'Save'} ${place.name}`} aria-pressed={saved} onClick={() => saved ? removeFavorite(place.id) : addFavorite(place)}><Bookmark size={19} fill={saved ? 'currentColor' : 'none'} /></button>
  </article>;
};
