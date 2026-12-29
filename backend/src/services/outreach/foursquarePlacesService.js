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
const MAX_PAGES = 4;

/** Verified Foursquare Places category IDs for the niches we support. */
const CATEGORY_IDS = {
  Dentists: ['4bf58dd8d48988d178941735'], // Dentist's Office
  Salons: [
    '4bf58dd8d48988d110951735', // Salons / Barbershops (Hair Salons)
    '4bf58dd8d48988d1ed941735', // Spa
    '4f04aa0c2fb6e1c99f3db0b8', // Nail Salon
  ],
  Gyms: [
    '4bf58dd8d48988d175941735', // Gym / Fitness Center
    '4bf58dd8d48988d176941735', // Gym
    '52f2ab2ebcbc57f1066b8b47', // Boxing Gym
  ],
  Restaurants: ['4bf58dd8d48988d1c4941735'], // Restaurant
  Clinics: [
    '4bf58dd8d48988d104941735', // Medical Center
    '4bf58dd8d48988d177941735', // Doctor's Office
    '4bf58dd8d48988d196941735', // Hospital
  ],
  'Auto Detailing': [
    '52f2ab2ebcbc57f1066b8b44', // Auto Garage / Automotive Repair Shops
    '4f04ae1f2fb6e1c99f3db0ba', // Car Wash / Car Washes and Details
  ],
  'Real Estate': ['5032885091d4c4b30a586d66'], // Real Estate Office / Agencies
  Cafes: ['4bf58dd8d48988d16d941735'], // Cafe
  Bakeries: ['4bf58dd8d48988d16a941735'], // Bakery
  Hotels: ['4bf58dd8d48988d1fa931735'], // Hotel
  Pharmacies: ['4bf58dd8d48988d10f951735'], // Pharmacy
  Lawyers: ['52f2ab2ebcbc57f1066b8b3f'], // Lawyer / Law Offices
  Jewellers: ['4bf58dd8d48988d111951735'], // Jewelry Store
  Clothing: ['4bf58dd8d48988d103951735'], // Clothing Store
  Electronics: [
    '4bf58dd8d48988d122951735', // Electronics Store
    '4f04afc02fb6e1c99f3db0bc', // Mobile Phone Shop
  ],
  Schools: [
    '4bf58dd8d48988d13b941735', // School / Education
    '4bf58dd8d48988d13d941735', // High School
    '4f4533804b9074f6e4fb0105', // Elementary School
    '4d4b7105d754a06372d81259', // College and University
  ],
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

function nextCursorFromLink(link) {
  if (!link) return '';
  const m = String(link).match(/[?&]cursor=([^&>\s]+)/);
  if (!m) return '';
  try {
    return decodeURIComponent(m[1]);
  } catch {
    return m[1];
  }
}

/**
 * Optional FREE discovery source: Foursquare Places API Pro tier gives 500 free
 * calls per month with NO credit card required (as of June 2026) and includes
 * `tel`, `email`, and `website` as Pro fields.
 * Docs: https://docs.foursquare.com/fsq-developers-places/reference/place-search
 */
export async function searchFoursquarePlaces({
  apiKey,
  query,
  location,
  maxResults = 25,
  onlyNoWebsite = false,
}) {
  const report = { status: null, rawCount: 0, withPhoneCount: 0, pages: 0, error: '' };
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
  const idByCategory = new Map(
    categories.map((c) => [c.label, new Set(CATEGORY_IDS[c.label] || [])]),
  );
  const categoryIds = [...new Set(categories.flatMap((c) => CATEGORY_IDS[c.label] || []))].join(',');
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

  const cityNorm = city.toLowerCase().replace(/[^a-z0-9]+/g, '');
  const results = [];
  const seen = new Set();
  const seenPlaceIds = new Set();
  const target = Math.min(50, Math.max(1, Number(maxResults) || 25));
  let cursor = '';

  for (let page = 0; page < MAX_PAGES && results.length < target; page += 1) {
    if (cursor) url.searchParams.set('cursor', cursor);
    let res;
    try {
      res = await fetch(url, {
        headers: {
          Accept: 'application/json',
          Authorization: `Bearer ${apiKey.trim()}`,
          'X-Places-Api-Version': API_VERSION,
        },
        signal: AbortSignal.timeout(15000),
      });
    } catch {
      report.error = 'Foursquare request timed out';
      break;
    }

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
      break;
    }

    const json = await res.json().catch(() => ({}));
    const raw = Array.isArray(json?.results) ? json.results : [];
    report.pages += 1;
    report.rawCount += raw.length;

    for (const place of raw) {
      const name = String(place.name || '').trim();
      if (!name) continue;

      const parsedPhone = parseIndianPhone(place.tel || '');
      if (!parsedPhone.isValid || !parsedPhone.e164.startsWith('+91')) continue;
      report.withPhoneCount += 1;

      const placeCatsRaw = Array.isArray(place.categories) ? place.categories : [];
      const placeCatIds = new Set(
        placeCatsRaw.map((c) => (typeof c === 'string' ? c : String(c?.id || ''))).filter(Boolean),
      );
      const placeCats = placeCatsRaw
        .map((c) =>
          typeof c === 'string'
            ? c
            : `${c?.name || ''} ${c?.short_name || ''}`,
        )
        .join(' ');
      // Strict: either Foursquare's own category ID is in our verified allowlist,
      // or the returned category label matches the chosen niche.
      const matchedCategory = categories.find(
        (c) =>
          [...(idByCategory.get(c.label) || [])].some((id) => placeCatIds.has(id)) ||
          matchesCategory(placeCats, c),
      );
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

      const websiteUrl = normalizeWebsiteUrl(place.website || '');
      const hasWebsite = Boolean(websiteUrl);
      if (onlyNoWebsite && hasWebsite) continue;

      const placeId = String(place.fsq_place_id || '');
      const key = `${name.toLowerCase()}|${parsedPhone.e164}`;
      if (seen.has(key) || (placeId && seenPlaceIds.has(placeId))) continue;
      seen.add(key);
      if (placeId) seenPlaceIds.add(placeId);

      const phone = parsedPhone.formatted;
      const mapsUrl =
        Number.isFinite(lat) && Number.isFinite(lon)
          ? `https://www.google.com/maps/search/?api=1&query=${lat.toFixed(6)},${lon.toFixed(6)}%20(${encodeURIComponent(name)})`
          : '';

      results.push({
        googlePlaceId: `fsq:${placeId || key}`,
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
      if (results.length >= target) break;
    }

    cursor = nextCursorFromLink(res.headers?.get?.('link') || res.headers?.get?.('Link'));
    if (!cursor) break;
  }

  return { leads: results, report };
}
