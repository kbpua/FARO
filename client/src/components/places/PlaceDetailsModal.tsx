import { useDialogFocus } from '../../hooks/useDialogFocus';
import React, { useEffect, useState } from 'react';
import { X, Heart, Plus, Check, ExternalLink, BookHeart } from 'lucide-react';
import { Place, PlaceDetails } from '../../types/place';
import { fetchPlaceDetails } from '../../services/api';
import { useDateStore } from '../../store/useDateStore';
import { formatPrice } from '../../utils/distance';
import { VenueImage } from './VenueImage';

export const PlaceDetailsModal: React.FC<{ place: Place; onClose: () => void }> = ({ place, onClose }) => {
  const { favorites, addFavorite, removeFavorite, itinerary, addToItinerary, removeFromItinerary,
    getVisitedRecord, addVisitedRecord, removeVisitedRecord } = useDateStore();
  const dialogRef = useDialogFocus(true, onClose);
  const existing = getVisitedRecord(place.id);
  const [loaded, setLoaded] = useState<{ id: string; value: PlaceDetails | null } | null>(null);
  const [editing, setEditing] = useState(false);
  const [personalRating, setPersonalRating] = useState(existing?.personalRating ?? 5);
  const [dateVisited, setDateVisited] = useState(existing?.dateVisited || new Date().toLocaleDateString('en-CA'));
  const [notes, setNotes] = useState(existing?.notes || '');
  const [photoIndex, setPhotoIndex] = useState(0);
  const [lightboxPhoto, setLightboxPhoto] = useState<string | null>(null);
  useEffect(() => {
    const controller = new AbortController();
    setLoaded(null);
    fetchPlaceDetails(place, controller.signal).then(value => {
      if (!controller.signal.aborted) setLoaded({ id: place.id, value });
    }).catch(() => {
      if (!controller.signal.aborted) setLoaded({ id: place.id, value: null });
    });
    return () => controller.abort();
  }, [place.id, place.provider, place.providerId, place.verification]);
  // Never use a response for a different venue, even before effect cleanup runs.
  const details = loaded?.id === place.id ? loaded.value : null;
  const unavailable = loaded?.id === place.id && !details;
  const info = details ? { ...place, ...details, name: details.name || place.name, address: details.address || place.address,
    lat: details.lat ?? place.lat, lng: details.lng ?? place.lng,
    rating: details.rating ?? place.rating, totalRatings: details.totalRatings ?? place.totalRatings,
    priceLevel: details.priceLevel ?? place.priceLevel, openNow: details.openNow ?? place.openNow } : place;
  const saved = favorites.some(f => f.id === place.id);
  const stop = itinerary.find(s => s.place.id === place.id);
  const destination = info.lat != null && info.lng != null ? `${info.lat},${info.lng}` : `${info.name}, ${info.address}`;
  const directions = `https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(destination)}`;
  const saveJournal = (event: React.FormEvent) => {
    event.preventDefault();
    addVisitedRecord({ placeId: place.id, placeName: place.name, place, verification: place.verification,
      dateVisited, personalRating, notes, photoUrl: place.photoUrl || undefined });
    setEditing(false);
  };
  const button = 'px-3 py-2 rounded-xl border border-cream-200 text-xs hover:bg-cream-100';
  return <div ref={dialogRef} className="fixed inset-0 z-50 overflow-y-auto bg-charcoal-900/40 backdrop-blur-xs flex items-center justify-center p-3 sm:p-6">
    <div role="dialog" aria-modal="true" aria-labelledby="venue-title" className="relative w-full max-w-3xl bg-white rounded-3xl shadow-ambient-modal border border-cream-200 max-h-[92vh] overflow-y-auto">
      <button aria-label="Close venue details" onClick={onClose} className="absolute top-4 right-4 z-30 p-2 rounded-full bg-white border border-cream-200"><X className="w-4 h-4" /></button>
      <VenueImage key={place.id} place={place} />
      <div className="p-6 space-y-5 text-charcoal-700">
        <div>
          {info.snapshotDataDate && <p className="text-xs text-stone-500">Venue data updated {new Date(info.snapshotDataDate).toLocaleDateString()}. Live details unavailable. <a href="https://www.openstreetmap.org/copyright" className="underline" target="_blank" rel="noreferrer">© OpenStreetMap contributors</a></p>}
          <h2 id="venue-title" className="text-2xl font-medium text-charcoal-900">{info.name}</h2>
          <p className="text-sm mt-1">{info.address || 'Address unavailable'}</p>
          <p className="text-xs mt-1">{place.verification === 'unverified' ? 'Unverified saved venue — retained with your notes; not a live search result.' : `Source: ${place.source || place.provider}`}</p>
        </div>
        <p role="status" className="text-sm">{unavailable ? 'Additional details unavailable' : !loaded ? 'Loading additional details…' : ''}</p>
        <div className="flex flex-wrap gap-2">
          <button className={button} onClick={() => saved ? removeFavorite(place.id) : addFavorite(place)}><Heart className="inline w-4 h-4 mr-1" />{saved ? 'Saved' : 'Save'}</button>
          <button className={button} onClick={() => stop ? removeFromItinerary(stop.id) : addToItinerary(place)}>{stop ? <Check className="inline w-4 h-4 mr-1" /> : <Plus className="inline w-4 h-4 mr-1" />}{stop ? 'In Visit Plan' : 'Add to Visit Plan'}</button>
          <a className={button} href={directions} target="_blank" rel="noopener noreferrer"><ExternalLink className="inline w-4 h-4 mr-1" />Directions</a>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs bg-cream-50 rounded-2xl p-4">
          <p>{info.rating == null ? 'Rating unavailable' : `${info.rating.toFixed(1)} stars`}{info.totalRatings != null ? ` (${info.totalRatings} ratings)` : ''}</p>
          <p>{formatPrice(info.priceLevel)}</p>
          <p>{info.openNow === true ? 'Open now' : info.openNow === false ? 'Currently closed' : 'Opening status unknown'}</p>
        </div>
        {(details?.phone || details?.website) && <div className="flex flex-wrap gap-4 text-sm">
          {details.phone && <a href={`tel:${details.phone}`} className="underline">{details.phone}</a>}
          {details.website && /^https?:\/\//i.test(details.website) && <a href={details.website} target="_blank" rel="noopener noreferrer" className="underline">Venue website</a>}
        </div>}
        <div className="text-sm">
          <h3 className="font-medium mb-2">Opening hours</h3>
          {details?.openingHours?.length ? details.openingHours.map((line, i) => <p key={i}>{line}</p>) : <p>Opening hours unavailable</p>}
        </div>
        {details?.photos.length ? <div className="space-y-2">
          <h3 className="text-sm font-medium">Provider photos</h3>
          <button className={button} onClick={() => setLightboxPhoto(details.photos[photoIndex] || details.photos[0])}>View full-size photo</button>
          <div className="flex gap-2 overflow-x-auto">{details.photos.map((url, i) => <button key={url} className="shrink-0 w-24 h-16" onClick={() => setPhotoIndex(i)}><img className="w-full h-full object-cover rounded-xl" loading="lazy" src={url} alt={`Provider photo ${i + 1}`} /></button>)}</div>
          <p className="text-xs">{details.photoAttributions?.join(', ') || `Photos supplied by ${place.source || 'venue provider'}`}</p>
        </div> : null}
        <section className="border border-cream-200 p-4 rounded-2xl space-y-3">
          <h3 className="text-sm font-medium"><BookHeart className="inline w-4 h-4 mr-1" />Your private date journal</h3>
          {existing && !editing && <><p className="text-xs">{existing.dateVisited} · Your rating: {existing.personalRating}/5</p><p className="text-sm whitespace-pre-wrap">{existing.notes || 'No notes added.'}</p></>}
          {!editing ? <button className={button} onClick={() => {
            setPersonalRating(existing?.personalRating ?? 5); setDateVisited(existing?.dateVisited || new Date().toLocaleDateString('en-CA')); setNotes(existing?.notes || ''); setEditing(true);
          }}>{existing ? 'Edit date note' : 'Add date note'}</button> : <form onSubmit={saveJournal} className="space-y-3">
            <label className="block text-xs">Date visited<input required type="date" value={dateVisited} onChange={e => setDateVisited(e.target.value)} className="block border rounded p-2 mt-1" /></label>
            <label className="block text-xs">Your rating<select value={personalRating} onChange={e => setPersonalRating(Number(e.target.value))} className="block border rounded p-2 mt-1">{[1, 2, 3, 4, 5].map(n => <option key={n} value={n}>{n}/5</option>)}</select></label>
            <label className="block text-xs">Your notes<textarea value={notes} onChange={e => setNotes(e.target.value)} className="block border rounded p-2 mt-1 w-full" rows={4} /></label>
            <button className={button} type="submit">Save date note</button> <button type="button" className={button} onClick={() => setEditing(false)}>Cancel</button>
          </form>}
          {existing && <button className={`${button} ml-2`} onClick={() => { removeVisitedRecord(place.id); setEditing(false); }}>Delete date note</button>}
        </section>
        <section className="text-sm space-y-2">
          <h3 className="font-medium">Provider reviews</h3>
          {details?.reviews.length ? details.reviews.map((review, i) => <div key={i} className="border border-cream-200 rounded-xl p-3">
            <p className="text-xs font-medium">{review.author}{review.rating != null ? ` · ${review.rating}/5` : ''}</p><p className="mt-1 whitespace-pre-wrap">{review.text}</p>
          </div>) : <p>Reviews unavailable</p>}
        </section>
      </div>
    </div>
    {lightboxPhoto && <div className="fixed inset-0 z-[60] bg-charcoal-900/95 flex items-center justify-center p-4" onClick={() => setLightboxPhoto(null)}>
      <button aria-label="Close full-size photo" onClick={() => setLightboxPhoto(null)} className="absolute top-5 right-5 p-3 bg-white rounded-full"><X className="w-5 h-5" /></button>
      <p className="absolute bottom-4 text-white text-sm">{details?.photoAttributions?.join(', ') || place.source}</p>
      <img src={lightboxPhoto} alt={`Photo supplied by ${place.source || 'venue provider'}`} className="max-w-full max-h-[88vh] object-contain" onClick={event => event.stopPropagation()} />
    </div>}
  </div>;
};
