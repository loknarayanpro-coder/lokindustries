import {
  computeLeadScore,
  normalizeIndianPhone,
  normalizeWebsiteUrl,
  parseIndianPhone,
} from './leadScorer.js';

const USER_AGENT = 'LokIndustriesClientHub/1.0 (public contact lookup)';
const FETCH_TIMEOUT_MS = 6000;

const JUNK_EMAIL_DOMAIN =
  /example\.|sentry\.|wixpress\.|wix\.|squarespace\.|cloudflare\.|googleapis\.|w3\.org|schema\.org|wordpress\.|gravatar\.|placeholder\.|yourdomain\./i;
const JUNK_EMAIL_EXT = /\.(png|jpg|jpeg|gif|svg|webp|css|js|woff|woff2|ttf|ico)$/i;
const SPAM_PAGE_PATTERN =
  /parimatch|aviator|online casino|casino royale|betting bonus|slot machine|gambling involves risk|crash game|betting strategies/i;
const NAME_STOP_WORDS = new Set(['the', 'and', 'of', 'for', 'a', 'an', 'dr', 'pvt', 'ltd', 'llp', 'co']);

/**
 * Normalizes business names for safe cross-source matching (OSM / Google Places).
 */
export function normalizeBusinessName(raw) {
  return String(raw || '')
    .toLowerCase()
    .replace(/&/g, ' and ')
    .replace(/[^a-z0-9\s]/g, ' ')
    .split(/\s+/)
    .filter((token) => token && !NAME_STOP_WORDS.has(token))
    .join(' ');
}

/**
 * Returns true only when two names refer to the same business closely enough to
 * safely copy contact details between them. Prevents attaching a phone number
 * from another branch or a similarly named business (e.g. "Yalamuri Wines"
 * must never be used for "Yalamuri Bar And Restaurant").
 */
export function businessNamesMatch(a, b, { closeCoordinates = false } = {}) {
  const normA = normalizeBusinessName(a);
  const normB = normalizeBusinessName(b);
  if (!normA || !normB) return false;
  if (normA === normB) return true;
  const setA = new Set(normA.split(' '));
  const setB = new Set(normB.split(' '));
  const shared = [...setA].filter((token) => setB.has(token)).length;
  const union = new Set([...setA, ...setB]).size;
  if (union > 0 && shared / union >= 0.85) return true;
  // Same exact coordinates are strong proof it's the same shop even if one
  // listing adds a generic suffix like "Gym" or "Studio".
  if (closeCoordinates && shared >= 2 && (normA.includes(normB) || normB.includes(normA))) {
    return true;
  }
  return false;
}

export function extractCoordsFromUrl(rawUrl = '') {
  const str = String(rawUrl || '');
  const placeMatch = str.match(/!3d(-?\d+\.\d+)!4d(-?\d+\.\d+)/);
  if (placeMatch) return { lat: Number(placeMatch[1]), lon: Number(placeMatch[2]) };
  const atMatch = str.match(/@(-?\d+\.\d+),(-?\d+\.\d+)/);
  if (atMatch) return { lat: Number(atMatch[1]), lon: Number(atMatch[2]) };
  const queryMatch = str.match(/[?&]query=(-?\d+\.\d+)(?:%2C|,)(-?\d+\.\d+)/i);
  if (queryMatch) return { lat: Number(queryMatch[1]), lon: Number(queryMatch[2]) };
  return null;
}

export function distanceKm(a, b) {
  const rad = Math.PI / 180;
  const dLat = (b.lat - a.lat) * rad;
  const dLon = (b.lon - a.lon) * rad;
  const h =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(a.lat * rad) * Math.cos(b.lat * rad) * Math.sin(dLon / 2) ** 2;
  return 6371 * 2 * Math.atan2(Math.sqrt(h), Math.sqrt(1 - h));
}

/**
 * Blocks SSRF attempts by allowing only public http(s) URLs with no private IPs or credentials.
 */
function isSafePublicUrl(rawUrl) {
  try {
    const u = new URL(rawUrl);
    if (!['http:', 'https:'].includes(u.protocol)) return false;
    if (u.username || u.password) return false;
    const h = u.hostname.toLowerCase().replace(/^\[|\]$/g, '');
    if (
      h === 'localhost' ||
      h.endsWith('.local') ||
      h.endsWith('.internal') ||
      h === '0.0.0.0' ||
      h === '::' ||
      h === '::1' ||
      /^::ffff:(127\.|10\.|192\.168\.|169\.254\.|172\.(1[6-9]|2\d|3[0-1])\.|0\.)/.test(h) ||
      /^(fc|fd|fe8|fe9|fea|feb)/i.test(h) ||
      /^127\./.test(h) ||
      /^0\./.test(h) ||
      /^10\./.test(h) ||
      /^192\.168\./.test(h) ||
      /^169\.254\./.test(h) ||
      /^172\.(1[6-9]|2\d|3[0-1])\./.test(h) ||
      /^\d+$/.test(h) ||
      /^0x[0-9a-f]+$/i.test(h)
    ) {
      return false;
    }
    return true;
  } catch {
    return false;
  }
}

export function extractContactsFromHtml(html = '') {
  const emails = new Set();
  const phones = new Set();

  // 1. mailto: links (highest confidence)
  for (const m of html.matchAll(/mailto:([^"'?\s>]+)/gi)) {
    const e = decodeURIComponent(m[1] || '').trim().toLowerCase();
    if (isValidEmail(e)) emails.add(e);
  }

  // 2. Visible text emails
  const stripped = html
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<[^>]+>/g, ' ');

  for (const m of stripped.matchAll(/[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,12}/g)) {
    const e = m[0].trim().toLowerCase();
    if (isValidEmail(e)) emails.add(e);
  }

  // 3. WhatsApp wa.me links (often the owner's direct mobile!)
  for (const m of html.matchAll(/(?:wa\.me|api\.whatsapp\.com\/send\?phone=)\/?\+?(\d{10,15})/gi)) {
    const normalized = normalizePhone(`+${m[1]}`);
    if (normalized) phones.add(normalized);
  }

  // 4. tel: links (high confidence)
  for (const m of html.matchAll(/tel:([+\d\s().-]{7,22})/gi)) {
    const normalized = normalizePhone(m[1]);
    if (normalized) phones.add(normalized);
  }

  // 5. Indian (+91 / 10-digit mobile starting 6-9) & international phone numbers in visible text
  for (const m of stripped.matchAll(/(?:\+?\d{1,3}[\s.-]?)?(?:\(?\d{2,5}\)?[\s.-]?)?\d{3,5}[\s.-]?\d{4,6}/g)) {
    const raw = m[0];
    const digits = raw.replace(/\D/g, '');
    if (digits.length >= 10 && digits.length <= 13 && !/^0+$/.test(digits)) {
      // Avoid obvious dates/years/prices
      if (/^(19|20)\d{2}/.test(digits) && digits.length === 10) continue;
      if (/\+/.test(raw) || /^[6-9]\d{9}$/.test(digits) || /^91[6-9]\d{9}$/.test(digits)) {
        const normalized = normalizePhone(raw);
        if (normalized) phones.add(normalized);
      }
    }
  }

  return {
    emails: [...emails].slice(0, 5),
    phones: [...phones].slice(0, 5),
  };
}

function isValidEmail(email) {
  if (!email || email.length < 6 || email.length > 100) return false;
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return false;
  if (JUNK_EMAIL_EXT.test(email)) return false;
  if (JUNK_EMAIL_DOMAIN.test(email)) return false;
  return true;
}

function normalizePhone(raw) {
  const parsed = parseIndianPhone(raw);
  return parsed.isValid ? parsed.formatted : null;
}

async function fetchHtml(startUrl, { businessName = '', requireNameMatch = false } = {}) {
  let currentUrl = startUrl;
  for (let hop = 0; hop < 3; hop += 1) {
    if (!isSafePublicUrl(currentUrl)) return '';
    try {
      const res = await fetch(currentUrl, {
        headers: { 'User-Agent': USER_AGENT, Accept: 'text/html' },
        redirect: 'manual',
        signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
      });
      if (res.status >= 300 && res.status < 400) {
        const loc = res.headers.get('location');
        if (!loc) return '';
        currentUrl = new URL(loc, currentUrl).toString();
        continue;
      }
      if (!res.ok) return '';
      const ct = res.headers.get('content-type') || '';
      if (!ct.includes('text/html')) return '';
      const text = (await res.text()).slice(0, 250000);
      // Expired business domains are frequently repurposed for gambling/affiliate spam.
      // Never scrape contact numbers from those pages or from unrelated websites.
      if ((text.match(SPAM_PAGE_PATTERN) || []).length >= 2) return '';
      if (requireNameMatch && businessName) {
        const title = text.match(/<title[^>]*>([\s\S]*?)<\/title>/i)?.[1] || '';
        const normTitle = normalizeBusinessName(title);
        const nameTokens = normalizeBusinessName(businessName).split(' ').filter((t) => t.length >= 3);
        if (normTitle && nameTokens.length && !nameTokens.some((t) => normTitle.includes(t))) {
          return '';
        }
      }
      return text;
    } catch {
      return '';
    }
  }
  return '';
}

async function lookupOsmExtratags(lead) {
  const q = [lead.businessName, lead.city].filter(Boolean).join(' ');
  if (!q) return { phone: '', email: '' };
  try {
    const url = `https://nominatim.openstreetmap.org/search?q=${encodeURIComponent(q)}&format=json&limit=8&extratags=1`;
    const res = await fetch(url, {
      headers: { 'User-Agent': USER_AGENT, Accept: 'application/json' },
      signal: AbortSignal.timeout(7000),
    });
    if (!res.ok) return { phone: '', email: '' };
    const candidates = await res.json().catch(() => []);
    if (!Array.isArray(candidates)) return { phone: '', email: '' };
    const leadCoords = extractCoordsFromUrl(lead.googleMapsUrl);

    for (const candidate of candidates) {
      const candidateName =
        candidate.name || String(candidate.display_name || '').split(',')[0].trim();
      const lat = Number(candidate.lat);
      const lon = Number(candidate.lon);
      const hasCoords =
        leadCoords && Number.isFinite(lat) && Number.isFinite(lon);
      const km = hasCoords ? distanceKm(leadCoords, { lat, lon }) : null;
      if (km != null && km > 2) continue;
      if (!businessNamesMatch(lead.businessName, candidateName, {
        closeCoordinates: km != null && km <= 0.15,
      })) {
        continue;
      }
      const tags = candidate.extratags || {};
      const phone = String(
        tags['contact:whatsapp'] ||
          tags['contact:mobile'] ||
          tags.mobile ||
          tags['contact:phone'] ||
          tags.phone ||
          '',
      ).trim();
      const email = String(tags['contact:email'] || tags.email || '')
        .trim()
        .toLowerCase();
      if (phone || email) return { phone, email };
    }
    return { phone: '', email: '' };
  } catch {
    return { phone: '', email: '' };
  }
}

const GOOGLE_PLACES_SEARCH_URL = 'https://places.googleapis.com/v1/places:searchText';

/**
 * Last-resort fallback via the owner's configured official Google Places API key.
 * Only accepts a phone when the returned place name (and city/coordinates, when
 * available) confidently match the lead, so numbers are never mixed up.
 */
export async function lookupGooglePlacesContact(lead, apiKey) {
  if (!apiKey || !apiKey.trim() || !lead.businessName) return { phone: '', websiteUrl: '' };
  try {
    const textQuery = [lead.businessName, lead.city].filter(Boolean).join(' ');
    const res = await fetch(GOOGLE_PLACES_SEARCH_URL, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Goog-Api-Key': apiKey.trim(),
        'X-Goog-FieldMask':
          'places.displayName,places.formattedAddress,places.location,places.nationalPhoneNumber,places.internationalPhoneNumber,places.websiteUri,places.googleMapsUri',
      },
      body: JSON.stringify({ textQuery, maxResultCount: 10, languageCode: 'en' }),
      signal: AbortSignal.timeout(4500),
    });
    if (!res.ok) return { phone: '', websiteUrl: '' };
    const data = await res.json().catch(() => ({}));
    const places = Array.isArray(data?.places) ? data.places : [];
    const leadCoords = extractCoordsFromUrl(lead.googleMapsUrl);
    const cityNorm = normalizeBusinessName(lead.city);
    let bestWebsite = '';
    let bestDistance = Infinity;

    for (const place of places) {
      const placeName = place.displayName?.text || '';
      const placeCoords =
        place.location?.latitude != null && place.location?.longitude != null
          ? { lat: Number(place.location.latitude), lon: Number(place.location.longitude) }
          : extractCoordsFromUrl(place.googleMapsUri || '');
      const km =
        leadCoords && placeCoords && Number.isFinite(placeCoords.lat)
          ? distanceKm(leadCoords, placeCoords)
          : null;
      if (km != null && km > 2) continue;
      if (!businessNamesMatch(lead.businessName, placeName, {
        closeCoordinates: km != null && km <= 0.15,
      })) {
        continue;
      }
      const addressNorm = normalizeBusinessName(place.formattedAddress || '');
      // City text is only required when we have no coordinates to confirm the location.
      if (km == null && cityNorm && !addressNorm.includes(cityNorm)) continue;
      const rawPhone = place.internationalPhoneNumber || place.nationalPhoneNumber || '';
      const phone = normalizeIndianPhone(rawPhone);
      const websiteUrl = normalizeWebsiteUrl(place.websiteUri || '');
      // Prefer a verified phone over a website-only match; keep the closest website as fallback.
      if (phone) return { phone, websiteUrl };
      if (websiteUrl && (km ?? Infinity) < bestDistance) {
        bestDistance = km ?? Infinity;
        bestWebsite = websiteUrl;
      }
    }
    return { phone: '', websiteUrl: bestWebsite };
  } catch {
    return { phone: '', websiteUrl: '' };
  }
}

/** Crawls a business's own website (home + contact pages) for email/phone. */
export async function lookupWebsiteContacts(lead) {
  if (!lead.websiteUrl || !isSafePublicUrl(lead.websiteUrl)) {
    return { email: '', phone: '' };
  }
  let email = '';
  let phone = '';
  const homeHtml = await fetchHtml(lead.websiteUrl, {
    businessName: lead.businessName,
    requireNameMatch: true,
  });
  if (homeHtml) {
    const found = extractContactsFromHtml(homeHtml);
    email = found.emails[0] || '';
    phone = found.phones[0] || '';
    if (!email || !phone) {
      const origin = new URL(lead.websiteUrl).origin;
      for (const sub of ['/contact', '/contact-us', '/about']) {
        if (email && phone) break;
        const subHtml = await fetchHtml(`${origin}${sub}`);
        if (!subHtml) continue;
        const subFound = extractContactsFromHtml(subHtml);
        if (!email) email = subFound.emails[0] || '';
        if (!phone) phone = subFound.phones[0] || '';
      }
    }
  }
  return { email, phone };
}

/** Matches a bulk Overpass contact list back to saved leads without mixing shops. */
export function matchOsmContactsToLeads(leads, osmResults) {
  const contacts = new Map();
  for (const lead of leads) {
    const leadCoords = extractCoordsFromUrl(lead.googleMapsUrl);
    const leadCity = normalizeBusinessName(lead.city);
    for (const item of osmResults) {
      if (lead.googlePlaceId && lead.googlePlaceId === item.googlePlaceId) {
        contacts.set(lead.id, item);
        break;
      }
      if (!item.phone && !item.email && !item.websiteUrl) continue;
      const itemCoords = extractCoordsFromUrl(item.googleMapsUrl);
      const km =
        leadCoords && itemCoords ? distanceKm(leadCoords, itemCoords) : null;
      if (km != null && km > 0.25) continue;
      if (
        !businessNamesMatch(lead.businessName, item.businessName, {
          closeCoordinates: km != null && km <= 0.15,
        })
      ) {
        continue;
      }
      if (km == null && leadCity) {
        const itemCity = normalizeBusinessName(item.city);
        if (itemCity && itemCity !== leadCity) continue;
      }
      contacts.set(lead.id, item);
      break;
    }
  }
  return contacts;
}

/**
 * Attempts to automatically discover publicly listed email & mobile/WhatsApp
 * details for a Lead without inventing any data or overwriting user entries.
 */
export async function enrichLeadContacts(lead, { googlePlacesKey = '' } = {}) {
  let foundEmail = '';
  let foundPhone = '';
  let foundWebsite = '';
  const sources = [];

  // 1. Public website homepage + /contact page crawl (SSRF-protected)
  const site = await lookupWebsiteContacts(lead);
  if (site.email) {
    foundEmail = site.email;
    sources.push('website');
  }
  if (site.phone) {
    foundPhone = site.phone;
    if (!sources.includes('website')) sources.push('website');
  }

  // 2. Fallback: OpenStreetMap Nominatim extratags lookup (works even for NO-SITE shops!)
  if ((!lead.email && !foundEmail) || (!lead.phone && !foundPhone)) {
    const osm = await lookupOsmExtratags(lead);
    if (!lead.email && !foundEmail && osm.email && isValidEmail(osm.email)) {
      foundEmail = osm.email;
      sources.push('openstreetmap');
    }
    if (!lead.phone && !foundPhone && osm.phone) {
      const normalized = normalizePhone(osm.phone.split(/[;,]/)[0]);
      if (normalized) {
        foundPhone = normalized;
        if (!sources.includes('openstreetmap')) sources.push('openstreetmap');
      }
    }
  }

  // 3. Official Google Places fallback (only when the owner configured a key)
  if (googlePlacesKey && (!lead.phone && !foundPhone || !lead.websiteUrl && !foundWebsite)) {
    const google = await lookupGooglePlacesContact(lead, googlePlacesKey);
    if (google.phone && !lead.phone && !foundPhone) {
      foundPhone = google.phone;
      if (!sources.includes('google-places')) sources.push('google-places');
    }
    if (google.websiteUrl && !lead.websiteUrl && !foundWebsite) {
      foundWebsite = google.websiteUrl;
      if (!sources.includes('google-places')) sources.push('google-places');
    }
  }

  const nextEmail = lead.email || foundEmail;
  const nextPhone = lead.phone || foundPhone;
  const nextWebsite = lead.websiteUrl || foundWebsite;
  const changed =
    (!lead.email && Boolean(foundEmail)) ||
    (!lead.phone && Boolean(foundPhone)) ||
    (!lead.websiteUrl && Boolean(foundWebsite));

  const priorityScore = computeLeadScore({
    hasWebsite: Boolean(nextWebsite),
    websiteUrl: nextWebsite,
    phone: nextPhone,
    email: nextEmail,
    rating: lead.rating,
    reviewCount: lead.reviewCount,
  });

  return {
    email: nextEmail,
    phone: nextPhone,
    websiteUrl: nextWebsite,
    foundEmail: !lead.email ? foundEmail : '',
    foundPhone: !lead.phone ? foundPhone : '',
    foundWebsite: !lead.websiteUrl ? foundWebsite : '',
    changed,
    sources,
    priorityScore,
  };
}
