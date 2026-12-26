import { computeLeadScore, normalizeIndianPhone, normalizeWebsiteUrl } from './leadScorer.js';

const USER_AGENT = 'LokIndustriesClientHub/1.0 (local-first personal lead finder)';

const NICHE_TAGS = [
  { match: /dentist|dental/i, filters: ['["amenity"="dentist"]'] },
  { match: /clinic|doctor|hospital|medical/i, filters: ['["amenity"="clinic"]', '["amenity"="doctors"]'] },
  { match: /salon|hair|barber|beauty|spa/i, filters: ['["shop"="hairdresser"]', '["shop"="beauty"]'] },
  { match: /gym|fitness|yoga/i, filters: ['["leisure"="fitness_centre"]', '["sport"="fitness"]'] },
  { match: /restaurant|food|diner|biryani|pizza/i, filters: ['["amenity"="restaurant"]'] },
  { match: /cafe|coffee/i, filters: ['["amenity"="cafe"]'] },
  { match: /bakery|cake/i, filters: ['["shop"="bakery"]'] },
  { match: /hotel|resort|lodge/i, filters: ['["tourism"="hotel"]'] },
  { match: /pharmacy|chemist/i, filters: ['["amenity"="pharmacy"]'] },
  { match: /plumber|plumbing|electrician|hardware/i, filters: ['["craft"="plumber"]', '["craft"="electrician"]', '["shop"="hardware"]'] },
  { match: /auto|car|garage|mechanic|detail/i, filters: ['["shop"="car_repair"]', '["amenity"="car_wash"]'] },
  { match: /real\s*estate|property|broker/i, filters: ['["office"="estate_agent"]'] },
  { match: /lawyer|legal|advocate/i, filters: ['["office"="lawyer"]'] },
  { match: /accountant|tax|ca\b/i, filters: ['["office"="accountant"]'] },
  { match: /jewel/i, filters: ['["shop"="jewelry"]'] },
  { match: /cloth|boutique|fashion|apparel/i, filters: ['["shop"="clothes"]'] },
  { match: /mobile|electronics|phone|computer/i, filters: ['["shop"="mobile_phone"]', '["shop"="electronics"]', '["shop"="computer"]'] },
  { match: /school|tuition|academy|coaching/i, filters: ['["amenity"="school"]', '["amenity"="college"]'] },
];

function buildOverpassFilters(query) {
  for (const entry of NICHE_TAGS) {
    if (entry.match.test(query)) return entry.filters;
  }
  const safe = query.replace(/[^a-zA-Z0-9\s-]/g, '').trim();
  if (!safe) return ['["shop"]', '["amenity"="restaurant"]'];
  return [`["name"~"${safe}",i]["shop"]`, `["name"~"${safe}",i]["amenity"]`];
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

function mapElements(elements, query, location) {
  return elements
    .map((el) => {
      const tags = el.tags || {};
      const name = (tags.name || '').trim();
      if (!name) return null;

      const rawSite = tags.website || tags['contact:website'] || tags.url || '';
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
          ? `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(`${name} ${location}`)}`
          : '';

      return {
        googlePlaceId: `osm:${el.type}/${el.id}`,
        businessName: name.slice(0, 140),
        category: (
          tags.amenity ||
          tags.shop ||
          tags.craft ||
          tags.office ||
          tags.leisure ||
          query
        ).replace(/_/g, ' '),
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
    signal: AbortSignal.timeout(24000),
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
 * Prioritizes businesses that ACTUALLY have a phone / mobile / WhatsApp / email tag listed!
 */
export async function searchFreeOpenStreetMap({
  query,
  location,
  maxResults = 20,
  onlyNoWebsite = false,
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
  const filters = buildOverpassFilters(query);
  const contactKeys = ['phone', 'contact:phone', 'contact:mobile', 'contact:whatsapp', 'email', 'contact:email'];

  // Stage 1: Fetch ONLY businesses that already have a real phone / mobile / WhatsApp / email tag!
  const withContactParts = filters
    .flatMap((f) =>
      contactKeys.flatMap((ck) => [
        `node${f}["name"]["${ck}"](${bbox});`,
        `way${f}["name"]["${ck}"](${bbox});`,
      ]),
    )
    .join('\n  ');

  const contactQuery = `[out:json][timeout:22];
(
  ${withContactParts}
);
out center 120;`;

  let elements = [];
  try {
    elements = await runOverpass(contactQuery);
  } catch {
    elements = [];
  }

  let mapped = mapElements(elements, query, location);
  const seen = new Set(mapped.map((m) => m.googlePlaceId));
  let filtered = onlyNoWebsite ? mapped.filter((l) => !l.hasWebsite) : mapped;

  const limit = Math.min(20, Math.max(1, Number(maxResults) || 20));

  // Stage 2: Only if fewer than limit phone-verified leads exist, top up with other local shops
  if (filtered.length < limit) {
    const broadParts = filters
      .flatMap((f) => [`node${f}["name"](${bbox});`, `way${f}["name"](${bbox});`])
      .join('\n  ');
    const broadQuery = `[out:json][timeout:20];
(
  ${broadParts}
);
out center 80;`;
    try {
      const more = mapElements(await runOverpass(broadQuery), query, location);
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

  // Strictly sort: has phone/email FIRST, missing website FIRST, highest score FIRST
  filtered.sort((a, b) => {
    const aHasContact = a.phone || a.email ? 1 : 0;
    const bHasContact = b.phone || b.email ? 1 : 0;
    if (bHasContact !== aHasContact) return bHasContact - aHasContact;
    return b.priorityScore - a.priorityScore;
  });

  return filtered.slice(0, limit);
}
