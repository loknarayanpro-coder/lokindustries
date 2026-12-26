import { computeLeadScore, normalizeIndianPhone, normalizeWebsiteUrl } from './leadScorer.js';

const PLACES_SEARCH_URL = 'https://places.googleapis.com/v1/places:searchText';
const FIELD_MASK = [
  'places.id',
  'places.displayName',
  'places.formattedAddress',
  'places.primaryTypeDisplayName',
  'places.nationalPhoneNumber',
  'places.internationalPhoneNumber',
  'places.websiteUri',
  'places.rating',
  'places.userRatingCount',
  'places.googleMapsUri',
].join(',');

/**
 * Discovers public business listings via the official Google Places API (New).
 * Never scrapes HTML pages or bypasses anti-bot protections.
 */
export async function searchGooglePlaces({ apiKey, query, location, maxResults = 20, onlyNoWebsite = false }) {
  if (!apiKey || !apiKey.trim()) {
    const err = new Error(
      'Google Places API key is not configured. Add your official Google Places API key in Outreach → Setup & API Keys, or import leads via CSV / manual entry.',
    );
    err.status = 400;
    err.code = 'MISSING_GOOGLE_API_KEY';
    throw err;
  }

  const textQuery = location && location.trim() ? `${query.trim()} in ${location.trim()}` : query.trim();
  const limit = Math.min(20, Math.max(1, Number(maxResults) || 20));

  const response = await fetch(PLACES_SEARCH_URL, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'X-Goog-Api-Key': apiKey.trim(),
      'X-Goog-FieldMask': FIELD_MASK,
    },
    body: JSON.stringify({
      textQuery,
      maxResultCount: limit,
      languageCode: 'en',
    }),
  });

  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    const msg =
      data?.error?.message ||
      `Google Places API returned HTTP ${response.status}. Verify API key and that "Places API (New)" is enabled in Google Cloud.`;
    const err = new Error(msg);
    err.status = 502;
    err.code = 'GOOGLE_PLACES_ERROR';
    throw err;
  }

  const places = Array.isArray(data?.places) ? data.places : [];
  const mapped = places.map((p) => {
    const websiteUrl = normalizeWebsiteUrl(p.websiteUri || '');
    const hasWebsite = Boolean(websiteUrl);
    const phone = normalizeIndianPhone(p.internationalPhoneNumber || p.nationalPhoneNumber || '');
    const rating = typeof p.rating === 'number' ? p.rating : null;
    const reviewCount = typeof p.userRatingCount === 'number' ? p.userRatingCount : null;

    return {
      googlePlaceId: p.id || null,
      businessName: p.displayName?.text || 'Unnamed Business',
      category: p.primaryTypeDisplayName?.text || query.trim(),
      address: p.formattedAddress || '',
      city: (location || '').trim(),
      phone,
      email: '',
      websiteUrl,
      hasWebsite,
      rating,
      reviewCount,
      googleMapsUrl: p.googleMapsUri || '',
      priorityScore: computeLeadScore({ hasWebsite, websiteUrl, phone, email: '', rating, reviewCount }),
    };
  });

  return onlyNoWebsite ? mapped.filter((l) => !l.hasWebsite) : mapped;
}
