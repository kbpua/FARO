import React, { useEffect, useRef, useState } from 'react';
import { Place, VenuePhoto } from '../../types/place';
import { fetchPlaceImage } from '../../services/api';

const cache = new Map<string, { at: number; value: Promise<VenuePhoto> }>();
export const VenuePhotoCredit: React.FC<{photo: VenuePhoto}> = ({photo}) => {
  const credit=photo.photoCredit;
  return credit ? <details className="photo-credit"><summary>Photo: {credit.author} · {credit.license}</summary><p>{credit.title}. {credit.credit} {credit.attribution}</p><a href={credit.sourceUrl} target="_blank" rel="noreferrer">Source on Commons</a> · <a href={credit.licenseUrl} target="_blank" rel="noreferrer">{credit.license}</a><p>{credit.changes}</p></details> : <p className="photo-credit">{photo.imageSource} · {photo.photoAttributions?.join(', ')}</p>;
};
function lookup(place: Place) {
  const key = `${place.provider}:${place.providerId}`;
  const hit = cache.get(key);
  if (hit && Date.now() - hit.at < 300000) return hit.value;
  const value: Promise<VenuePhoto> = fetchPlaceImage(place).catch(() => ({ imageUrl: null, imageSource: null, photoStatus: 'transient_failure' as const })).then(photo => { if (photo.photoStatus === 'transient_failure' && cache.get(key)?.value === value) cache.delete(key); return photo; });
  cache.set(key, { at: Date.now(), value });
  if (cache.size > 100) cache.delete(cache.keys().next().value!);
  return value;
}

export const VenueImage: React.FC<{ place: Place; className?: string; mode?: 'thumbnail' | 'detail' }> = ({ place, className = '', mode = 'detail' }) => {
  const ref = useRef<HTMLDivElement>(null);
  const [photo, setPhoto] = useState<VenuePhoto | null>(null);
  const [loaded, setLoaded] = useState(false);
  const [retry, setRetry] = useState(0);
  useEffect(() => {
    let cancelled = false;
    setPhoto(null); setLoaded(false);
    const load = () => {
      observer?.disconnect();
      if (!place.providerId || place.verification === 'unverified') { setPhoto({ imageUrl: null, imageSource: null }); return; }
      lookup(place).then(p => { if (!cancelled) setPhoto(p.imageSource === 'Wikimedia' && !p.photoCredit ? { imageUrl: null, imageSource: null } : p); });
    };
    const observer = typeof IntersectionObserver !== 'undefined' ? new IntersectionObserver(entries => { if (entries.some(e => e.isIntersecting)) load(); }, { rootMargin: '80px' }) : null;
    if (observer && ref.current) observer.observe(ref.current); else load();
    return () => { cancelled = true; observer?.disconnect(); };
  }, [place.provider, place.providerId, place.verification, retry]);
  return <div ref={ref} className={`venue-photo ${mode} ${loaded ? 'has-photo' : 'no-photo'}`}>
    {photo?.imageUrl && <img src={photo.imageUrl} alt={`Venue-linked photo of ${place.name}`} className={loaded ? className : 'photo-probe'} onLoad={() => setLoaded(true)} onError={() => { setLoaded(false); cache.delete(`${place.provider}:${place.providerId}`); setPhoto({ imageUrl: null, imageSource: null, photoStatus:'transient_failure' }); }} />}
    {loaded && photo && <VenuePhotoCredit photo={photo} />}
    {!loaded && mode === 'detail' && <p className="p-5 text-sm text-stone-500">{photo === null ? 'Loading photo…' : photo.photoStatus === 'transient_failure' ? 'Photo temporarily unavailable' : 'Photo unavailable'}{photo?.photoStatus === 'transient_failure' && <button className="underline ml-2" onClick={() => setRetry(n => n+1)}>Retry photo</button>}</p>}
  </div>;
};
