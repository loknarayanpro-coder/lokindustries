/**
 * Shared category taxonomy for discovery and display.
 * Each niche maps to OpenStreetMap/Google type keywords so searches only return
 * businesses in the categories the owner actually chose.
 */
export const LEAD_CATEGORIES = [
  {
    label: 'Dentists',
    query: 'Dentists',
    keywords: ['dentist', 'dental'],
    osmFilters: ['["amenity"="dentist"]'],
  },
  {
    label: 'Salons',
    query: 'Salons',
    keywords: ['hairdresser', 'beauty', 'salon', 'barber', 'spa'],
    osmFilters: ['["shop"="hairdresser"]', '["shop"="beauty"]'],
  },
  {
    label: 'Gyms',
    query: 'Gyms',
    keywords: ['fitness centre', 'fitness', 'gym'],
    osmFilters: ['["leisure"="fitness_centre"]', '["sport"="fitness"]'],
  },
  {
    label: 'Plumbers',
    query: 'Plumbers',
    keywords: ['plumber', 'plumbing', 'electrician', 'hardware'],
    osmFilters: [
      '["craft"="plumber"]',
      '["craft"="electrician"]',
      '["shop"="hardware"]',
    ],
  },
  {
    label: 'Restaurants',
    query: 'Restaurants',
    keywords: ['restaurant', 'biryani', 'pizza', 'diner', 'food'],
    osmFilters: ['["amenity"="restaurant"]'],
  },
  {
    label: 'Clinics',
    query: 'Clinics',
    keywords: ['clinic', 'doctors', 'doctor', 'hospital', 'medical'],
    osmFilters: ['["amenity"="clinic"]', '["amenity"="doctors"]'],
  },
  {
    label: 'Auto Detailing',
    query: 'Auto Detailing',
    keywords: ['car repair', 'car wash', 'auto', 'garage', 'mechanic', 'detail'],
    osmFilters: ['["shop"="car_repair"]', '["amenity"="car_wash"]'],
  },
  {
    label: 'Real Estate',
    query: 'Real Estate',
    keywords: ['estate agent', 'real estate', 'property', 'broker'],
    osmFilters: ['["office"="estate_agent"]'],
  },
  {
    label: 'Cafes',
    query: 'Cafes',
    keywords: ['cafe', 'coffee'],
    osmFilters: ['["amenity"="cafe"]'],
  },
  {
    label: 'Bakeries',
    query: 'Bakeries',
    keywords: ['bakery', 'cake'],
    osmFilters: ['["shop"="bakery"]'],
  },
  {
    label: 'Hotels',
    query: 'Hotels',
    keywords: ['hotel', 'resort', 'lodge'],
    osmFilters: ['["tourism"="hotel"]'],
  },
  {
    label: 'Pharmacies',
    query: 'Pharmacies',
    keywords: ['pharmacy', 'chemist'],
    osmFilters: ['["amenity"="pharmacy"]'],
  },
  {
    label: 'Lawyers',
    query: 'Lawyers',
    keywords: ['lawyer', 'legal', 'advocate'],
    osmFilters: ['["office"="lawyer"]'],
  },
  {
    label: 'Accountants',
    query: 'Accountants',
    keywords: ['accountant', 'tax'],
    osmFilters: ['["office"="accountant"]'],
  },
  {
    label: 'Jewellers',
    query: 'Jewellers',
    keywords: ['jewel'],
    osmFilters: ['["shop"="jewelry"]'],
  },
  {
    label: 'Clothing',
    query: 'Clothing',
    keywords: ['clothes', 'boutique', 'fashion', 'apparel'],
    osmFilters: ['["shop"="clothes"]'],
  },
  {
    label: 'Electronics',
    query: 'Electronics',
    keywords: ['mobile phone', 'electronics', 'computer', 'mobile'],
    osmFilters: [
      '["shop"="mobile_phone"]',
      '["shop"="electronics"]',
      '["shop"="computer"]',
    ],
  },
  {
    label: 'Schools',
    query: 'Schools',
    keywords: ['school', 'tuition', 'academy', 'coaching', 'college'],
    osmFilters: ['["amenity"="school"]', '["amenity"="college"]'],
  },
];

/** Resolves one or more comma/plus-separated niche selections into taxonomy entries. */
export function resolveCategories(query = '') {
  const raw = String(query || '').toLowerCase();
  const parts = raw
    .split(/[,+;]|\band\b/)
    .map((s) => s.trim())
    .filter(Boolean);
  const matched = [];
  for (const entry of LEAD_CATEGORIES) {
    const label = entry.label.toLowerCase();
    const explicit = parts.some(
      (part) => label === part || entry.query.toLowerCase() === part || label.startsWith(part),
    );
    const keyword = parts.some((part) => entry.keywords.some((k) => k.includes(part) || part.includes(k)));
    if (explicit || keyword) matched.push(entry);
  }
  return matched;
}

/** True when a raw OSM/Google category or type list belongs to the given taxonomy entry. */
export function matchesCategory(rawCategory, entry) {
  if (!entry) return true;
  const haystack = String(rawCategory || '')
    .toLowerCase()
    .replace(/_/g, ' ');
  return entry.keywords.some((k) => haystack.includes(k));
}

/** Converts a raw OSM tag into the clean category label shown in the leads table. */
export function canonicalCategory(rawCategory, resolvedCategories = []) {
  const raw = String(rawCategory || '')
    .toLowerCase()
    .replace(/_/g, ' ')
    .trim();
  const entry = resolvedCategories.find((c) => matchesCategory(raw, c)) ||
    LEAD_CATEGORIES.find((c) => matchesCategory(raw, c));
  if (entry) return entry.label;
  return raw
    .split(/\s+/)
    .map((word) => word.charAt(0).toUpperCase() + word.slice(1))
    .join(' ');
}
