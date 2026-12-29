import { computeLeadScore, normalizeIndianPhone, normalizeWebsiteUrl } from './leadScorer.js';
import { canonicalCategory, matchesCategory, resolveCategories } from './categoryTaxonomy.js';

const PLACES_SEARCH_URL = 'https://places.googleapis.com/v1/places:searchText';
const MAX_RESULTS_CAP = 100;
const FIELD_MASK = [
  'places.id',
  'places.displayName',
  'places.formattedAddress',
  'places.primaryTypeDisplayName',
  'places.primaryType',
  'places.types',
  'places.nationalPhoneNumber',
  'places.internationalPhoneNumber',
  'places.websiteUri',
  'places.rating',
  'places.userRatingCount',
  'places.googleMapsUri',
  'nextPageToken',
].join(',');

/**
 * Discovers public business listings via the official Google Places API (New).
 * Pages through nextPageToken so up to 100 results can be returned (API max is 20/page).
 * Never scrapes HTML pages or bypasses anti-bot protections.
 */
export async function searchGooglePlaces({ apiKey, query, location, maxResults = 100, onlyNoWebsite = false }) {
  if (!apiKey || !apiKey.trim()) {
    const err = new Error(
      'Google Places API key is not configured. Add your official Google Places API key in Outreach → Setup & API Keys, or import leads via CSV / manual entry.',
    );
    err.status = 400;
    err.code = 'MISSING_GOOGLE_API_KEY';
    throw err;
  }

  const textQuery = location && location.trim() ? `${query.trim()} in ${location.trim()}` : query.trim();
  const limit = Math.min(MAX_RESULTS_CAP, Math.max(1, Number(maxResults) || MAX_RESULTS_CAP));
  const categories = resolveCategories(query);
  const places = [];
  let pageToken = '';

  while (places.length < limit) {
    const body = {
      textQuery,
      maxResultCount: Math.min(20, limit - places.length),
      languageCode: 'en',
    };
    if (pageToken) body.pageToken = pageToken;

    const response = await fetch(PLACES_SEARCH_URL, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Goog-Api-Key': apiKey.trim(),
        'X-Goog-FieldMask': FIELD_MASK,
      },
      body: JSON.stringify(body),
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

    const page = Array.isArray(data?.places) ? data.places : [];
    places.push(...page);
    pageToken = data?.nextPageToken || '';
    if (!pageToken || page.length === 0) break;
  }

  const seenIds = new Set();
  const mapped = places
    .filter((p) => {
      if (categories.length === 0) return true;
      const types = [p.primaryType, p.primaryTypeDisplayName?.text, ...(p.types || [])]
        .filter(Boolean)
        .join(' ')
        .replace(/_/g, ' ');
      return categories.some((c) => matchesCategory(types, c));
    })
    .map((p) => {
      if (!p.id || seenIds.has(p.id)) return null;
      seenIds.add(p.id);
      const websiteUrl = normalizeWebsiteUrl(p.websiteUri || '');
      const hasWebsite = Boolean(websiteUrl);
      const phone = normalizeIndianPhone(p.internationalPhoneNumber || p.nationalPhoneNumber || '');
      const rating = typeof p.rating === 'number' ? p.rating : null;
      const reviewCount = typeof p.userRatingCount === 'number' ? p.userRatingCount : null;
      const rawCategory = p.primaryTypeDisplayName?.text || p.primaryType || query.trim();

      return {
        googlePlaceId: p.id,
        businessName: p.displayName?.text || 'Unnamed Business',
        category: canonicalCategory(rawCategory, categories),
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
    })
    .filter(Boolean)
    .slice(0, limit)
    .sort((a, b) => {
      const aHasContact = a.phone || a.email ? 1 : 0;
      const bHasContact = b.phone || b.email ? 1 : 0;
      if (bHasContact !== aHasContact) return bHasContact - aHasContact;
      if (b.priorityScore !== a.priorityScore) return b.priorityScore - a.priorityScore;
      return String(a.businessName).localeCompare(String(b.businessName), undefined, {
        sensitivity: 'base',
      });
    });

  return onlyNoWebsite ? mapped.filter((l) => !l.hasWebsite) : mapped;
}
