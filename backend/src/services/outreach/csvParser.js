/**
 * Minimal RFC-4180 CSV parser supporting quoted values, escaped quotes, and CRLF/LF newlines.
 */
function parseCsvRows(csvText) {
  const rows = [];
  let row = [];
  let field = '';
  let inQuotes = false;

  for (let i = 0; i < csvText.length; i += 1) {
    const ch = csvText[i];
    const next = csvText[i + 1];

    if (inQuotes) {
      if (ch === '"' && next === '"') {
        field += '"';
        i += 1;
      } else if (ch === '"') {
        inQuotes = false;
      } else {
        field += ch;
      }
      continue;
    }

    if (ch === '"') {
      inQuotes = true;
    } else if (ch === ',') {
      row.push(field.trim());
      field = '';
    } else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && next === '\n') i += 1;
      row.push(field.trim());
      if (row.some((cell) => cell.length > 0)) rows.push(row);
      row = [];
      field = '';
    } else {
      field += ch;
    }
  }

  row.push(field.trim());
  if (row.some((cell) => cell.length > 0)) rows.push(row);
  return rows;
}

const HEADER_ALIASES = {
  businessname: 'businessName',
  business: 'businessName',
  name: 'businessName',
  company: 'businessName',
  category: 'category',
  type: 'category',
  niche: 'category',
  address: 'address',
  city: 'city',
  location: 'city',
  phone: 'phone',
  telephone: 'phone',
  whatsapp: 'phone',
  email: 'email',
  mail: 'email',
  website: 'websiteUrl',
  websiteurl: 'websiteUrl',
  url: 'websiteUrl',
  rating: 'rating',
  reviews: 'reviewCount',
  reviewcount: 'reviewCount',
  notes: 'notes',
};

export function parseLeadsCsv(csvText) {
  const rows = parseCsvRows(csvText || '');
  if (rows.length < 2) return [];

  const headerMap = rows[0].map((h) => {
    const key = h.toLowerCase().replace(/[^a-z]/g, '');
    return HEADER_ALIASES[key] || null;
  });

  if (!headerMap.includes('businessName')) {
    throw new Error(
      'CSV must include a header column such as "businessName", "name", or "company".',
    );
  }

  const leads = [];
  for (let i = 1; i < rows.length; i += 1) {
    const record = {};
    headerMap.forEach((fieldName, idx) => {
      if (fieldName && rows[i][idx] !== undefined) {
        record[fieldName] = rows[i][idx];
      }
    });

    if (!record.businessName) continue;
    const ratingNum = record.rating ? Number.parseFloat(record.rating) : null;
    const reviewNum = record.reviewCount ? Number.parseInt(record.reviewCount, 10) : null;

    leads.push({
      businessName: record.businessName.slice(0, 140),
      category: (record.category || '').slice(0, 80),
      address: (record.address || '').slice(0, 240),
      city: (record.city || '').slice(0, 100),
      phone: (record.phone || '').slice(0, 40),
      email: (record.email || '').slice(0, 140),
      websiteUrl: (record.websiteUrl || '').slice(0, 300),
      rating: Number.isFinite(ratingNum) ? ratingNum : null,
      reviewCount: Number.isFinite(reviewNum) ? reviewNum : null,
      notes: (record.notes || '').slice(0, 1000),
    });
  }

  return leads;
}
