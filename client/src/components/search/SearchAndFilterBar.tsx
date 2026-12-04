import React, { useState, useRef, useEffect } from 'react';
import { Search, MapPin, SlidersHorizontal, Navigation, Sparkles, Coffee, UtensilsCrossed, Wine, Cake, Building2, Trees } from 'lucide-react';
import { useDateStore } from '../../store/useDateStore';
import { useGeolocation } from '../../hooks/useGeolocation';
import { useDebounce } from '../../hooks/useDebounce';
import { geocodeAddress, fetchGeocodeSuggestions } from '../../services/api';
import { GeocodeResult } from '../../types/place';
import { DateCategory, CuisineCategory } from '../../types/place';
import { FilterBottomSheet } from './FilterBottomSheet';
import { POPULAR_DATE_HUBS, RecommendedLocation, getMatchingRecommendations } from '../../utils/recommendedLocations';

const MINIMAL_CATEGORIES: { id: DateCategory; label: string; icon: React.FC<{ className?: string }> }[] = [
  { id: 'cafe', label: 'Cafes', icon: Coffee },
  { id: 'restaurant', label: 'Restaurants', icon: UtensilsCrossed },
  { id: 'rooftop', label: 'Bars', icon: Wine },
  { id: 'dessert', label: 'Desserts', icon: Cake },
  { id: 'mall', label: 'Malls', icon: Building2 },
  { id: 'scenic', label: 'Parks & scenic', icon: Trees },
];

const CUISINE_LIST: { id: CuisineCategory; label: string }[] = [
  { id: 'all', label: 'All Cuisines' },
  { id: 'filipino', label: '🇵🇭 Filipino' },
  { id: 'italian', label: '🇮🇹 Italian' },
  { id: 'japanese', label: '🇯🇵 Japanese' },
  { id: 'korean', label: '🇰🇷 Korean' },
  { id: 'american', label: '🍔 American' },
  { id: 'chinese', label: '🥢 Chinese' },
  { id: 'mediterranean', label: '🫒 Mediterranean' },
  { id: 'mexican', label: '🌮 Mexican' },
  { id: 'cafe_bakery', label: '🥐 Café & Bakery' },
];

export const SearchAndFilterBar: React.FC<{
  onSearchSubmit: () => void;
}> = ({ onSearchSubmit }) => {
  const {
    selectedLocation,
    setSelectedLocation,
    setUserLocation,
    selectedCategory,
    setSelectedCategory,
    selectedCuisine,
    setSelectedCuisine,
    selectedOccasion,
    selectedVibe,
    minRating,
    selectedPriceLevels,
    onlyOpenNow,
    searchRadiusKm,

    activeViewMode,
    setActiveViewMode,
  } = useDateStore();

  const [addressInput, setAddressInput] = useState('');
  const [locationError, setLocationError] = useState('');
  const [isGeocoding, setIsGeocoding] = useState(false);
  const [isFilterOpen, setIsFilterOpen] = useState(false);
  const [isDropdownOpen, setIsDropdownOpen] = useState(false);
  const [geocodeSuggestions, setGeocodeSuggestions] = useState<GeocodeResult[]>([]);
  const [isLoadingSuggestions, setIsLoadingSuggestions] = useState(false);
  const dropdownRef = useRef<HTMLDivElement>(null);
  const locationButtonRef = useRef<HTMLButtonElement>(null);
  const { searchKeyword, setSearchKeyword, setIsSurpriseOpen } = useDateStore();

  const debouncedAddressInput = useDebounce(addressInput, 300);
  const { getCurrentLocation, loading: isGpsLoading } = useGeolocation();

  // Fetch Nominatim suggestions as user types
  useEffect(() => {
    if (!debouncedAddressInput.trim() || debouncedAddressInput.trim().length < 2) {
      setGeocodeSuggestions([]);
      return;
    }

    let cancelled = false;
    setIsLoadingSuggestions(true);

    fetchGeocodeSuggestions(debouncedAddressInput)
      .then(results => {
        if (!cancelled) setGeocodeSuggestions(results);
      })
      .finally(() => {
        if (!cancelled) setIsLoadingSuggestions(false);
      });

    return () => {
      cancelled = true;
    };
  }, [debouncedAddressInput]);

  const handleSelectGeocodeSuggestion = (suggestion: GeocodeResult) => {
    setSelectedLocation({
      lat: suggestion.lat,
      lng: suggestion.lng,
      name: suggestion.displayName.split(',')[0],
    });
    setAddressInput(suggestion.displayName);
    setGeocodeSuggestions([]);
    setIsDropdownOpen(false);
    locationButtonRef.current?.focus();
    onSearchSubmit();
  };

  // Active filter count
  const activeFiltersCount =
    (selectedVibe !== 'All Vibes' ? 1 : 0) +
    (selectedOccasion !== 'all' ? 1 : 0) +
    (selectedCuisine !== 'all' ? 1 : 0) +
    (minRating > 0 ? 1 : 0) +
    selectedPriceLevels.length +
    (onlyOpenNow ? 1 : 0) +
    (searchRadiusKm !== 5 ? 1 : 0);

  // Close dropdown when clicking outside
  useEffect(() => {
    function handleClickOutside(e: MouseEvent) {
      if (dropdownRef.current && !dropdownRef.current.contains(e.target as Node)) {
        setIsDropdownOpen(false);
      }
    }
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  const handleUseGps = async () => {
    setLocationError('');
    try {
      const coords = await getCurrentLocation();
      setUserLocation(coords);
      setSelectedLocation({
        lat: coords.lat,
        lng: coords.lng,
        name: 'Current location',
      });
      setIsDropdownOpen(false);
      locationButtonRef.current?.focus();
      onSearchSubmit();
    } catch {
      setLocationError('Location unavailable. Search for a location instead.');
    }
  };

  const handleSelectRecommendation = (rec: RecommendedLocation) => {
    setSelectedLocation({
      lat: rec.lat,
      lng: rec.lng,
      name: rec.name,
    });

    setAddressInput('');
    setIsDropdownOpen(false);
    locationButtonRef.current?.focus();
    onSearchSubmit();
  };

  const handleAddressSearch = async (e?: React.FormEvent | React.MouseEvent) => {
    e?.preventDefault();
    if (!addressInput.trim()) return;

    const directMatch = POPULAR_DATE_HUBS.find(
      (h) => h.name.toLowerCase() === addressInput.trim().toLowerCase()
    );
    if (directMatch) {
      handleSelectRecommendation(directMatch);
      return;
    }

    setLocationError('');
    setIsGeocoding(true);
    try {
      const result = await geocodeAddress(addressInput);
      if (result) {
        setSelectedLocation({
          lat: result.lat,
          lng: result.lng,
          name: result.displayName.split(',')[0],
        });
        setAddressInput('');
        setIsDropdownOpen(false);
        locationButtonRef.current?.focus();
        onSearchSubmit();
      } else setLocationError('Location lookup unavailable or no match found. Try again.');
    } finally {
      setIsGeocoding(false);
    }
  };

  const matchedRecommendations = getMatchingRecommendations(addressInput);

  return <div className="discovery-toolbar">
    <div className="search-tools">
      <div className="location-control" ref={dropdownRef} onKeyDown={e => { if (e.key === 'Escape') { setIsDropdownOpen(false); locationButtonRef.current?.focus(); } }}>
        <button ref={locationButtonRef} className="toolbar-button location-button" aria-expanded={isDropdownOpen} onClick={() => setIsDropdownOpen(!isDropdownOpen)}><MapPin size={18} /><span>Near {selectedLocation.name.replace(/^Near /i, '')}</span><small>{searchRadiusKm} km</small></button>
        {isDropdownOpen && <div className="location-menu">{locationError && <p role="alert">{locationError}</p>}<button className="toolbar-button" onClick={handleUseGps} disabled={isGpsLoading}><Navigation size={16} />Use my location</button><form onSubmit={handleAddressSearch}><label htmlFor="manual-location">Choose a city or neighborhood</label><input id="manual-location" autoFocus aria-label="Search location" value={addressInput} onChange={e => setAddressInput(e.target.value)} placeholder="City, neighborhood or landmark" /><button className="toolbar-button" disabled={isGeocoding}>Find location</button></form>{isLoadingSuggestions && <p>Finding locations...</p>}{geocodeSuggestions.map((g,i) => <button key={i} onClick={() => handleSelectGeocodeSuggestion(g)}>{g.displayName}</button>)}{matchedRecommendations.map(h => <button key={h.id} onClick={() => handleSelectRecommendation(h)}>{h.name}<small>{h.subtitle}</small></button>)}</div>}
      </div>
      <form className="keyword-search" onSubmit={e => { e.preventDefault(); onSearchSubmit(); }}><Search size={18} /><input aria-label="Search places" placeholder="Search places" value={searchKeyword} onChange={e => setSearchKeyword(e.target.value)} /><button type="submit" aria-label="Submit venue search"><Search size={18} /></button></form>
      <button className="toolbar-button" onClick={() => setIsFilterOpen(true)}><SlidersHorizontal size={17} />Filters{activeFiltersCount ? ' (' + activeFiltersCount + ')' : ''}</button>
      <button className="toolbar-button" onClick={() => setIsSurpriseOpen(true)}><Sparkles size={17} />Surprise me</button>
    </div>
    <div className="discovery-navigation"><nav className="category-tabs" aria-label="Venue categories"><button aria-pressed={selectedCategory === 'all'} onClick={() => setSelectedCategory('all')}>All places</button>{MINIMAL_CATEGORIES.map(c => <button key={c.id} aria-pressed={selectedCategory === c.id} onClick={() => setSelectedCategory(c.id)}>{c.label}</button>)}</nav><select className="cuisine-select" aria-label="Cuisine" value={selectedCuisine} onChange={e => setSelectedCuisine(e.target.value as CuisineCategory)}>{CUISINE_LIST.map(c => <option key={c.id} value={c.id}>{c.label.replace(/^[^A-Za-z]+/, '')}</option>)}</select><div className="desktop-view-toggle" aria-label="View mode">{(['split','list','map'] as const).map(mode => <button key={mode} aria-pressed={activeViewMode === mode} onClick={() => setActiveViewMode(mode)}>{mode}</button>)}</div></div>
    <FilterBottomSheet isOpen={isFilterOpen} onClose={() => setIsFilterOpen(false)} onApply={() => {}} />
  </div>;
};
