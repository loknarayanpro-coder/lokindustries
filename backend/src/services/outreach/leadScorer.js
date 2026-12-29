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
// or +91 877 222 3822 (Tirupati) are NOT misclassified as mobile numbers starting with 6-9.
const STD_2DIGIT = '11|22|33|40|44|20|79|80';
const STD_3DIGIT = [
  '120', '124', '129', '135', '141', '151', '172', '181', '183',
  '261', '265',
  '361', '364',
  '413', '422', '431',
  '452', '471', '484',
  '512', '522', '542',
  '612', '631',
  '674',
  '712', '731', '755',
  '821', '824', '831',
  '841', '845', '846', '851', '854', '856', '857', '859', '861', '863',
  '866', '870', '872', '874', '877', '878', '883', '884', '891', '892', '894',
].join('|');
const INDIAN_STD_2DIGIT = new RegExp(`^(${STD_2DIGIT})`);
const INDIAN_STD_3DIGIT = new RegExp(`^(${STD_3DIGIT})`);
const INDIAN_STD_2DIGIT_SEP = new RegExp(`^\\+?\\s*91[\\s.-]+(${STD_2DIGIT})[\\s.-]+`);
const INDIAN_STD_3DIGIT_SEP = new RegExp(`^\\+?\\s*91[\\s.-]+(${STD_3DIGIT})[\\s.-]+`);

function emptyPhone() {
  return {
    formatted: '',
    e164: '',
    telUrl: null,
    whatsappNumber: null,
    phoneType: 'none',
    isMobile: false,
    isValid: false,
  };
}

/**
 * Normalizes Indian mobile, STD landline, and toll-free numbers (plus preserves international numbers).
 * - Multi-number tags like "num1; num2" automatically pick the first clean number.
 * - Bare 10-digit mobile (starts 6-9) -> "+91 XXXXX XXXXX" (isMobile: true, WhatsApp-eligible)
 * - Indian STD landline (080/044/+91 80 ...) -> "+91 80 XXXX XXXX" (isMobile: false, callable only)
 * - Indian toll-free (1800 / 1860) -> "1800 XXX XXXX" (isMobile: false, callable only)
 */
export function parseIndianPhone(raw) {
  const str = String(raw || '').split(/[;|/]/)[0].trim();
  if (!str) return emptyPhone();

  let digits = str.replace(/\D/g, '');
  if (!digits) return emptyPhone();

  // Strip international exit prefix 00
  if (digits.startsWith('00')) digits = digits.slice(2);

  // Indian Toll-Free (1800 / 1860)
  if ((digits.length === 10 || digits.length === 11) && /^(1800|1860)/.test(digits)) {
    const formatted =
      digits.length === 11
        ? `${digits.slice(0, 4)} ${digits.slice(4, 7)} ${digits.slice(7)}`
        : `${digits.slice(0, 4)} ${digits.slice(4, 6)} ${digits.slice(6)}`;
    return {
      formatted,
      e164: digits,
      telUrl: `tel:${digits}`,
      whatsappNumber: null,
      phoneType: 'tollfree',
      isMobile: false,
      isValid: true,
    };
  }

  // Check Indian STD landlines FIRST when prefixed with trunk 0 (11 digits)
  if (digits.length === 11 && digits.startsWith('0')) {
    const rest = digits.slice(1);
    if (INDIAN_STD_2DIGIT.test(rest)) {
      const e164 = `+91${rest}`;
      return {
        formatted: `+91 ${rest.slice(0, 2)} ${rest.slice(2, 6)} ${rest.slice(6)}`,
        e164,
        telUrl: `tel:${e164}`,
        whatsappNumber: null,
        phoneType: 'landline',
        isMobile: false,
        isValid: true,
      };
    }
    if (INDIAN_STD_3DIGIT.test(rest)) {
      const e164 = `+91${rest}`;
      return {
        formatted: `+91 ${rest.slice(0, 3)} ${rest.slice(3, 6)} ${rest.slice(6)}`,
        e164,
        telUrl: `tel:${e164}`,
        whatsappNumber: null,
        phoneType: 'landline',
        isMobile: false,
        isValid: true,
      };
    }
    // Otherwise check if 0 + 10-digit mobile
    if (/^[6-9]/.test(rest)) {
      const e164 = `+91${rest}`;
      return {
        formatted: `+91 ${rest.slice(0, 5)} ${rest.slice(5)}`,
        e164,
        telUrl: `tel:${e164}`,
        whatsappNumber: `91${rest}`,
        phoneType: 'mobile',
        isMobile: true,
        isValid: true,
      };
    }
    const e164 = `+91${rest}`;
    return {
      formatted: `+91 ${rest.slice(0, 2)} ${rest.slice(2, 6)} ${rest.slice(6)}`,
      e164,
      telUrl: `tel:${e164}`,
      whatsappNumber: null,
      phoneType: 'landline',
      isMobile: false,
      isValid: true,
    };
  }

  // Check 91 + 10-digit formatted landline vs mobile
  if (digits.length === 12 && digits.startsWith('91')) {
    const rest = digits.slice(2);
    const e164 = `+91${rest}`;

    if (INDIAN_STD_3DIGIT_SEP.test(str)) {
      return {
        formatted: `+91 ${rest.slice(0, 3)} ${rest.slice(3, 6)} ${rest.slice(6)}`,
        e164,
        telUrl: `tel:${e164}`,
        whatsappNumber: null,
        phoneType: 'landline',
        isMobile: false,
        isValid: true,
      };
    }
    if (INDIAN_STD_2DIGIT_SEP.test(str) || !/^[6-9]/.test(rest)) {
      return {
        formatted: `+91 ${rest.slice(0, 2)} ${rest.slice(2, 6)} ${rest.slice(6)}`,
        e164,
        telUrl: `tel:${e164}`,
        whatsappNumber: null,
        phoneType: 'landline',
        isMobile: false,
        isValid: true,
      };
    }
    return {
      formatted: `+91 ${rest.slice(0, 5)} ${rest.slice(5)}`,
      e164,
      telUrl: `tel:${e164}`,
      whatsappNumber: `91${rest}`,
      phoneType: 'mobile',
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
    const e164 = `+91${mobile10}`;
    return {
      formatted: `+91 ${mobile10.slice(0, 5)} ${mobile10.slice(5)}`,
      e164,
      telUrl: `tel:${e164}`,
      whatsappNumber: `91${mobile10}`,
      phoneType: 'mobile',
      isMobile: true,
      isValid: true,
    };
  }

  // Valid non-Indian international fallback
  if (digits.length >= 10 && digits.length <= 15) {
    const e164 = `+${digits}`;
    return {
      formatted: str.startsWith('+') ? e164 : str,
      e164,
      telUrl: `tel:${e164}`,
      whatsappNumber: digits,
      phoneType: 'international',
      isMobile: true,
      isValid: true,
    };
  }

  return { ...emptyPhone(), formatted: str };
}

export function normalizeIndianPhone(raw) {
  return parseIndianPhone(raw).formatted;
}

export function buildTelLink(phone) {
  return parseIndianPhone(phone).telUrl;
}

export function buildWhatsappLink(phone, text = '') {
  const parsed = parseIndianPhone(phone);
  if (!parsed.whatsappNumber) return null;
  const encoded = text ? `?text=${encodeURIComponent(text)}` : '';
  return `https://wa.me/${parsed.whatsappNumber}${encoded}`;
}
