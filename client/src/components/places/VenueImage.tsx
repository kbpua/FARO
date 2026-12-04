import React, { useEffect, useRef, useState } from 'react';
import { Place, VenuePhoto } from '../../types/place';
import { fetchPlaceImage } from '../../services/api';

const cache = new Map<string, { at: number; value: Promise<VenuePhoto> }>();
function lookup(place: Place) {
  const key = `${place.provider}:${place.providerId}`;
  const hit = cache.get(key);
  if (hit && Date.now() - hit.at < 300000) return hit.value;
  const value = fetchPlaceImage(place).catch(() => ({ imageUrl: null, imageSource: null }));
  cache.set(key, { at: Date.now(), value });
  if (cache.size > 100) cache.delete(cache.keys().next().value!);
  return value;
}

export const VenueImage: React.FC<{ place: Place; className?: string; mode?: 'thumbnail' | 'detail' }> = ({ place, className = '', mode = 'detail' }) => {
  const ref = useRef<HTMLDivElement>(null);
  const [photo, setPhoto] = useState<VenuePhoto | null>(null);
  const [loaded, setLoaded] = useState(false);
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
  }, [place.provider, place.providerId, place.verification]);
  const credit = photo?.photoCredit;
  return <div ref={ref} className={`venue-photo ${mode} ${loaded ? 'has-photo' : 'no-photo'}`}>
    {photo?.imageUrl && <img src={photo.imageUrl} alt={`Venue-linked photo of ${place.name}`} className={loaded ? className : 'photo-probe'} onLoad={() => setLoaded(true)} onError={() => { setLoaded(false); setPhoto({ imageUrl: null, imageSource: null }); }} />}
    {loaded && credit && <details className="photo-credit"><summary>Photo: {credit.author} · {credit.license}</summary><p>{credit.title}. {credit.credit} {credit.attribution}</p><a href={credit.sourceUrl} target="_blank" rel="noreferrer">Source on Commons</a> · <a href={credit.licenseUrl} target="_blank" rel="noreferrer">{credit.license}</a><p>{credit.changes}</p></details>}
    {loaded && !credit && <p className="photo-credit">{photo?.imageSource} · {photo?.photoAttributions?.join(', ')}</p>}
    {!loaded && mode === 'detail' && <p className="p-5 text-sm text-stone-500">{photo === null ? 'Loading photo…' : 'Photo unavailable'}</p>}
  </div>;
};
