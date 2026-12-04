import React from 'react';
import { Bookmark, CalendarDays, Compass } from 'lucide-react';
import { useDateStore } from '../../store/useDateStore';
export const Navbar: React.FC = () => {
  const s = useDateStore();
  return <header className="faro-header"><a href="#" className="faro-logo" aria-label="FARO discovery"><Compass size={30} />FARO</a><nav aria-label="Your places"><button onClick={() => s.setIsFavoritesOpen(true)}><Bookmark size={18} />Saved{ s.favorites.length > 0 && ` (${s.favorites.length})`}</button><button onClick={() => s.setIsItineraryOpen(true)}><CalendarDays size={18} />Plan a visit{ s.itinerary.length > 0 && ` (${s.itinerary.length})`}</button></nav></header>;
};
