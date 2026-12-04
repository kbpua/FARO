import React from 'react';
import { Compass, RefreshCw } from 'lucide-react';
import { useDateStore } from '../../store/useDateStore';
import { SearchStatus } from '../../types/place';

export const EmptyPlacesState: React.FC<{ searchStatus?: SearchStatus; onReset: () => void; onRefresh?: () => void }> = ({ searchStatus, onReset, onRefresh }) => {
  const s=useDateStore();
  const { resetFilters, selectedLocation } = s;
  const filtered=s.selectedCategory!=='all'||s.selectedCuisine!=='all'||s.searchKeyword||s.minRating>0||s.onlyOpenNow||s.selectedPriceLevels.length>0||s.selectedOccasion!=='all'||s.selectedVibe!=='All Vibes'||s.searchRadiusKm!==5;
  const failed = searchStatus === 'failed';
  return <div className="w-full py-14 px-6 flex flex-col items-center justify-center text-center bg-white rounded-3xl border border-[#EAE4DA] shadow-ambient" role="status">
    {failed ? <RefreshCw className="w-7 h-7 text-[#8C4A38] mb-4" /> : <Compass className="w-7 h-7 text-[#8C4A38] mb-4" />}
    <h3 className="text-lg font-semibold text-[#2B2825]">{failed ? 'Venue providers are temporarily unavailable' : `No matches near ${selectedLocation.name.split(',')[0]}`}</h3>
    <p className="text-xs sm:text-sm text-[#6B6560] max-w-sm mt-2 leading-relaxed">{failed
      ? 'We could not complete this search. Your radius and filters are unchanged; you can try again.'
      : 'No matching venues were returned for this radius and these filters. Some venues lack the metadata needed to match. You can choose a wider radius or adjust your filters.'}</p>
    <div className="mt-5 flex gap-3">
      {failed && onRefresh && <button onClick={onRefresh} className="px-5 py-2.5 rounded-full bg-[#7A3E2D] text-white text-xs font-semibold">Try again</button>}
      {!failed && filtered && <button onClick={() => { resetFilters(); onReset(); }} className="px-5 py-2.5 rounded-full border border-[#DDD5C8] text-[#6B6560] text-xs font-medium">Clear filters</button>}
    </div>
  </div>;
};
