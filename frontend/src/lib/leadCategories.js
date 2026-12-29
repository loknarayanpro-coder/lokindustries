export const NICHE_PRESETS = [
  { label: 'Dentists', keywords: ['dentist', 'dental'] },
  { label: 'Salons', keywords: ['hairdresser', 'beauty', 'salon', 'barber', 'spa'] },
  { label: 'Gyms', keywords: ['fitness centre', 'fitness', 'gym'] },
  { label: 'Plumbers', keywords: ['plumber', 'plumbing', 'electrician', 'hardware'] },
  { label: 'Restaurants', keywords: ['restaurant', 'biryani', 'pizza', 'diner', 'food'] },
  { label: 'Clinics', keywords: ['clinic', 'doctors', 'doctor', 'hospital', 'medical'] },
  { label: 'Auto Detailing', keywords: ['car repair', 'car wash', 'auto', 'garage', 'mechanic', 'detail'] },
  { label: 'Real Estate', keywords: ['estate agent', 'real estate', 'property', 'broker'] },
];

/** Matches both the new clean category labels and legacy raw OSM/Google categories. */
export function matchesLeadCategory(rawCategory, selectedLabel) {
  if (!selectedLabel || selectedLabel === 'all') return true;
  const haystack = String(rawCategory || '')
    .toLowerCase()
    .replace(/_/g, ' ');
  const preset = NICHE_PRESETS.find(
    (p) => p.label.toLowerCase() === String(selectedLabel).toLowerCase(),
  );
  if (preset) return preset.keywords.some((k) => haystack.includes(k));
  return haystack.includes(String(selectedLabel).toLowerCase());
}

export function canonicalizeCategory(rawCategory) {
  const preset = NICHE_PRESETS.find((p) => matchesLeadCategory(rawCategory, p.label));
  return preset ? preset.label : rawCategory || 'Other';
}
