import { computeLeadScore, normalizeIndianPhone, normalizeWebsiteUrl } from './leadScorer.js';
import {
  canonicalCategory,
  matchesCategory,
  resolveCategories,
} from './categoryTaxonomy.js';

const USER_AGENT = 'LokIndustriesClientHub/1.0 (local-first personal lead finder)';
const MAX_RESULTS_CAP = 100;
const OVERPASS_FETCH_CAP = 500;

export function buildOverpassFilters(query) {
  const categories = resolveCategories(query);
  if (categories.length > 0) {
    const filters = [...new Set(categories.flatMap((c) => c.osmFilters))];
    return { categories, filters };
  }
  const safe = query.replace(/[^a-zA-Z0-9\s-]/g, '').trim();
  if (!safe) {
    return {
      categories: [],
      filters: ['["shop"]', '["amenity"="restaurant"]'],
    };
  }
  return {
    categories: [],
    filters: [`["name"~"${safe}",i]["shop"]`, `["name"~"${safe}",i]["amenity"]`],
  };
}

function formatAddress(tags = {}) {
  return [
    tags['addr:housenumber'],
    tags['addr:street'],
    tags['addr:suburb'],
    tags['addr:city'],
    tags['addr:district'],
    tags['addr:state'],
    tags['addr:postcode'],
  ]
    .filter(Boolean)
    .join(', ');
}

export function mapElements(elements, query, location, categories = []) {
  return elements
    .map((el) => {
      const tags = el.tags || {};
      const name = (tags.name || '').trim();
      if (!name) return null;

      const rawCategory = (
        tags.amenity ||
        tags.shop ||
        tags.craft ||
        tags.office ||
        tags.leisure ||
        tags.tourism ||
        tags.sport ||
        ''
      ).replace(/_/g, ' ');

      // Never return a business outside the categories the owner selected.
      if (
        categories.length > 0 &&
        !categories.some((c) => matchesCategory(rawCategory, c))
      ) {
        return null;
      }

      const rawSite = tags.website || tags['contact:website'] || '';
      const websiteUrl = normalizeWebsiteUrl(rawSite);
      const hasWebsite = Boolean(websiteUrl);
      const rawPhone = (
        tags['contact:whatsapp'] ||
        tags['contact:mobile'] ||
        tags.mobile ||
        tags.phone ||
        tags['contact:phone'] ||
        ''
      )
        .split(/[;,]/)[0]
        .trim();
      const phone = normalizeIndianPhone(rawPhone);
      const email = (tags.email || tags['contact:email'] || '').split(/[;,]/)[0].trim();
      const lat = el.lat ?? el.center?.lat;
      const lon = el.lon ?? el.center?.lon;
      const googleMapsUrl =
        lat != null && lon != null
          ? `https://www.google.com/maps/search/?api=1&query=${Number(lat).toFixed(6)},${Number(lon).toFixed(6)}%20(${encodeURIComponent(name)})`
          : '';
      const category = canonicalCategory(rawCategory || query, categories);

      return {
        googlePlaceId: `osm:${el.type}/${el.id}`,
        businessName: name.slice(0, 140),
        category,
        address: formatAddress(tags),
        city: location.trim(),
        phone: phone.slice(0, 40),
        email: email.slice(0, 140),
        websiteUrl: websiteUrl.slice(0, 300),
        hasWebsite,
        rating: null,
        reviewCount: null,
        googleMapsUrl,
        priorityScore: computeLeadScore({
          hasWebsite,
          websiteUrl,
          phone,
          email,
          rating: null,
          reviewCount: null,
        }),
      };
    })
    .filter(Boolean);
}

async function runOverpass(overpassQuery) {
  const ovRes = await fetch('https://overpass-api.de/api/interpreter', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/x-www-form-urlencoded;charset=UTF-8',
      'User-Agent': USER_AGENT,
    },
    body: `data=${encodeURIComponent(overpassQuery)}`,
    signal: AbortSignal.timeout(30000),
  });
  if (!ovRes.ok) {
    const err = new Error(
      `OpenStreetMap Overpass API returned HTTP ${ovRes.status}. Wait a few seconds and retry.`,
    );
    err.status = 502;
    throw err;
  }
  const ovJson = await ovRes.json().catch(() => ({}));
  return Array.isArray(ovJson?.elements) ? ovJson.elements : [];
}

/**
 * 100% free public business discovery using OpenStreetMap (Nominatim + Overpass API).
 * Filters strictly to the chosen categories and prioritizes businesses with real contact tags.
 */
export async function searchFreeOpenStreetMap({
  query,
  location,
  maxResults = 100,
  onlyNoWebsite = false,
  contactOnly = false,
}) {
  const geoUrl = `https://nominatim.openstreetmap.org/search?q=${encodeURIComponent(location.trim())}&format=json&limit=1`;
  const geoRes = await fetch(geoUrl, {
    headers: { 'User-Agent': USER_AGENT, Accept: 'application/json' },
    signal: AbortSignal.timeout(12000),
  });
  if (!geoRes.ok) {
    const err = new Error(
      `OpenStreetMap geocoder returned HTTP ${geoRes.status}. Try again shortly.`,
    );
    err.status = 502;
    throw err;
  }

  const geoJson = await geoRes.json().catch(() => []);
  if (!Array.isArray(geoJson) || geoJson.length === 0) {
    const err = new Error(
      `Could not locate "${location}" on OpenStreetMap. Try a city name like "Chennai" or "Bengaluru".`,
    );
    err.status = 404;
    throw err;
  }

  const { boundingbox } = geoJson[0];
  let south = Number(boundingbox[0]);
  let north = Number(boundingbox[1]);
  let west = Number(boundingbox[2]);
  let east = Number(boundingbox[3]);

  // Wider bounding box (up to 0.35 deg ~38km) so we find plenty of phone-verified shops
  const maxSpan = 0.35;
  if (north - south > maxSpan) {
    const mid = (south + north) / 2;
    south = mid - maxSpan / 2;
    north = mid + maxSpan / 2;
  }
  if (east - west > maxSpan) {
    const mid = (west + east) / 2;
    west = mid - maxSpan / 2;
    east = mid + maxSpan / 2;
  }

  const bbox = `${south.toFixed(5)},${west.toFixed(5)},${north.toFixed(5)},${east.toFixed(5)}`;
  const { categories, filters } = buildOverpassFilters(query);
  const contactKeys = ['phone', 'contact:phone', 'contact:mobile', 'contact:whatsapp', 'email', 'contact:email'];
  const limit = Math.min(MAX_RESULTS_CAP, Math.max(1, Number(maxResults) || MAX_RESULTS_CAP));

  // Stage 1: Fetch ONLY businesses that already have a real phone / mobile / WhatsApp / email tag!
  const withContactParts = filters
    .flatMap((f) =>
      contactKeys.flatMap((ck) => [
        `node${f}["name"]["${ck}"](${bbox});`,
        `way${f}["name"]["${ck}"](${bbox});`,
      ]),
    )
    .join('\n  ');

  const contactQuery = `[out:json][timeout:28];
(
  ${withContactParts}
);
out center ${OVERPASS_FETCH_CAP};`;

  let elements = [];
  try {
    elements = await runOverpass(contactQuery);
  } catch {
    elements = [];
  }

  let mapped = mapElements(elements, query, location, categories);
  const seen = new Set(mapped.map((m) => m.googlePlaceId));
  let filtered = onlyNoWebsite ? mapped.filter((l) => !l.hasWebsite) : mapped;
  if (contactOnly) filtered = filtered.filter((l) => Boolean(l.phone));

  // Stage 2: Only if fewer than limit contact-verified leads exist, top up with other shops
  // in the SAME chosen categories (skipped when the owner asked for phone-verified leads only).
  if (!contactOnly && filtered.length < limit) {
    const broadParts = filters
      .flatMap((f) => [`node${f}["name"](${bbox});`, `way${f}["name"](${bbox});`])
      .join('\n  ');
    const broadQuery = `[out:json][timeout:25];
(
  ${broadParts}
);
out center ${OVERPASS_FETCH_CAP};`;
    try {
      const more = mapElements(await runOverpass(broadQuery), query, location, categories);
      for (const item of more) {
        if (seen.has(item.googlePlaceId)) continue;
        seen.add(item.googlePlaceId);
        if (onlyNoWebsite && item.hasWebsite) continue;
        filtered.push(item);
      }
    } catch {
      // keep stage 1 results
    }
  }

  // Strictly sort: has phone/email FIRST, missing website FIRST, highest score FIRST, then A-Z.
  filtered.sort((a, b) => {
    const aHasContact = a.phone || a.email ? 1 : 0;
    const bHasContact = b.phone || b.email ? 1 : 0;
    if (bHasContact !== aHasContact) return bHasContact - aHasContact;
    if (a.hasWebsite !== b.hasWebsite) return a.hasWebsite ? 1 : -1;
    if (b.priorityScore !== a.priorityScore) return b.priorityScore - a.priorityScore;
    return String(a.businessName).localeCompare(String(b.businessName), undefined, {
      sensitivity: 'base',
    });
  });

  return filtered.slice(0, limit);
}

/**
 * One-request free bulk contact sweep for a category + city scope.
 * Used by "Get All Contacts" to top up existing leads with any phone/email/website
 * tags mapped in OpenStreetMap, without hammering Nominatim per lead.
 */
export async function fetchOsmContactsForScope({ query, location }) {
  const city = String(location || '').trim();
  if (!city) return [];
  try {
    const geoRes = await fetch(
      `https://nominatim.openstreetmap.org/search?q=${encodeURIComponent(city)}&format=json&limit=1`,
      {
        headers: { 'User-Agent': USER_AGENT, Accept: 'application/json' },
        signal: AbortSignal.timeout(12000),
      },
    );
    if (!geoRes.ok) return [];
    const geoJson = await geoRes.json().catch(() => []);
    if (!Array.isArray(geoJson) || geoJson.length === 0) return [];

    const [s0, n0, w0, e0] = geoJson[0].boundingbox.map(Number);
    let south = s0;
    let north = n0;
    let west = w0;
    let east = e0;
    const maxSpan = 0.35;
    if (north - south > maxSpan) {
      const mid = (south + north) / 2;
      south = mid - maxSpan / 2;
      north = mid + maxSpan / 2;
    }
    if (east - west > maxSpan) {
      const mid = (west + east) / 2;
      west = mid - maxSpan / 2;
      east = mid + maxSpan / 2;
    }
    const bbox = `${south.toFixed(5)},${west.toFixed(5)},${north.toFixed(5)},${east.toFixed(5)}`;
    const { categories, filters } = buildOverpassFilters(query);
    const parts = filters
      .flatMap((f) => [`node${f}["name"](${bbox});`, `way${f}["name"](${bbox});`])
      .join('\n  ');
    const overpassQuery = `[out:json][timeout:25];
(
  ${parts}
);
out center ${OVERPASS_FETCH_CAP};`;
    const elements = await runOverpass(overpassQuery);
    return mapElements(elements, query, city, categories);
  } catch {
    return [];
  }
}
