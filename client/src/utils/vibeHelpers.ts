import { DateCategory, DateVibe } from '../types/place';

export const DATE_VIBE_LIST: DateVibe[] = [
  'All Vibes',
  'First Date Friendly',
  'Cozy & Quiet',
  'Romantic & Dimly Lit',
  'Lively & Fun',
  'Scenic View',
  'Budget-Friendly ($)',
  'Special Occasion ($$$)'
];

export const CATEGORY_OPTIONS: { id: DateCategory | 'all'; label: string; iconName: string; description: string }[] = [
  { id: 'all', label: 'All Spots', iconName: 'Sparkles', description: 'Explore all cozy spots, dining & drinks' },
  { id: 'cafe', label: 'Cafes & Coffee', iconName: 'Coffee', description: 'Quiet coffee spots & artisan pastries' },
  { id: 'restaurant', label: 'Dining & Bistros', iconName: 'UtensilsCrossed', description: 'Atmospheric dining & evening meals' },
  { id: 'rooftop', label: 'Rooftops & Bars', iconName: 'Wine', description: 'Panoramic skyline views & craft drinks' },
  { id: 'dessert', label: 'Desserts & Sweets', iconName: 'Cake', description: 'Gelato, churros & sweet treats' },
  { id: 'mall', label: 'Mall Hubs', iconName: 'Store', description: 'Terrace dining & lifestyle hubs' },
  { id: 'scenic', label: 'Scenic Spots', iconName: 'TreePine', description: 'Promenades & garden pavilions' }
];

export function getVibeBadgeColor(vibe?: string): string {
  if (!vibe) return 'bg-[#F4E3DC] text-[#5C2619] border-[#E2CCC1]';
  const lower = vibe.toLowerCase();
  
  // Sage green: Cozy & Quiet
  if (lower.includes('cozy') || lower.includes('quiet')) {
    return 'bg-[#E5E9D8] text-[#3B4228] border-[#CAD1B8]';
  }
  // Blush / Dusty Rose: Romantic & First Date
  if (lower.includes('romantic') || lower.includes('dimly') || lower.includes('first date')) {
    return 'bg-[#F4E3DC] text-[#5C2619] border-[#E2CCC1]';
  }
  // Sand / Warm Amber: Scenic & Special Occasion
  if (lower.includes('scenic') || lower.includes('view') || lower.includes('special') || lower.includes('occasion')) {
    return 'bg-[#F7EAD7] text-[#573514] border-[#E8D4BB]';
  }
  // Dusty Blue / Slate: Lively & Fun / Budget
  if (lower.includes('lively') || lower.includes('fun') || lower.includes('budget')) {
    return 'bg-[#E2EAF2] text-[#1F3D59] border-[#C2D4E4]';
  }
  
  return 'bg-[#F4E3DC] text-[#5C2619] border-[#E2CCC1]';
}

export function getDefaultImageForCategory(_category?: string | null): string {
  return `data:image/svg+xml,${encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="600" height="400"><rect width="100%" height="100%" fill="#F5EFE6"/><text x="50%" y="50%" text-anchor="middle" fill="#6E6258" font-size="22">Photo unavailable</text></svg>')}`;
}
