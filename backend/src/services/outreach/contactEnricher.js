import { computeLeadScore, parseIndianPhone } from './leadScorer.js';

const USER_AGENT = 'LokIndustriesClientHub/1.0 (public contact lookup)';
const FETCH_TIMEOUT_MS = 6000;

const JUNK_EMAIL_DOMAIN =
  /example\.|sentry\.|wixpress\.|wix\.|squarespace\.|cloudflare\.|googleapis\.|w3\.org|schema\.org|wordpress\.|gravatar\.|placeholder\.|yourdomain\./i;
const JUNK_EMAIL_EXT = /\.(png|jpg|jpeg|gif|svg|webp|css|js|woff|woff2|ttf|ico)$/i;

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

async function fetchHtml(startUrl) {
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
      const text = await res.text();
      return text.slice(0, 250000);
    } catch {
      return '';
    }
  }
  return '';
}

async function lookupOsmExtratags(businessName, city) {
  const q = [businessName, city].filter(Boolean).join(' ');
  if (!q) return { phone: '', email: '' };
  try {
    const url = `https://nominatim.openstreetmap.org/search?q=${encodeURIComponent(q)}&format=json&limit=1&extratags=1`;
    const res = await fetch(url, {
      headers: { 'User-Agent': USER_AGENT, Accept: 'application/json' },
      signal: AbortSignal.timeout(7000),
    });
    if (!res.ok) return { phone: '', email: '' };
    const data = await res.json().catch(() => []);
    const tags = data?.[0]?.extratags || {};
    const phone =
      tags['contact:whatsapp'] ||
      tags['contact:mobile'] ||
      tags.mobile ||
      tags['contact:phone'] ||
      tags.phone ||
      '';
    const email = tags['contact:email'] || tags.email || '';
    return { phone: String(phone).trim(), email: String(email).trim().toLowerCase() };
  } catch {
    return { phone: '', email: '' };
  }
}

/**
 * Attempts to automatically discover publicly listed email & mobile/WhatsApp
 * details for a Lead without inventing any data or overwriting user entries.
 */
export async function enrichLeadContacts(lead) {
  let foundEmail = '';
  let foundPhone = '';
  const sources = [];

  // 1. Public website homepage + /contact page crawl (SSRF-protected)
  if (lead.websiteUrl && isSafePublicUrl(lead.websiteUrl)) {
    const homeHtml = await fetchHtml(lead.websiteUrl);
    if (homeHtml) {
      const homeContacts = extractContactsFromHtml(homeHtml);
      if (homeContacts.emails[0]) {
        foundEmail = homeContacts.emails[0];
        sources.push('website');
      }
      if (homeContacts.phones[0]) {
        foundPhone = homeContacts.phones[0];
        if (!sources.includes('website')) sources.push('website');
      }

      // If still missing email or phone, check common contact page paths
      if (!foundEmail || !foundPhone) {
        const origin = new URL(lead.websiteUrl).origin;
        for (const sub of ['/contact', '/contact-us', '/about']) {
          if (foundEmail && foundPhone) break;
          const subHtml = await fetchHtml(`${origin}${sub}`);
          if (!subHtml) continue;
          const subContacts = extractContactsFromHtml(subHtml);
          if (!foundEmail && subContacts.emails[0]) {
            foundEmail = subContacts.emails[0];
            if (!sources.includes('contact-page')) sources.push('contact-page');
          }
          if (!foundPhone && subContacts.phones[0]) {
            foundPhone = subContacts.phones[0];
            if (!sources.includes('contact-page')) sources.push('contact-page');
          }
        }
      }
    }
  }

  // 2. Fallback: OpenStreetMap Nominatim extratags lookup (works even for NO-SITE shops!)
  if ((!lead.email && !foundEmail) || (!lead.phone && !foundPhone)) {
    const osm = await lookupOsmExtratags(lead.businessName, lead.city);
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

  const nextEmail = lead.email || foundEmail;
  const nextPhone = lead.phone || foundPhone;
  const changed =
    (!lead.email && Boolean(foundEmail)) || (!lead.phone && Boolean(foundPhone));

  const priorityScore = computeLeadScore({
    hasWebsite: lead.hasWebsite,
    websiteUrl: lead.websiteUrl,
    phone: nextPhone,
    email: nextEmail,
    rating: lead.rating,
    reviewCount: lead.reviewCount,
  });

  return {
    email: nextEmail,
    phone: nextPhone,
    foundEmail: !lead.email ? foundEmail : '',
    foundPhone: !lead.phone ? foundPhone : '',
    changed,
    sources,
    priorityScore,
  };
}
