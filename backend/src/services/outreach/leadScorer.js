/**
 * Computes a 0-100 lead priority score for website-building outreach.
 * Businesses without an existing website with solid reviews and direct contact details score highest.
 */
export function computeLeadScore({ hasWebsite, websiteUrl, phone, email, rating, reviewCount }) {
  let score = 0;

  const hasSite = Boolean(hasWebsite || (websiteUrl && websiteUrl.trim()));
  if (!hasSite) score += 45;
  else score += 10;

  if (email && email.trim()) score += 20;
  if (phone && phone.trim()) score += 15;

  if (typeof rating === 'number' && rating >= 4.0) score += 10;
  else if (typeof rating === 'number' && rating >= 3.5) score += 5;

  if (typeof reviewCount === 'number' && reviewCount >= 25) score += 10;
  else if (typeof reviewCount === 'number' && reviewCount >= 5) score += 5;

  return Math.max(0, Math.min(100, score));
}

export function normalizeWebsiteUrl(raw) {
  const val = (raw || '').trim();
  if (!val) return '';
  if (/^https?:\/\//i.test(val)) return val;
  return `https://${val}`;
}

// Major Indian STD landline prefixes (leading 0 dropped) so landlines like 080-2528-1309
// are NOT misclassified as mobile numbers starting with 6-9.
const INDIAN_STD_2DIGIT = /^(11|22|33|40|44|20|79|80)/;
const INDIAN_STD_3DIGIT = /^(120|124|141|172|261|265|361|413|422|431|452|471|484|512|522|612|674|712|731|755|821|824|831|891)/;

/**
 * Normalizes Indian mobile & landline numbers (plus preserves international numbers).
 * - Bare 10-digit mobile (starts 6-9) -> "+91 XXXXX XXXXX" (isMobile: true)
 * - Leading 0 or 0091 or 91 or +91   -> "+91 XXXXX XXXXX"
 * - Indian STD landline (e.g. 080/044/022) -> "+91 80 XXXX XXXX" (isMobile: false)
 */
export function parseIndianPhone(raw) {
  const str = String(raw || '').trim();
  if (!str) return { formatted: '', e164: '', whatsappNumber: null, isMobile: false, isValid: false };

  let digits = str.replace(/\D/g, '');
  if (!digits) return { formatted: '', e164: '', whatsappNumber: null, isMobile: false, isValid: false };

  // Strip international exit prefix 00
  if (digits.startsWith('00')) digits = digits.slice(2);

  // Check Indian STD landlines FIRST when prefixed with trunk 0 (11 digits)
  if (digits.length === 11 && digits.startsWith('0')) {
    const rest = digits.slice(1);
    if (INDIAN_STD_2DIGIT.test(rest)) {
      return {
        formatted: `+91 ${rest.slice(0, 2)} ${rest.slice(2, 6)} ${rest.slice(6)}`,
        e164: `+91${rest}`,
        whatsappNumber: null,
        isMobile: false,
        isValid: true,
      };
    }
    if (INDIAN_STD_3DIGIT.test(rest)) {
      return {
        formatted: `+91 ${rest.slice(0, 3)} ${rest.slice(3, 6)} ${rest.slice(6)}`,
        e164: `+91${rest}`,
        whatsappNumber: null,
        isMobile: false,
        isValid: true,
      };
    }
    // Otherwise check if 0 + 10-digit mobile
    if (/^[6-9]/.test(rest)) {
      return {
        formatted: `+91 ${rest.slice(0, 5)} ${rest.slice(5)}`,
        e164: `+91${rest}`,
        whatsappNumber: `91${rest}`,
        isMobile: true,
        isValid: true,
      };
    }
    return {
      formatted: `+91 ${rest.slice(0, 2)} ${rest.slice(2, 6)} ${rest.slice(6)}`,
      e164: `+91${rest}`,
      whatsappNumber: null,
      isMobile: false,
      isValid: true,
    };
  }

  // Check 91 + 10-digit formatted landline vs mobile
  if (digits.length === 12 && digits.startsWith('91')) {
    const rest = digits.slice(2);
    // If raw string explicitly had "+91 80..." or "91 44..." with short area code separator, treat as landline
    if (!/^[6-9]/.test(rest)) {
      return {
        formatted: `+91 ${rest.slice(0, 2)} ${rest.slice(2, 6)} ${rest.slice(6)}`,
        e164: `+91${rest}`,
        whatsappNumber: null,
        isMobile: false,
        isValid: true,
      };
    }
    return {
      formatted: `+91 ${rest.slice(0, 5)} ${rest.slice(5)}`,
      e164: `+91${rest}`,
      whatsappNumber: `91${rest}`,
      isMobile: true,
      isValid: true,
    };
  }

  // Explicit Indian mobile patterns (bare 10-digit 6-9, or 910 + 10-digit)
  let mobile10 = null;
  if (digits.length === 10 && /^[6-9]/.test(digits)) {
    mobile10 = digits;
  } else if (digits.length === 13 && digits.startsWith('910') && /^[6-9]/.test(digits.slice(3))) {
    mobile10 = digits.slice(3);
  }

  if (mobile10) {
    return {
      formatted: `+91 ${mobile10.slice(0, 5)} ${mobile10.slice(5)}`,
      e164: `+91${mobile10}`,
      whatsappNumber: `91${mobile10}`,
      isMobile: true,
      isValid: true,
    };
  }

  // Valid non-Indian international fallback
  if (digits.length >= 10 && digits.length <= 15) {
    return {
      formatted: str.startsWith('+') ? `+${digits}` : str,
      e164: `+${digits}`,
      whatsappNumber: digits,
      isMobile: true,
      isValid: true,
    };
  }

  return { formatted: str, e164: '', whatsappNumber: null, isMobile: false, isValid: false };
}

export function normalizeIndianPhone(raw) {
  return parseIndianPhone(raw).formatted;
}

export function buildWhatsappLink(phone, text = '') {
  const parsed = parseIndianPhone(phone);
  if (!parsed.whatsappNumber) return null;
  const encoded = text ? `?text=${encodeURIComponent(text)}` : '';
  return `https://wa.me/${parsed.whatsappNumber}${encoded}`;
}
