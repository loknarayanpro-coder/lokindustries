import test from 'node:test';
import assert from 'node:assert/strict';
import { execSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const backendRoot = path.resolve(__dirname, '..');
const testDbPath = path.join(backendRoot, 'prisma', 'test-outreach.db');

if (fs.existsSync(testDbPath)) {
  fs.rmSync(testDbPath, { force: true });
}

process.env.NODE_ENV = 'test';
process.env.DATABASE_URL = 'file:./test-outreach.db';
process.env.ENCRYPTION_KEY = 'abcdef0123456789abcdef0123456789abcdef0123456789abcdef0123456789';
process.env.AI_API_KEY = '';

execSync('npx prisma db push --skip-generate', {
  cwd: backendRoot,
  env: { ...process.env },
  stdio: 'pipe',
});

const { createApp } = await import('../src/app.js');
const { prisma } = await import('../src/config/db.js');
const { computeLeadScore, buildWhatsappLink, normalizeIndianPhone, parseIndianPhone } = await import('../src/services/outreach/leadScorer.js');
const { parseLeadsCsv } = await import('../src/services/outreach/csvParser.js');
const {
  extractContactsFromHtml,
  enrichLeadContacts,
  lookupGooglePlacesContact,
  businessNamesMatch,
  normalizeBusinessName,
} = await import('../src/services/outreach/contactEnricher.js');
const { sortLeadsForDisplay, mergeDiscoveredLead, leadNameKey } = await import('../src/routes/leads.js');

const app = createApp();
let server;
let baseUrl;
let sessionCookie = '';
let createdLeadId = '';
let userId = '';
let testMsgId = '';

test.before(async () => {
  await new Promise((resolve) => {
    server = app.listen(0, '127.0.0.1', () => {
      const addr = server.address();
      baseUrl = `http://127.0.0.1:${addr.port}`;
      resolve();
    });
  });

  const res = await fetch(`${baseUrl}/api/auth/setup`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      ownerName: 'Lok',
      ownerEmail: 'lok@example.com',
      password: 'OwnerPassword123!',
      assistantName: 'JARVIS',
    }),
  });
  const setCookie = res.headers.get('set-cookie');
  sessionCookie = setCookie.split(';')[0];
  const data = await res.json();
  userId = data.user.id;
});

test.after(async () => {
  await prisma.$disconnect();
  await new Promise((resolve) => server.close(resolve));
  if (fs.existsSync(testDbPath)) {
    fs.rmSync(testDbPath, { force: true });
  }
});

async function api(urlPath, opts = {}) {
  const res = await fetch(`${baseUrl}${urlPath}`, {
    ...opts,
    headers: {
      'Content-Type': 'application/json',
      Cookie: sessionCookie,
      ...(opts.headers || {}),
    },
  });
  const text = await res.text();
  let json = null;
  try {
    json = text ? JSON.parse(text) : null;
  } catch {
    json = null;
  }
  return { status: res.status, json, text };
}

test('lead scorer prioritizes missing-website businesses with contact info', () => {
  const noSiteScore = computeLeadScore({
    hasWebsite: false,
    websiteUrl: '',
    phone: '+15550001111',
    email: 'owner@shop.test',
    rating: 4.8,
    reviewCount: 40,
  });
  const hasSiteScore = computeLeadScore({
    hasWebsite: true,
    websiteUrl: 'https://shop.test',
    phone: '+15550001111',
    email: 'owner@shop.test',
    rating: 4.8,
    reviewCount: 40,
  });
  assert.equal(noSiteScore, 100);
  assert.ok(noSiteScore > hasSiteScore);
  assert.equal(
    buildWhatsappLink('+1 (512) 555-0199', 'Hi!'),
    'https://wa.me/15125550199?text=Hi!',
  );
});

test('CSV parser handles quoted values and headers', () => {
  const csv = [
    'businessName,category,city,phone,email,websiteUrl,notes',
    '"Glow, Hair Studio",Salon,"Austin, TX",+15125550101,hi@glow.example,,"Top rated, no site"',
  ].join('\n');
  const rows = parseLeadsCsv(csv);
  assert.equal(rows.length, 1);
  assert.equal(rows[0].businessName, 'Glow, Hair Studio');
  assert.equal(rows[0].city, 'Austin, TX');
});

test('manual lead CRUD, CSV import dedup, and stats work', async () => {
  const added = await api('/api/leads', {
    method: 'POST',
    body: JSON.stringify({
      businessName: 'Peak Dental Care',
      category: 'Dentist',
      city: 'Austin',
      phone: '+15125550123',
      email: 'desk@peakdental.example',
      rating: 4.7,
      reviewCount: 32,
    }),
  });
  assert.equal(added.status, 201);
  assert.equal(added.json.lead.hasWebsite, false);
  assert.equal(added.json.lead.priorityScore, 100);
  createdLeadId = added.json.lead.id;

  const csvImport = await api('/api/leads/import-csv', {
    method: 'POST',
    body: JSON.stringify({
      csvText: [
        'businessName,city,phone,email,websiteUrl',
        'Peak Dental Care,Austin,+15125550123,desk@peakdental.example,',
        'Metro Gym,Austin,+15125550155,info@metrogym.example,https://metrogym.example',
      ].join('\n'),
    }),
  });
  assert.equal(csvImport.status, 201);
  assert.equal(csvImport.json.added, 1);
  assert.equal(csvImport.json.skipped, 1);

  const stats = await api('/api/leads/stats');
  assert.equal(stats.status, 200);
  assert.equal(stats.json.leads.total, 2);
  assert.equal(stats.json.leads.noWebsite, 1);
});

test('Google Places discovery reports honest error when API key is missing', async () => {
  const res = await api('/api/leads/discover', {
    method: 'POST',
    body: JSON.stringify({ query: 'dentists', location: 'Austin', onlyNoWebsite: true }),
  });
  assert.equal(res.status, 400);
  assert.equal(res.json.code, 'MISSING_GOOGLE_API_KEY');
});

test('outreach settings encrypt secrets and never expose raw keys', async () => {
  const fakeGoogleKey = 'AIzaSyFakeSecretKeyValue12345';
  const fakeResendKey = 're_fake_secret_token_67890';
  const res = await api('/api/outreach/settings', {
    method: 'PATCH',
    body: JSON.stringify({
      senderName: 'Lok',
      senderEmail: 'lok@agency.example',
      emailProvider: 'resend',
      googlePlacesApiKey: fakeGoogleKey,
      resendApiKey: fakeResendKey,
      dailyEmailCap: 15,
    }),
  });
  assert.equal(res.status, 200);
  assert.equal(res.json.settings.googlePlacesConfigured, true);
  assert.equal(res.json.settings.googleKeyLastFour, '2345');
  assert.equal(res.json.settings.resendKeyLastFour, '7890');
  assert.equal(res.text.includes(fakeGoogleKey), false);
  assert.equal(res.text.includes(fakeResendKey), false);
});

test('send guard enforces global kill-switch and opt-out cancellation', async () => {
  const msg = await prisma.outreachMessage.create({
    data: {
      userId,
      leadId: createdLeadId,
      channel: 'email',
      subject: 'Website idea for Peak Dental Care',
      body: 'Hello team!',
      status: 'approved',
      approvedAt: new Date(),
    },
  });
  testMsgId = msg.id;

  // Kill-switch is OFF by default
  const blockedPaused = await api(`/api/outreach/messages/${testMsgId}/send`, { method: 'POST' });
  assert.equal(blockedPaused.status, 403);
  assert.equal(blockedPaused.json.code, 'OUTREACH_PAUSED');

  // Enable sending, then opt out lead -> queued message must auto-cancel and block send
  await api('/api/outreach/settings', {
    method: 'PATCH',
    body: JSON.stringify({ outreachEnabled: true }),
  });
  await api(`/api/leads/${createdLeadId}`, {
    method: 'PATCH',
    body: JSON.stringify({ optedOut: true }),
  });

  const cancelled = await prisma.outreachMessage.findUnique({ where: { id: testMsgId } });
  assert.equal(cancelled.status, 'cancelled');

  const blockedAfterOptOut = await api(`/api/outreach/messages/${testMsgId}/send`, {
    method: 'POST',
  });
  assert.equal(blockedAfterOptOut.status, 400);
});

test('CSV export endpoint returns valid CSV', async () => {
  const res = await fetch(`${baseUrl}/api/outreach/export`, {
    headers: { Cookie: sessionCookie },
  });
  assert.equal(res.status, 200);
  const csv = await res.text();
  assert.match(csv, /^businessName,category,city/);
  assert.match(csv, /Peak Dental Care/);
});

test('contact enricher extracts emails, phones, and wa.me links while filtering junk', () => {
  const html = `
    <html>
      <body>
        <a href="mailto:owner@peakdental.in">Email us</a>
        <a href="https://wa.me/919876543210">WhatsApp</a>
        <a href="tel:+91 98765 43211">Call</a>
        <img src="logo@2x.png" />
        <span>noreply@example.com support@sentry.io</span>
        <p>Reach us at 9876543212 anytime</p>
      </body>
    </html>
  `;
  const found = extractContactsFromHtml(html);
  assert.ok(found.emails.includes('owner@peakdental.in'));
  assert.equal(found.emails.includes('logo@2x.png'), false);
  assert.equal(found.emails.includes('noreply@example.com'), false);
  assert.equal(found.emails.includes('support@sentry.io'), false);
  assert.ok(found.phones.includes('+91 98765 43210'));
  assert.ok(found.phones.includes('+91 98765 43211'));
  assert.ok(found.phones.includes('+91 98765 43212'));
});

test('Indian phone normalizer formats mobiles, trunk zeros, and detects landlines', () => {
  assert.equal(normalizeIndianPhone('9551501122'), '+91 95515 01122');
  assert.equal(normalizeIndianPhone('63817 14865'), '+91 63817 14865');
  assert.equal(normalizeIndianPhone('09876543210'), '+91 98765 43210');
  assert.equal(normalizeIndianPhone('0091-96001-31392'), '+91 96001 31392');
  assert.equal(buildWhatsappLink('9551501122', 'Hi'), 'https://wa.me/919551501122?text=Hi');

  const landline = parseIndianPhone('04428151234');
  assert.equal(landline.formatted, '+91 44 2815 1234');
  assert.equal(landline.isMobile, false);
  assert.equal(buildWhatsappLink('04428151234'), null);

  const blrLandline = parseIndianPhone('08025281309');
  assert.equal(blrLandline.formatted, '+91 80 2528 1309');
  assert.equal(blrLandline.isMobile, false);
  assert.equal(buildWhatsappLink('08025281309'), null);

  // Tirupati STD 0877 starts with 8, but is a landline, not a WhatsApp mobile.
  const tirupatiLandline = parseIndianPhone('+91 877 222 3822');
  assert.equal(tirupatiLandline.formatted, '+91 877 222 3822');
  assert.equal(tirupatiLandline.phoneType, 'landline');
  assert.equal(tirupatiLandline.isMobile, false);
  assert.equal(buildWhatsappLink('+91 877 222 3822'), null);
  assert.equal(parseIndianPhone('08772223822').phoneType, 'landline');
});

test('business name matching rejects similarly named but different businesses', () => {
  assert.equal(normalizeBusinessName('Yalamuri Bar & Restaurant'), 'yalamuri bar restaurant');
  assert.equal(businessNamesMatch('Yalamuri Bar And Restaurant', 'Yalamuri Bar & Restaurant'), true);
  assert.equal(businessNamesMatch('Yalamuri Bar And Restaurant', 'Yalamuri Wines'), false);
  assert.equal(businessNamesMatch('Smile Dental Care', 'City Smile Dental Care'), false);
  assert.equal(businessNamesMatch('Smile Dental Care', 'Smile Dental Care'), true);
  assert.equal(
    businessNamesMatch('Fastrack Fitness', 'Fastrack Fitness Studio'),
    false,
  );
  assert.equal(
    businessNamesMatch('Fastrack Fitness', 'Fastrack Fitness Studio', {
      closeCoordinates: true,
    }),
    true,
  );
});

test('Google Places contact lookup grabs phone for exact nearby match', async () => {
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async () => ({
    ok: true,
    json: async () => ({
      places: [
        {
          displayName: { text: 'Fastrack Fitness Studio' },
          formattedAddress: 'T Nagar, Chennai, Tamil Nadu',
          location: { latitude: 13.04111, longitude: 80.23389 },
          internationalPhoneNumber: '+91 98401 23456',
        },
      ],
    }),
  });
  try {
    const found = await lookupGooglePlacesContact(
      {
        businessName: 'Fastrack Fitness',
        city: 'Chennai',
        googleMapsUrl:
          'https://www.google.com/maps/search/?api=1&query=13.041100,80.233900%20(Fastrack%20Fitness)',
      },
      'test-key',
    );
    assert.equal(found.phone, '+91 98401 23456');
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('contact enricher ignores hijacked gambling/spam pages', async () => {
  // smiledentalcaretpt.com (listed on Google for Smile Dental Care, Tirupati)
  // was repurposed into a gambling affiliate page; its numbers must not be scraped.
  const enriched = await enrichLeadContacts({
    businessName: 'Smile Dental Care',
    city: 'Tirupati',
    phone: '',
    email: '',
    websiteUrl: 'http://smiledentalcaretpt.com/',
    hasWebsite: true,
    rating: null,
    reviewCount: null,
    googleMapsUrl: 'https://www.google.com/maps/place?q=place_id:ChIJgT2dawFLTToRw-doCW8C72s',
  });
  assert.equal(enriched.foundPhone, '');
  assert.equal(enriched.foundEmail, '');
});

test('discovery merges missing contacts and sorts leads deterministically', () => {
  const existing = {
    businessName: 'Smile Dental Care',
    city: 'Tirupati',
    phone: '',
    email: '',
    websiteUrl: '',
    hasWebsite: false,
    rating: null,
    reviewCount: null,
    googlePlaceId: 'osm:node/7807266434',
    googleMapsUrl: 'https://www.google.com/maps/search/?api=1&query=Smile+Dental+Care+Tirupati',
    priorityScore: 45,
    updatedAt: new Date('2026-01-01T00:00:00Z'),
  };
  const googleResult = {
    businessName: 'Smile Dental Care',
    city: 'Tirupati',
    phone: '+91 877 222 3822',
    email: '',
    websiteUrl: '',
    hasWebsite: false,
    rating: 3.8,
    reviewCount: 23,
    googlePlaceId: 'ChIJgT2dawFLTToRw-doCW8C72s',
    googleMapsUrl: 'https://www.google.com/maps/place?q=place_id:ChIJgT2dawFLTToRw-doCW8C72s',
    priorityScore: 70,
  };

  assert.equal(leadNameKey(existing), leadNameKey(googleResult));
  const merged = mergeDiscoveredLead(existing, googleResult);
  assert.equal(merged.enriched, true);
  assert.equal(merged.data.phone, '+91 877 222 3822');
  assert.equal(merged.data.rating, 3.8);
  assert.ok(merged.data.priorityScore > existing.priorityScore);

  // Own contact must never be overwritten by a later discovery run.
  const noOverwrite = mergeDiscoveredLead({ ...existing, phone: '+91 90000 11111' }, googleResult);
  assert.equal(noOverwrite.data.phone, undefined);

  const ordered = sortLeadsForDisplay([
    { businessName: 'Zeta Clinic', city: 'Tirupati', phone: '', email: '', priorityScore: 45, hasWebsite: false },
    { ...existing, ...merged.data, updatedAt: new Date('2026-01-02T00:00:00Z') },
    { businessName: 'Alpha Clinic', city: 'Tirupati', phone: '+91 90000 22222', email: '', priorityScore: 60, hasWebsite: false },
  ]);
  assert.equal(ordered[0].businessName, 'Smile Dental Care');
  assert.equal(ordered[1].businessName, 'Alpha Clinic');
  assert.equal(ordered[2].businessName, 'Zeta Clinic');
});

test('category discovery only returns the selected categories and allows up to 100 results', async () => {
  const { resolveCategories, canonicalCategory, matchesCategory } = await import(
    '../src/services/outreach/categoryTaxonomy.js'
  );
  const { buildOverpassFilters, mapElements } = await import(
    '../src/services/outreach/osmPlacesService.js'
  );
  const { searchGooglePlaces } = await import(
    '../src/services/outreach/googlePlacesService.js'
  );

  const gyms = resolveCategories('Gyms');
  assert.deepEqual(gyms.map((c) => c.label), ['Gyms']);
  assert.deepEqual(
    resolveCategories('Gyms, Dentists').map((c) => c.label),
    ['Dentists', 'Gyms'],
  );
  assert.equal(canonicalCategory('fitness centre', gyms), 'Gyms');
  assert.equal(canonicalCategory('dentist'), 'Dentists');
  assert.equal(matchesCategory('restaurant', gyms[0]), false);

  const { categories, filters } = buildOverpassFilters('Gyms');
  assert.deepEqual(filters, ['["leisure"="fitness_centre"]', '["sport"="fitness"]']);

  const mapped = mapElements(
    [
      { type: 'node', id: 1, lat: 13.6, lon: 79.4, tags: { name: 'Fastrack Fitness', leisure: 'fitness_centre', phone: '+91 90000 11111' } },
      { type: 'node', id: 2, lat: 13.6, lon: 79.4, tags: { name: 'Alif Biryani', amenity: 'restaurant', phone: '+91 90000 22222' } },
    ],
    'Gyms',
    'Chennai',
    categories,
  );
  assert.equal(mapped.length, 1);
  assert.equal(mapped[0].businessName, 'Fastrack Fitness');
  assert.equal(mapped[0].category, 'Gyms');

  // Google Places caps at 20 per page, so 100 results requires 5 paged requests.
  let calls = 0;
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async (_url, init) => {
    calls += 1;
    const body = JSON.parse(init.body);
    const start = body.pageToken ? Number(body.pageToken) : 0;
    const places = Array.from({ length: body.maxResultCount }, (_, i) => ({
      id: `place-${start + i}`,
      displayName: { text: `Gym ${start + i}` },
      primaryType: 'fitness_center',
      primaryTypeDisplayName: { text: 'Fitness center' },
      formattedAddress: `${start + i}, Chennai`,
    }));
    return {
      ok: true,
      json: async () => ({ places, nextPageToken: start + places.length < 100 ? String(start + places.length) : undefined }),
    };
  };
  try {
    const results = await searchGooglePlaces({
      apiKey: 'test-key',
      query: 'Gyms',
      location: 'Chennai',
      maxResults: 100,
    });
    assert.equal(calls, 5);
    assert.equal(results.length, 100);
    assert.ok(results.every((r) => r.category === 'Gyms'));
  } finally {
    globalThis.fetch = originalFetch;
  }
});
