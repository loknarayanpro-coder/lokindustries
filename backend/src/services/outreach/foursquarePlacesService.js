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
  if (!apiKey || !apiKey.trim()) return [];
  const city = String(location || '').trim();
  const categories = resolveCategories(query);
  if (!city || categories.length === 0) return [];

  const url = new URL(SEARCH_URL);
  url.searchParams.set('query', categories.map((c) => c.query).join(', '));
  url.searchParams.set('near', city);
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
    if (!res.ok) return [];
    json = await res.json().catch(() => ({}));
  } catch {
    return [];
  }

  const cityNorm = String(city).trim().toLowerCase();
  const results = [];
  const seen = new Set();

  for (const place of Array.isArray(json?.results) ? json.results : []) {
    const name = String(place.name || '').trim();
    if (!name) continue;

    const placeCats = (Array.isArray(place.categories) ? place.categories : [])
      .map((c) => `${c?.name || ''} ${c?.short_name || ''}`)
      .join(' ');
    const matchedCategory = categories.find((c) => matchesCategory(placeCats, c));
    if (!matchedCategory) continue;

    const locality = String(place.location?.locality || '').trim().toLowerCase();
    const region = String(place.location?.region || '').trim().toLowerCase();
    const address = String(place.location?.formatted_address || '').trim();
    if (
      cityNorm &&
      locality !== cityNorm &&
      !address.toLowerCase().includes(cityNorm) &&
      !cityNorm.includes(locality)
    ) {
      continue;
    }

    const parsedPhone = parseIndianPhone(place.tel || '');
    if (!parsedPhone.isValid || !parsedPhone.e164.startsWith('+91')) continue;
    const phone = parsedPhone.formatted;
    const websiteUrl = normalizeWebsiteUrl(place.website || '');
    const hasWebsite = Boolean(websiteUrl);
    if (onlyNoWebsite && hasWebsite) continue;

    const key = `${name.toLowerCase()}|${parsedPhone.e164}`;
    if (seen.has(key)) continue;
    seen.add(key);

    const lat = Number(place.geocodes?.main?.latitude);
    const lon = Number(place.geocodes?.main?.longitude);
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

  return results;
}
