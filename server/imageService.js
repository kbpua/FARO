const { BoundedCache } = require('./cache');
const { safeUrl } = require('./providers');
const { createWikimediaClient } = require('./wikimedia-client');
const { describeFailure, logDiagnostic } = require('./diagnostics');
const plain = value => String(value || '').replace(/<[^>]*>/g, '').replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/&#39;/g, "'").trim();
const getPlaceholder = (photoReason='no_link') => ({ imageUrl: null, imageSource: null, imageCaption: 'Photo unavailable', photoStatus:'no_eligible_photo', photoReason });

function createImageService({ get = createWikimediaClient() } = {}) {
  const cache = new BoundedCache(500, 3600000);
  const pending = new Map();
  async function resolve(place) {
    const photoProvider=place.imageSource === 'Google' ? 'google' : place.imageSource === 'Foursquare' ? 'foursquare' : place.provider;
    if (['google', 'foursquare'].includes(photoProvider) && (place.provider === photoProvider || place.providerRefs?.some(ref=>ref.provider===photoProvider)) && place.photoUrl && (safeUrl(place.photoUrl) || place.photoUrl.startsWith('/api/places/photo?'))) {
      return { imageUrl: place.photoUrl, imageSource: photoProvider === 'google' ? 'Google' : 'Foursquare', photoAttributions: place.photoAttributions || [] };
    }
    if (place.provider !== 'osm') return getPlaceholder();
    let file = place.tags?.wikimedia_commons;
    if (!file && /^Q[1-9]\d*$/.test(place.tags?.wikidata || '')) {
      const id = place.tags.wikidata;
      const data = await get('https://www.wikidata.org/w/api.php', { action: 'wbgetentities', ids: id, props: 'claims|labels|aliases', languages: 'en', format: 'json' });
      if(!data.entities) throw Object.assign(Error('Invalid Wikidata response'),{code:'INVALID_RESPONSE'});
      const item = data.entities?.[id];
      const claims = item?.claims || {};
      const values = key => (claims[key] || []).filter(c => c.rank !== 'deprecated').map(c => c.mainsnak?.datavalue?.value).filter(Boolean);
      const coords = values('P625'), photos = values('P18');
      const names = [item?.labels?.en?.value, ...(item?.aliases?.en || []).map(a => a.value)].filter(Boolean);
      // A name alone is never sufficient: require one precise location at this branch.
      const exact = names.some(n => n.toLowerCase().trim() === place.name.toLowerCase().trim());
      const c = coords[0];
      if (!exact || claims.P159?.length || place.tags['brand:wikidata'] === id || coords.length !== 1 || photos.length !== 1 || !c || c.globe !== 'http://www.wikidata.org/entity/Q2' || !Number.isFinite(c.precision) || c.precision > 0.001 || !Number.isFinite(c.latitude) || !Number.isFinite(c.longitude) || !Number.isFinite(place.lat) || !Number.isFinite(place.lng) || Math.hypot(c.latitude - place.lat, (c.longitude - place.lng) * Math.cos(place.lat * Math.PI / 180)) * 111320 > 150) return getPlaceholder();
      file = `File:${photos[0]}`;
    }
    if (typeof file !== 'string' || !/^File:[^\n\r|#]+$/i.test(file)) return getPlaceholder();
    const data = await get('https://commons.wikimedia.org/w/api.php', { action: 'query', titles: file, prop: 'imageinfo', iiprop: 'url|extmetadata', iiurlwidth: 480, redirects: 1, format: 'json' });
    const page = Object.values(data.query?.pages || {})[0];
    const info = page?.imageinfo?.[0], meta = info?.extmetadata;
    if (!data.query?.pages) throw Object.assign(Error('Invalid Commons response'),{code:'INVALID_RESPONSE'});
    if (!info || !meta) return getPlaceholder(page?.missing !== undefined ? 'missing_file' : 'missing_image_metadata');
    const license = plain(meta.LicenseShortName?.value), licenseUrl = safeUrl(meta.LicenseUrl?.value);
    // Deliberately narrow license support: unknown, custom and restricted terms are withheld.
    const reusable = /^(CC BY(?:-SA)? [1-4]\.0|CC0(?: 1\.0)?|Public domain)$/i.test(license);
    const author = plain(meta.Artist?.value);
    const imageUrl = safeUrl(info.thumburl), sourceUrl = safeUrl(info.descriptionurl);
    if (!reusable || !author || !imageUrl || !sourceUrl || (!licenseUrl && !/Public domain/i.test(license)) || plain(meta.Restrictions?.value)) return getPlaceholder('reuse_terms_unavailable_or_unsupported');
    return { imageUrl, imageSource: 'Wikimedia', imageCaption: 'Venue-linked Wikimedia Commons photo', photoCredit: { title: plain(page.title), author, credit: plain(meta.Credit?.value), attribution: plain(meta.Attribution?.value), license, licenseUrl: licenseUrl || 'https://commons.wikimedia.org/wiki/Commons:Public_domain', sourceUrl, changes: 'Resized; not cropped' } };
  }
  return async function getPlaceImage(place) {
    const key = `${place.provider}:${place.providerId}`;
    const hit = cache.get(key);
    if (hit) return hit.value;
    if (pending.has(key)) return pending.get(key);
    const request = resolve(place).then(result => {const photo={...result,photoStatus:result.imageUrl?'available':result.photoStatus};cache.set(key,photo);return photo;}).catch(error => {
      const diagnostic=error.diagnostic || describeFailure(error);
      if(!error.diagnostic) logDiagnostic('venue_photo',diagnostic);
      return {...getPlaceholder('lookup_failed'),photoStatus:'transient_failure',retryAfterMs:30000,diagnostic};
    }).finally(() => pending.delete(key));
    pending.set(key, request);
    return request;
  };
}
module.exports = { createImageService, getPlaceImage: createImageService(), getPlaceholder };
