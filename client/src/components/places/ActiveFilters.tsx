import React from 'react';
import {useDateStore} from '../../store/useDateStore';
export const ActiveFilters:React.FC=()=>{
  const s=useDateStore();
  const chips:{label:string;remove:()=>void}[]=[];
  if(s.selectedCategory!=='all')chips.push({label:s.selectedCategory==='rooftop'?'Bars':s.selectedCategory,remove:()=>s.setSelectedCategory('all')});
  if(s.selectedCuisine!=='all')chips.push({label:s.selectedCuisine.replace(/_/g,' '),remove:()=>s.setSelectedCuisine('all')});
  if(s.searchKeyword)chips.push({label:`“${s.searchKeyword}”`,remove:()=>s.setSearchKeyword('')});
  if(s.minRating>0)chips.push({label:`Rating ${s.minRating}+`,remove:()=>s.setMinRating(0)});
  for(const p of s.selectedPriceLevels)chips.push({label:`Price level ${p}`,remove:()=>s.togglePriceLevel(p)});
  if(s.onlyOpenNow)chips.push({label:'Open now',remove:()=>s.setOnlyOpenNow(false)});
  if(s.selectedOccasion!=='all')chips.push({label:s.selectedOccasion.replace(/_/g,' '),remove:()=>s.setSelectedOccasion('all')});
  if(s.selectedVibe!=='All Vibes')chips.push({label:s.selectedVibe,remove:()=>s.setSelectedVibe('All Vibes')});
  if(s.searchRadiusKm!==5)chips.push({label:`${s.searchRadiusKm} km radius`,remove:()=>s.setSearchRadiusKm(5)});
  if(!chips.length)return null;
  return <div className="active-filters" aria-label="Active filters">{chips.map(c=><button key={c.label} aria-label={`Remove ${c.label} filter`} onClick={c.remove}>{c.label}<span aria-hidden="true"> ×</span></button>)}<button className="clear-filters" onClick={s.resetFilters}>Clear filters</button></div>;
};
