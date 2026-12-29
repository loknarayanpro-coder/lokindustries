import {
  computeLeadScore,
  normalizeIndianPhone,
  normalizeWebsiteUrl,
  parseIndianPhone,
} from './leadScorer.js';
import { canonicalCategory, matchesCategory, resolveCategories } from './categoryTaxonomy.js';

const API_URL = 'https://indiarestros.com/api/v1/restaurants';

/**
 * IndiaRestros keeps kind -> allowed taxonomy categories strict so a "Restaurants"
 * search never pulls cafes, bars or sweet shops, and vice versa.
 */
const KIND_TO_CATEGORY = {
  restaurant: 'Restaurants',
  'fast-food': 'Restaurants',
  cafe: 'Cafes',
  bakery: 'Bakeries',
};

export function resolveIndiaRestrosKinds(query = '') {
  const cats = resolveCategories(query);
  const labels = new Set(cats.map((c) => c.label));
  return Object.entries(KIND_TO_CATEGORY)
    .filter(([, label]) => labels.has(label))
    .map(([kind]) => kind);
}

function citySlug(location = '') {
  return String(location || '')
    .trim()
    .toLowerCase()
    .replace(/\s+/g, '-');
}

function sameCity(a, b) {
  const norm = (v) =>
    String(v || '')
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '');
  return Boolean(a && b && norm(a) === norm(b));
}

/**
 * Free, keyless, phone-first discovery for Indian food businesses.
 * Only returns listings with a real published phone number in the chosen city/category.
 * Source: https://indiarestros.com/api/docs (keyless reads, 120 req/min/IP).
 */
export async function searchIndiaRestros({
  query,
  location,
  maxResults = 25,
  onlyNoWebsite = false,
}) {
  const kinds = resolveIndiaRestrosKinds(query);
  const city = String(location || '').trim().toLowerCase();
  if (kinds.length === 0 || !city) return [];

  const slug = citySlug(city);
  const limit = Math.min(50, Math.max(1, Number(maxResults) || 25));
  const results = [];
  const seen = new Set();

  for (const kind of kinds) {
    for (let offset = 0; results.length < limit && offset < 150; offset += 50) {
      const url = new URL(API_URL);
      url.searchParams.set('city', slug);
      url.searchParams.set('kind', kind);
      url.searchParams.set('limit', String(Math.min(50, limit - results.length)));
      url.searchParams.set('offset', String(offset));

      let json;
      try {
        const res = await fetch(url, {
          headers: { Accept: 'application/json' },
          signal: AbortSignal.timeout(15000),
        });
        if (!res.ok) break;
        json = await res.json().catch(() => ({}));
      } catch {
        break;
      }

      const items = Array.isArray(json?.results) ? json.results : [];
      if (items.length === 0) break;

      for (const item of items) {
        const name = String(item.name || '').trim();
        if (!name) continue;
        if (!sameCity(item.city, city)) continue;

        const categoryLabel = KIND_TO_CATEGORY[kind];
        const categoryEntry = resolveCategories(categoryLabel)[0];
        if (
          categoryEntry &&
          !matchesCategory(`${item.kind || ''} ${item.kind_label || ''}`, categoryEntry)
        ) {
          continue;
        }

        const parsedPhone = parseIndianPhone(item.phone || '');
        if (!parsedPhone.isValid || !parsedPhone.e164.startsWith('+91')) continue;
        const phone = parsedPhone.formatted;

        const websiteUrl = normalizeWebsiteUrl(item.website?.value || item.website || '');
        const hasWebsite = Boolean(websiteUrl);
        if (onlyNoWebsite && hasWebsite) continue;

        const dedupeKey = `${name.toLowerCase()}|${parsedPhone.e164}`;
        if (seen.has(dedupeKey)) continue;
        seen.add(dedupeKey);

        const lat = Number(item.lat);
        const lon = Number(item.lon);
        const mapsUrl =
          item.maps_url ||
          (Number.isFinite(lat) && Number.isFinite(lon)
            ? `https://www.google.com/maps/search/?api=1&query=${lat.toFixed(6)},${lon.toFixed(6)}%20(${encodeURIComponent(name)})`
            : '');

        const rating =
          typeof item.rating_external === 'number'
            ? item.rating_external
            : Number.isFinite(Number(item.rating_external?.value))
              ? Number(item.rating_external.value)
              : null;
        const reviewCount = Number.isFinite(Number(item.rating_external?.count))
          ? Number(item.rating_external.count)
          : null;

        results.push({
          googlePlaceId: `irr:${item.id}`,
          businessName: name.slice(0, 140),
          category: canonicalCategory(categoryLabel),
          address: String(item.address || '').slice(0, 260),
          city,
          phone,
          email: '',
          websiteUrl: websiteUrl.slice(0, 300),
          hasWebsite,
          rating,
          reviewCount,
          googleMapsUrl: mapsUrl,
          priorityScore: computeLeadScore({
            hasWebsite,
            websiteUrl,
            phone,
            email: '',
            rating,
            reviewCount,
          }),
        });
        if (results.length >= limit) break;
      }

      if (json.next_offset == null) break;
    }
  }

  return results;
}

export function indiaRestrosSourceLabel() {
  return 'IndiaRestros (free, keyless)';
}

export { normalizeIndianPhone };
