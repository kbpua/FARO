export type DateCategory = 'cafe' | 'restaurant' | 'rooftop' | 'dessert' | 'mall' | 'scenic';

export type CuisineCategory =
  | 'all'
  | 'filipino'
  | 'italian'
  | 'japanese'
  | 'korean'
  | 'american'
  | 'chinese'
  | 'mediterranean'
  | 'mexican'
  | 'cafe_bakery';

export type OccasionCategory =
  | 'all'
  | 'date_night'
  | 'family_friendly'
  | 'group_hangout'
  | 'business_meeting'
  | 'casual'
  | 'special_occasion';

export type DateVibe = 
  | 'All Vibes'
  | 'First Date Friendly'
  | 'Cozy & Quiet'
  | 'Romantic & Dimly Lit'
  | 'Lively & Fun'
  | 'Scenic View'
  | 'Budget-Friendly ($)'
  | 'Special Occasion ($$$)';

export interface AmbiancePhoto {
  url: string;
  caption?: string;
  category?: 'interior' | 'outdoor' | 'night' | 'food' | 'seating';
}

export interface AmbianceOverview {
  lighting: string;
  noiseLevel: string;
  seatingStyle: string;
  bestFor: string;
  music: string;
  dressCode: string;
}

export type ImageSource = 'OSM' | 'Wikimedia' | 'Google' | 'Foursquare' | 'placeholder';
export type PlaceSource = 'OpenStreetMap' | 'Foursquare' | 'Google' | 'Mock';
export type Provider = 'osm' | 'foursquare' | 'google';
export type SearchStatus = 'idle' | 'loading' | 'success' | 'failed' | 'no_data';

export interface Place {
  id: string;
  snapshotDataDate?: string;
  provider?: Provider;
  providerId?: string;
  providerRefs?: { provider: Provider; providerId: string }[];
  verification?: 'live' | 'unverified';
  name: string;
  address: string;
  lat: number | null;
  lng: number | null;
  rating: number | null;
  totalRatings: number | null;
  priceLevel: number | null;
  photoRef?: string | null;
  photoUrl?: string | null;
  imageUrl?: string | null;
  imageSource?: ImageSource | null;
  imageCaption?: string;
  photoAttributions?: string[];
  source?: PlaceSource;
  types: string[];
  openNow: boolean | null;
  distance?: number | null;
  vibe?: string | null;
  category?: string | null;
  categories?: string[];
  cuisine?: string | null;
  occasion?: string | null;
  ambiancePhotos?: AmbiancePhoto[];
  ambianceOverview?: AmbianceOverview;
}

export interface Review {
  author: string;
  rating: number | null;
  text: string;
  time?: number;
  profilePhoto?: string;
  relativeTime?: string;
}

export interface PlaceDetails extends Place {
  phone?: string | null;
  website?: string | null;
  openingHours: string[] | null;
  photos: string[];
  ambiancePhotos?: AmbiancePhoto[];
  ambianceOverview?: AmbianceOverview;
  reviews: Review[];
  types: string[];
  googleMapsUrl?: string;
  pros: string[];
  cons: string[];
  dateHighlights?: string[];
}

export interface ItineraryStop {
  id: string;
  place: Place;
  time: string;
  note: string;
  order: number;
}

export interface VisitedRecord {
  placeId: string;
  placeName: string;
  dateVisited: string;
  personalRating: number;
  notes: string;
  photoUrl?: string;
  verification?: 'live' | 'unverified';
  place?: Place;
}

export interface GeocodeResult {
  lat: number;
  lng: number;
  displayName: string;
  city?: string;
}

export interface FilterState {
  category: DateCategory | 'all';
  cuisine: CuisineCategory;
  occasion: OccasionCategory;
  vibe: DateVibe;
  radiusKm: number;
  minRating: number;
  priceLevels: number[];
  openOnly: boolean;
  searchKeyword: string;
}

export interface PhotoCredit { title: string; author: string; credit: string; attribution: string; license: string; licenseUrl: string; sourceUrl: string; changes: string }
export interface VenuePhoto { photoStatus?: 'available' | 'no_eligible_photo' | 'transient_failure'; retryAfterMs?: number; imageUrl: string | null; imageSource: ImageSource | null; imageCaption?: string; photoAttributions?: string[]; photoCredit?: PhotoCredit }
