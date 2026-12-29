import {
  computeLeadScore,
  normalizeIndianPhone,
  normalizeWebsiteUrl,
  parseIndianPhone,
} from './leadScorer.js';
import { canonicalCategory, matchesCategory, resolveCategories } from './categoryTaxonomy.js';

const SEARCH_URL = 'https://places-api.foursquare.com/places/search';
const API_VERSION = '2025-06-17';
const FIELDS = [
  'fsq_place_id',
  'name',
  'categories',
  'location',
  'geocodes',
  'tel',
  'email',
  'website',
  'distance',
].join(',');
const RADIUS_METERS = 25000;

/** Verified Foursquare category IDs for the niches we support. */
const CATEGORY_IDS = {
  Dentists: '4bf58dd8d48988d178941735', // Dentist's Office
  Salons: '4bf58dd8d48988d110951735', // Hair Salons / Barbershops
  Gyms: '4bf58dd8d48988d175941735,4bf58dd8d48988d176941735,52f2ab2ebcbc57f1066b8b47,52f2ab2ebcbc57f1066b8b49',
  Restaurants: '4bf58dd8d48988d1c4941735', // Restaurant
  Cafes: '4bf58dd8d48988d16d941735', // Cafe
  Bakeries: '4bf58dd8d48988d16a941735', // Bakery
  Hotels: '4bf58dd8d48988d1fa931735', // Hotel
  Pharmacies: '4bf58dd8d48988d18b941735', // Pharmacy
};

function haversineKm(a, b) {
  const R = 6371;
  const dLat = ((b.lat - a.lat) * Math.PI) / 180;
  const dLon = ((b.lon - a.lon) * Math.PI) / 180;
  const lat1 = (a.lat * Math.PI) / 180;
  const lat2 = (b.lat * Math.PI) / 180;
  const h =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(lat1) * Math.cos(lat2) * Math.sin(dLon / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}

async function geocodeCity(city) {
  try {
    const res = await fetch(
      `https://nominatim.openstreetmap.org/search?q=${encodeURIComponent(city)}&format=json&limit=1`,
      {
        headers: { 'User-Agent': 'LokIndustriesClientHub/1.0 (local-first personal lead finder)' },
        signal: AbortSignal.timeout(10000),
      },
    );
    if (!res.ok) return null;
    const json = await res.json().catch(() => []);
    const hit = Array.isArray(json) ? json[0] : null;
    if (!hit) return null;
    return { lat: Number(hit.lat), lon: Number(hit.lon) };
  } catch {
    return null;
  }
}

/**
 * Optional FREE enrichment/discovery source: Foursquare Places API Pro tier gives
 * 500 free calls per month with NO credit card required (as of June 2026) and
 * includes `tel`, `email`, and `website` by default.
 * Docs: https://docs.foursquare.com/fsq-developers-places/reference/place-search
 */
export async function searchFoursquarePlaces({
  apiKey,
  query,
  location,
  maxResults = 25,
  onlyNoWebsite = false,
}) {
  const report = { status: null, rawCount: 0, withPhoneCount: 0, error: '' };
  if (!apiKey || !apiKey.trim()) {
    report.error = 'no key provided';
    return { leads: [], report };
  }
  const city = String(location || '').trim();
  const categories = resolveCategories(query);
  if (!city || categories.length === 0) {
    report.error = 'no valid category or city';
    return { leads: [], report };
  }

  const center = await geocodeCity(city);
  const categoryIds = categories
    .map((c) => CATEGORY_IDS[c.label])
    .filter(Boolean)
    .join(',');
  const textQuery = categoryIds ? '' : categories.map((c) => c.keywords[0]).join(' ');

  const url = new URL(SEARCH_URL);
  if (categoryIds) url.searchParams.set('fsq_category_ids', categoryIds);
  if (textQuery) url.searchParams.set('query', textQuery);
  if (center && Number.isFinite(center.lat) && Number.isFinite(center.lon)) {
    url.searchParams.set('ll', `${center.lat},${center.lon}`);
    url.searchParams.set('radius', String(RADIUS_METERS));
  } else {
    url.searchParams.set('near', city);
  }
  url.searchParams.set('limit', String(Math.min(50, Math.max(1, Number(maxResults) || 25))));
  url.searchParams.set('fields', FIELDS);

  let json;
  try {
    const res = await fetch(url, {
      headers: {
        Accept: 'application/json',
        Authorization: `Bearer ${apiKey.trim()}`,
        'X-Places-Api-Version': API_VERSION,
      },
      signal: AbortSignal.timeout(15000),
    });
    report.status = res.status;
    if (!res.ok) {
      report.error =
        res.status === 401 || res.status === 403
          ? apiKey.trim().startsWith('fsq3')
            ? 'Old Foursquare fsq3… key rejected — generate a NEW Service API Key in Foursquare Developer Console (free, no card)'
            : 'Foursquare Service API Key rejected — check the key in Foursquare Developer Console'
          : res.status === 429
            ? 'Foursquare free monthly calls exhausted'
            : `Foursquare HTTP ${res.status}`;
      return { leads: [], report };
    }
    json = await res.json().catch(() => ({}));
  } catch {
    report.error = 'Foursquare request timed out';
    return { leads: [], report };
  }

  const raw = Array.isArray(json?.results) ? json.results : [];
  report.rawCount = raw.length;
  const cityNorm = city.toLowerCase().replace(/[^a-z0-9]+/g, '');
  const results = [];
  const seen = new Set();

  for (const place of raw) {
    const name = String(place.name || '').trim();
    if (!name) continue;

    const parsedPhone = parseIndianPhone(place.tel || '');
    if (!parsedPhone.isValid || !parsedPhone.e164.startsWith('+91')) continue;
    report.withPhoneCount += 1;

    const placeCats = (Array.isArray(place.categories) ? place.categories : [])
      .map((c) => `${c?.name || ''} ${c?.short_name || ''}`)
      .join(' ');
    const matchedCategory = categories.find((c) => matchesCategory(placeCats, c));
    if (!matchedCategory) continue;

    const locality = String(place.location?.locality || '')
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '');
    const address = String(place.location?.formatted_address || '').trim();
    const addressNorm = address.toLowerCase().replace(/[^a-z0-9]+/g, '');
    const lat = Number(place.geocodes?.main?.latitude);
    const lon = Number(place.geocodes?.main?.longitude);
    const nearCenter =
      center &&
      Number.isFinite(lat) &&
      Number.isFinite(lon) &&
      haversineKm(center, { lat, lon }) <= 15;
    const inCity =
      !cityNorm ||
      locality === cityNorm ||
      addressNorm.includes(cityNorm) ||
      cityNorm.includes(locality) ||
      (!locality && nearCenter);
    if (!inCity) continue;

    const phone = parsedPhone.formatted;
    const websiteUrl = normalizeWebsiteUrl(place.website || '');
    const hasWebsite = Boolean(websiteUrl);
    if (onlyNoWebsite && hasWebsite) continue;

    const key = `${name.toLowerCase()}|${parsedPhone.e164}`;
    if (seen.has(key)) continue;
    seen.add(key);

    const mapsUrl =
      Number.isFinite(lat) && Number.isFinite(lon)
        ? `https://www.google.com/maps/search/?api=1&query=${lat.toFixed(6)},${lon.toFixed(6)}%20(${encodeURIComponent(name)})`
        : '';

    results.push({
      googlePlaceId: `fsq:${place.fsq_place_id}`,
      businessName: name.slice(0, 140),
      category: canonicalCategory(matchedCategory.label),
      address: address.slice(0, 260),
      city,
      phone,
      email: String(place.email || '').slice(0, 140),
      websiteUrl: websiteUrl.slice(0, 300),
      hasWebsite,
      rating: null,
      reviewCount: null,
      googleMapsUrl: mapsUrl,
      priorityScore: computeLeadScore({
        hasWebsite,
        websiteUrl,
        phone,
        email: place.email || '',
        rating: null,
        reviewCount: null,
      }),
    });
  }

  return { leads: results, report };
}
