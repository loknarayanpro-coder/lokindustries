import { Router } from 'express';
import { z } from 'zod';
import { prisma } from '../config/db.js';
import { requireAuth } from '../middleware/auth.js';
import { encryptSecret } from '../utils/crypto.js';
import { parseBody } from '../utils/validation.js';
import { ensureActiveConfig, resolveProviderRuntime } from '../services/settingsService.js';
import {
  ensureOutreachSettings,
  resolveOutreachRuntime,
  serializeOutreachSettings,
} from '../services/outreach/outreachSettingsService.js';
import {
  buildWhatsappLink,
  computeLeadScore,
  normalizeIndianPhone,
  normalizeWebsiteUrl,
  parseIndianPhone,
} from '../services/outreach/leadScorer.js';

function serializeLead(lead) {
  const parsedPhone = parseIndianPhone(lead.phone);
  const mapsUrl =
    lead.googleMapsUrl ||
    `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(
      [lead.businessName, lead.address || lead.city].filter(Boolean).join(' '),
    )}`;
  return {
    ...lead,
    phone: parsedPhone.formatted || lead.phone || '',
    telUrl: parsedPhone.telUrl,
    phoneType: parsedPhone.phoneType,
    whatsappUrl: buildWhatsappLink(lead.phone),
    googleMapsUrl: mapsUrl,
  };
}
import { parseLeadsCsv } from '../services/outreach/csvParser.js';
import { searchGooglePlaces } from '../services/outreach/googlePlacesService.js';
import { searchFreeOpenStreetMap } from '../services/outreach/osmPlacesService.js';
import {
  enrichLeadContacts,
  lookupGooglePlacesContact,
  lookupWebsiteContacts,
  matchOsmContactsToLeads,
  normalizeBusinessName,
} from '../services/outreach/contactEnricher.js';
import { fetchOsmContactsForScope } from '../services/outreach/osmPlacesService.js';
import { searchIndiaRestros } from '../services/outreach/indiarestrosService.js';
import { searchFoursquarePlaces } from '../services/outreach/foursquarePlacesService.js';
import { matchesCategory, resolveCategories } from '../services/outreach/categoryTaxonomy.js';

export function leadNameKey(lead) {
  return `${normalizeBusinessName(lead.businessName)}::${normalizeBusinessName(lead.city)}`;
}

function hasContact(lead) {
  return Boolean(String(lead.phone || '').trim() || String(lead.email || '').trim());
}

/** Deterministic contact-first ordering so rows never appear randomly jumbled. */
export function sortLeadsForDisplay(leads) {
  return [...leads].sort((a, b) => {
    if (hasContact(a) !== hasContact(b)) return hasContact(a) ? -1 : 1;
    const scoreDiff = (b.priorityScore || 0) - (a.priorityScore || 0);
    if (scoreDiff !== 0) return scoreDiff;
    if (Boolean(a.hasWebsite) !== Boolean(b.hasWebsite)) return a.hasWebsite ? 1 : -1;
    const nameDiff = String(a.businessName || '').localeCompare(
      String(b.businessName || ''),
      undefined,
      { sensitivity: 'base' },
    );
    if (nameDiff !== 0) return nameDiff;
    return new Date(b.updatedAt || 0) - new Date(a.updatedAt || 0);
  });
}

/**
 * Fills only missing contact/listing fields from a newer discovery result.
 * Never overwrites contact details the owner entered or enriched previously.
 */
export function mergeDiscoveredLead(existing, item) {
  const updates = {};
  const fill = (key, value) => {
    if (value && !existing[key]) updates[key] = value;
  };
  fill('phone', item.phone);
  fill('email', item.email);
  fill('websiteUrl', item.websiteUrl);
  fill('address', item.address);
  fill('category', item.category);
  fill('googlePlaceId', item.googlePlaceId);
  fill('googleMapsUrl', item.googleMapsUrl);
  if (item.hasWebsite && !existing.hasWebsite) updates.hasWebsite = true;
  if (typeof item.rating === 'number' && existing.rating == null) updates.rating = item.rating;
  if (typeof item.reviewCount === 'number' && existing.reviewCount == null) {
    updates.reviewCount = item.reviewCount;
  }

  if (Object.keys(updates).length === 0) return { data: null, enriched: false };

  const websiteUrl = updates.websiteUrl || existing.websiteUrl || '';
  const phone = updates.phone || existing.phone || '';
  const email = updates.email || existing.email || '';
  const hasWebsite = Boolean(websiteUrl) || Boolean(existing.hasWebsite);
  updates.priorityScore = computeLeadScore({
    hasWebsite,
    websiteUrl,
    phone,
    email,
    rating: updates.rating ?? existing.rating ?? null,
    reviewCount: updates.reviewCount ?? existing.reviewCount ?? null,
  });
  return { data: updates, enriched: true };
}

async function saveDiscoveredResults(userId, results, source) {
  const existingLeads = await prisma.lead.findMany({ where: { userId } });
  const byPlaceId = new Map();
  const byNameKey = new Map();
  for (const lead of existingLeads) {
    if (lead.googlePlaceId) byPlaceId.set(lead.googlePlaceId, lead);
    const key = leadNameKey(lead);
    if (!byNameKey.has(key)) byNameKey.set(key, lead);
  }

  let added = 0;
  let duplicates = 0;
  let enriched = 0;
  const savedLeads = [];

  for (const item of results) {
    const key = leadNameKey(item);
    const existing =
      (item.googlePlaceId ? byPlaceId.get(item.googlePlaceId) : null) || byNameKey.get(key);

    if (existing) {
      const merged = mergeDiscoveredLead(existing, item);
      if (!merged.enriched) {
        duplicates += 1;
        continue;
      }
      const updated = await prisma.lead.update({
        where: { id: existing.id },
        data: merged.data,
      });
      if (updated.googlePlaceId) byPlaceId.set(updated.googlePlaceId, updated);
      byNameKey.set(leadNameKey(updated), updated);
      savedLeads.push(updated);
      enriched += 1;
      continue;
    }

    const created = await prisma.lead.create({
      data: {
        userId,
        source,
        googlePlaceId: item.googlePlaceId || null,
        businessName: item.businessName,
        category: item.category || '',
        address: item.address || '',
        city: item.city || '',
        phone: item.phone || '',
        email: item.email || '',
        websiteUrl: item.websiteUrl || '',
        hasWebsite: Boolean(item.hasWebsite),
        rating: item.rating ?? null,
        reviewCount: item.reviewCount ?? null,
        googleMapsUrl: item.googleMapsUrl || '',
        priorityScore: item.priorityScore,
      },
    });
    if (created.googlePlaceId) byPlaceId.set(created.googlePlaceId, created);
    byNameKey.set(leadNameKey(created), created);
    savedLeads.push(created);
    added += 1;
  }

  return { added, duplicates, enriched, savedLeads };
}

/**
 * Collects phone + website + email for ALL leads in the chosen category/city
 * scope (including rows saved by earlier searches). First does one free bulk
 * OpenStreetMap sweep, then fills the remaining gaps from the owner's official
 * Google Places key and the businesses' own website contact pages.
 */
export async function autoEnrichContacts({
  userId,
  query = '',
  location = '',
  categoryFilters = [],
  cityFilter = '',
  apiKey,
  limit = 100,
}) {
  const scopeQuery = categoryFilters.length ? categoryFilters.join(', ') : query;
  const scopeLocation = (cityFilter || location || '').trim();
  const categories = resolveCategories(scopeQuery);
  const city = scopeLocation.toLowerCase();

  const allLeads = await prisma.lead.findMany({ where: { userId } });
  let targets = allLeads.filter((lead) => {
    const leadCity = String(lead.city || '').trim().toLowerCase();
    if (city && leadCity && leadCity !== city) return false;
    if (categories.length > 0 && !categories.some((c) => matchesCategory(lead.category, c))) {
      return false;
    }
    return !lead.phone || !lead.email || !lead.websiteUrl;
  });

  // Contact-less rows first so the most valuable lookups happen within the time budget.
  targets = targets
    .sort((a, b) => {
      const score = (l) => (!l.phone ? 2 : 0) + (!l.websiteUrl ? 1 : 0) + (!l.email ? 1 : 0);
      return score(b) - score(a);
    })
    .slice(0, Math.min(100, Math.max(1, Number(limit) || 100)));

  let phonesFound = 0;
  let websitesFound = 0;
  let emailsFound = 0;

  const applyUpdate = async (lead, found) => {
    const prevPhone = lead.phone;
    const prevWebsite = lead.websiteUrl;
    const prevEmail = lead.email;
    const nextPhone = prevPhone || found.phone || '';
    const nextWebsite = prevWebsite || found.websiteUrl || '';
    const nextEmail = prevEmail || found.email || '';
    if (
      nextPhone === prevPhone &&
      nextWebsite === prevWebsite &&
      nextEmail === prevEmail
    ) {
      return false;
    }
    const updated = await prisma.lead.update({
      where: { id: lead.id },
      data: {
        phone: nextPhone,
        websiteUrl: nextWebsite,
        hasWebsite: Boolean(nextWebsite),
        email: nextEmail,
        priorityScore: computeLeadScore({
          hasWebsite: Boolean(nextWebsite),
          websiteUrl: nextWebsite,
          phone: nextPhone,
          email: nextEmail,
          rating: lead.rating,
          reviewCount: lead.reviewCount,
        }),
      },
    });
    Object.assign(lead, updated);
    if (!prevPhone && found.phone) phonesFound += 1;
    if (!prevWebsite && found.websiteUrl) websitesFound += 1;
    if (!prevEmail && found.email) emailsFound += 1;
    return true;
  };

  // Stage 1: free single-request OpenStreetMap bulk contact sweep.
  if (targets.length > 0 && scopeLocation) {
    try {
      const osmRows = await fetchOsmContactsForScope({
        query: scopeQuery,
        location: scopeLocation,
      });
      const matched = matchOsmContactsToLeads(targets, osmRows);
      for (const [leadId, row] of matched) {
        const lead = targets.find((t) => t.id === leadId);
        if (!lead) continue;
        const phone = !lead.phone && row.phone ? row.phone : '';
        const websiteUrl = !lead.websiteUrl && row.websiteUrl ? row.websiteUrl : '';
        const email = !lead.email && row.email ? row.email : '';
        if (!phone && !websiteUrl && !email) continue;
        try {
          await applyUpdate(lead, { phone, websiteUrl, email });
        } catch {
          // Ignore single failed update.
        }
      }
    } catch {
      // Free sweep is best-effort; Google Places / website crawl still runs.
    }
  }

  // Stage 2: official Google Places + own-website crawl for the remaining gaps.
  let cursor = 0;
  let websiteCrawls = 0;
  const hasKey = Boolean(apiKey && apiKey.trim());

  const worker = async () => {
    while (cursor < targets.length) {
      const lead = targets[cursor++];
      try {
        let phone = '';
        let websiteUrl = '';
        if (hasKey && (!lead.phone || !lead.websiteUrl)) {
          const found = await lookupGooglePlacesContact(lead, apiKey);
          phone = !lead.phone ? found.phone : '';
          websiteUrl = !lead.websiteUrl ? found.websiteUrl : '';
        }
        const siteUrl = lead.websiteUrl || websiteUrl;
        let email = '';
        if ((!lead.email || !phone) && siteUrl && websiteCrawls < 12) {
          websiteCrawls += 1;
          const site = await lookupWebsiteContacts({ ...lead, websiteUrl: siteUrl });
          email = !lead.email ? site.email : '';
          if (!phone) phone = site.phone;
        }
        if (!phone && !websiteUrl && !email) continue;
        await applyUpdate(lead, { phone, websiteUrl, email });
      } catch {
        // Ignore a single failed lookup rather than aborting the whole batch.
      }
    }
  };

  if (targets.length > 0) {
    await Promise.all(Array.from({ length: Math.min(12, targets.length) }, worker));
  }
  return {
    checked: targets.length,
    phonesFound,
    websitesFound,
    emailsFound,
    needsGoogleKey: !hasKey,
  };
}

import { generateOutreachDraft } from '../services/outreach/messageGenerator.js';
import { getTodaySentCounts, sendApprovedMessage } from '../services/outreach/senderService.js';

function buildTemplateDraft({ lead, outreachSettings, channel, sequenceStep = 1 }) {
  const sender = outreachSettings.senderName || 'there';
  const biz = lead.businessName;
  const city = lead.city ? ` in ${lead.city}` : '';
  const portfolio = outreachSettings.portfolioUrl
    ? `\n\nHere are a few recent sites I built: ${outreachSettings.portfolioUrl}`
    : '';
  const sig = outreachSettings.signature ? `\n\n${outreachSettings.signature.trim()}` : '';
  const optOut = outreachSettings.unsubscribeText
    ? `\n\n—\n${outreachSettings.unsubscribeText.trim()}`
    : '';

  if (channel === 'whatsapp') {
    if (sequenceStep === 2) {
      return {
        subject: '',
        body: `Hi ${biz} team, just following up on my note earlier about building a clean website for your business${city}. Happy to send a quick free homepage concept if you are interested — zero pressure!`,
      };
    }
    return {
      subject: '',
      body: lead.hasWebsite
        ? `Hi ${biz} team! I'm ${sender}, a web developer. I noticed your business${city} and wanted to share a quick idea for refreshing your mobile website to help bring in more calls and bookings. Would you be open to a quick preview?`
        : `Hi ${biz} team! I'm ${sender}, a web developer. I found your business on Google${city} and noticed you don't have a website listed yet. I build fast, mobile-friendly sites that help local customers find services and message you easily. Open to a quick sample concept?`,
    };
  }

  const subject =
    sequenceStep === 2
      ? `Following up: website idea for ${biz}`
      : lead.hasWebsite
        ? `Quick website refresh idea for ${biz}`
        : `Website idea for ${biz}`;

  const body =
    sequenceStep === 2
      ? `Hi ${biz} team,\n\nJust floating this back up in case it got buried — I'd be happy to put together a quick homepage concept for ${biz}${city} so you can see how it could look.${portfolio}\n\nLet me know if you'd like me to send it over.${sig}${optOut}`
      : lead.hasWebsite
        ? `Hi ${biz} team,\n\nI'm ${sender}, a web designer working with local businesses${city}. I came across ${biz} on Google and wanted to ask if you're open to a modern mobile-friendly refresh to help turn more visitors into calls and inquiries.${portfolio}\n\nWould you like me to share a quick 2-minute concept idea?${sig}${optOut}`
        : `Hi ${biz} team,\n\nI'm ${sender}, a web designer working with local businesses${city}. I came across ${biz} on Google and noticed there's no website linked on your profile yet.\n\nA clean, fast website makes it easy for local customers to check your services, trust your reviews, and contact you directly.${portfolio}\n\nWould you be open to seeing a quick homepage mockup for ${biz}?${sig}${optOut}`;

  return { subject, body };
}

const router = Router();
router.use(requireAuth);

const LEAD_STATUS_ENUM = z.enum([
  'new',
  'drafted',
  'approved',
  'contacted',
  'replied',
  'won',
  'not_interested',
  'opted_out',
]);

const createLeadSchema = z.object({
  businessName: z.string().trim().min(1, 'Business name is required').max(140),
  category: z.string().trim().max(80).optional(),
  address: z.string().trim().max(240).optional(),
  city: z.string().trim().max(100).optional(),
  phone: z.string().trim().max(40).optional(),
  email: z
    .string()
    .trim()
    .max(140)
    .refine((v) => v === '' || /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v), 'Invalid email format')
    .optional(),
  websiteUrl: z.string().trim().max(300).optional(),
  rating: z.number().min(0).max(5).nullable().optional(),
  reviewCount: z.number().int().min(0).nullable().optional(),
  notes: z.string().max(1000).optional(),
});

const updateLeadSchema = createLeadSchema.partial().extend({
  status: LEAD_STATUS_ENUM.optional(),
  optedOut: z.boolean().optional(),
});

const discoverSchema = z.object({
  query: z.string().trim().min(2, 'Search query is required').max(120),
  location: z.string().trim().min(2, 'Location is required').max(120),
  maxResults: z.number().int().min(1).max(100).optional(),
  onlyNoWebsite: z.boolean().optional(),
  phoneOnly: z.boolean().optional(),
  foursquareKey: z.string().trim().max(200).optional(),
});

const importCsvSchema = z.object({
  csvText: z.string().min(1, 'CSV content is required').max(500000),
});

const enrichSchema = z.object({
  leadIds: z.array(z.string().min(1)).min(1, 'Select at least one lead').max(20),
});

const generateSchema = z.object({
  leadIds: z.array(z.string().min(1)).min(1, 'Select at least one lead').max(15),
  channels: z.array(z.enum(['email', 'whatsapp'])).min(1),
  sequenceStep: z.number().int().min(1).max(2).optional(),
  mode: z.enum(['ai', 'template']).optional(),
});

const updateMessageSchema = z.object({
  subject: z.string().max(240).optional(),
  body: z.string().trim().min(1).max(6000).optional(),
  status: z.enum(['draft', 'approved', 'cancelled']).optional(),
});

const batchApproveSchema = z.object({
  messageIds: z.array(z.string().min(1)).min(1).max(50),
});

const sendBatchSchema = z.object({
  limit: z.number().int().min(1).max(25).optional(),
  channel: z.enum(['all', 'email', 'whatsapp']).optional(),
});

const outreachSettingsSchema = z.object({
  senderName: z.string().max(100).optional(),
  businessName: z.string().max(120).optional(),
  portfolioUrl: z
    .string()
    .trim()
    .max(300)
    .refine((v) => v === '' || /^https?:\/\/.+/i.test(v), 'Portfolio URL must start with http:// or https://')
    .optional(),
  senderEmail: z
    .string()
    .trim()
    .max(140)
    .refine((v) => v === '' || /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v), 'Invalid sender email')
    .optional(),
  replyToEmail: z
    .string()
    .trim()
    .max(140)
    .refine((v) => v === '' || /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v), 'Invalid reply-to email')
    .optional(),
  defaultOffer: z.string().max(1000).optional(),
  signature: z.string().max(1000).optional(),
  unsubscribeText: z.string().max(400).optional(),

  googlePlacesApiKey: z.string().max(400).optional(),
  clearGooglePlacesKey: z.boolean().optional(),

  emailProvider: z.enum(['none', 'resend', 'smtp']).optional(),
  resendApiKey: z.string().max(400).optional(),
  clearResendKey: z.boolean().optional(),
  smtpHost: z.string().max(160).optional(),
  smtpPort: z.number().int().min(1).max(65535).optional(),
  smtpSecure: z.boolean().optional(),
  smtpUser: z.string().max(160).optional(),
  smtpPass: z.string().max(400).optional(),
  clearSmtpPass: z.boolean().optional(),

  whatsappPhoneNumberId: z.string().max(80).optional(),
  whatsappTemplateName: z.string().max(120).optional(),
  whatsappTemplateLang: z.string().max(20).optional(),
  whatsappToken: z.string().max(600).optional(),
  clearWhatsappToken: z.boolean().optional(),

  dailyEmailCap: z.number().int().min(1).max(200).optional(),
  dailyWhatsappCap: z.number().int().min(1).max(100).optional(),
  minDelaySeconds: z.number().int().min(0).max(300).optional(),
  outreachEnabled: z.boolean().optional(),
});

// ---- Outreach Settings ----
router.get('/outreach/settings', async (req, res, next) => {
  try {
    const settings = await ensureOutreachSettings(req.user.id);
    const today = await getTodaySentCounts(req.user.id);
    res.json({ settings: serializeOutreachSettings(settings), today });
  } catch (err) {
    next(err);
  }
});

router.patch('/outreach/settings', async (req, res, next) => {
  try {
    const data = parseBody(outreachSettingsSchema, req, res);
    if (!data) return;

    await ensureOutreachSettings(req.user.id);
    const updates = {};

    const scalarKeys = [
      'senderName',
      'businessName',
      'portfolioUrl',
      'senderEmail',
      'replyToEmail',
      'defaultOffer',
      'signature',
      'unsubscribeText',
      'emailProvider',
      'smtpHost',
      'smtpPort',
      'smtpSecure',
      'smtpUser',
      'whatsappPhoneNumberId',
      'whatsappTemplateName',
      'whatsappTemplateLang',
      'dailyEmailCap',
      'dailyWhatsappCap',
      'minDelaySeconds',
      'outreachEnabled',
    ];
    for (const k of scalarKeys) {
      if (data[k] !== undefined) updates[k] = data[k];
    }

    if (data.clearGooglePlacesKey) {
      updates.encryptedGooglePlacesKey = null;
      updates.googleKeyIv = null;
      updates.googleKeyTag = null;
      updates.googleKeyLastFour = null;
    } else if (data.googlePlacesApiKey?.trim()) {
      const enc = encryptSecret(data.googlePlacesApiKey.trim());
      updates.encryptedGooglePlacesKey = enc.encryptedApiKey;
      updates.googleKeyIv = enc.apiKeyIv;
      updates.googleKeyTag = enc.apiKeyTag;
      updates.googleKeyLastFour = enc.apiKeyLastFour;
    }

    if (data.clearResendKey) {
      updates.encryptedResendKey = null;
      updates.resendKeyIv = null;
      updates.resendKeyTag = null;
      updates.resendKeyLastFour = null;
    } else if (data.resendApiKey?.trim()) {
      const enc = encryptSecret(data.resendApiKey.trim());
      updates.encryptedResendKey = enc.encryptedApiKey;
      updates.resendKeyIv = enc.apiKeyIv;
      updates.resendKeyTag = enc.apiKeyTag;
      updates.resendKeyLastFour = enc.apiKeyLastFour;
    }

    if (data.clearSmtpPass) {
      updates.encryptedSmtpPass = null;
      updates.smtpPassIv = null;
      updates.smtpPassTag = null;
      updates.smtpPassLastFour = null;
    } else if (data.smtpPass?.trim()) {
      const enc = encryptSecret(data.smtpPass.trim());
      updates.encryptedSmtpPass = enc.encryptedApiKey;
      updates.smtpPassIv = enc.apiKeyIv;
      updates.smtpPassTag = enc.apiKeyTag;
      updates.smtpPassLastFour = enc.apiKeyLastFour;
    }

    if (data.clearWhatsappToken) {
      updates.encryptedWhatsappToken = null;
      updates.whatsappTokenIv = null;
      updates.whatsappTokenTag = null;
      updates.whatsappTokenLastFour = null;
    } else if (data.whatsappToken?.trim()) {
      const enc = encryptSecret(data.whatsappToken.trim());
      updates.encryptedWhatsappToken = enc.encryptedApiKey;
      updates.whatsappTokenIv = enc.apiKeyIv;
      updates.whatsappTokenTag = enc.apiKeyTag;
      updates.whatsappTokenLastFour = enc.apiKeyLastFour;
    }

    const updated = await prisma.outreachSettings.update({
      where: { userId: req.user.id },
      data: updates,
    });
    const today = await getTodaySentCounts(req.user.id);
    res.json({ settings: serializeOutreachSettings(updated), today });
  } catch (err) {
    next(err);
  }
});

// ---- Leads Stats & List ----
router.get('/leads/stats', async (req, res, next) => {
  try {
    const userId = req.user.id;
    const settings = await ensureOutreachSettings(userId);
    const today = await getTodaySentCounts(userId);

    const [statsRows, recentSearches] = await Promise.all([
      prisma.$queryRaw`
        SELECT
          (SELECT COUNT(*)::int FROM "Lead" WHERE "userId" = ${userId}) AS "total",
          (SELECT COUNT(*)::int FROM "Lead" WHERE "userId" = ${userId} AND "hasWebsite" = false AND "optedOut" = false) AS "noWebsite",
          (SELECT COUNT(*)::int FROM "Lead" WHERE "userId" = ${userId} AND "status" = 'new') AS "newLeads",
          (SELECT COUNT(*)::int FROM "Lead" WHERE "userId" = ${userId} AND "status" = 'contacted') AS "contacted",
          (SELECT COUNT(*)::int FROM "Lead" WHERE "userId" = ${userId} AND "status" = 'replied') AS "replied",
          (SELECT COUNT(*)::int FROM "Lead" WHERE "userId" = ${userId} AND "status" = 'won') AS "won",
          (SELECT COUNT(*)::int FROM "OutreachMessage" WHERE "userId" = ${userId} AND "status" = 'draft') AS "drafts",
          (SELECT COUNT(*)::int FROM "OutreachMessage" WHERE "userId" = ${userId} AND "status" = 'approved') AS "approved",
          (SELECT COUNT(*)::int FROM "OutreachMessage" WHERE "userId" = ${userId} AND "status" = 'failed') AS "failed"
      `,
      prisma.leadSearchLog.findMany({
        where: { userId },
        orderBy: { createdAt: 'desc' },
        take: 5,
      }),
    ]);

    const s = statsRows[0] || {};
    res.json({
      leads: {
        total: Number(s.total || 0),
        noWebsite: Number(s.noWebsite || 0),
        new: Number(s.newLeads || 0),
        contacted: Number(s.contacted || 0),
        replied: Number(s.replied || 0),
        won: Number(s.won || 0),
      },
      queue: {
        drafts: Number(s.drafts || 0),
        approved: Number(s.approved || 0),
        failed: Number(s.failed || 0),
      },
      today: {
        ...today,
        dailyEmailCap: settings.dailyEmailCap,
        dailyWhatsappCap: settings.dailyWhatsappCap,
        outreachEnabled: settings.outreachEnabled,
      },
      recentSearches,
    });
  } catch (err) {
    next(err);
  }
});

router.get('/leads', async (req, res, next) => {
  try {
    const search = typeof req.query.search === 'string' ? req.query.search.trim() : '';
    const status = typeof req.query.status === 'string' ? req.query.status.trim() : '';
    const noWebsite = req.query.noWebsite === 'true';
    const categoryParam =
      typeof req.query.category === 'string' ? req.query.category.trim() : '';
    const cityParam =
      typeof req.query.city === 'string' ? req.query.city.trim().toLowerCase() : '';
    const categories = categoryParam ? resolveCategories(categoryParam) : [];

    const where = {
      userId: req.user.id,
      ...(status && status !== 'all' ? { status } : {}),
      ...(noWebsite ? { hasWebsite: false } : {}),
      ...(cityParam
        ? { city: { equals: cityParam, mode: 'insensitive' } }
        : {}),
      ...(search
        ? {
            OR: [
              { businessName: { contains: search, mode: 'insensitive' } },
              { category: { contains: search, mode: 'insensitive' } },
              { city: { contains: search, mode: 'insensitive' } },
              { email: { contains: search, mode: 'insensitive' } },
              { phone: { contains: search, mode: 'insensitive' } },
            ],
          }
        : {}),
    };

    let leads = await prisma.lead.findMany({
      where,
      orderBy: [{ priorityScore: 'desc' }, { updatedAt: 'desc' }],
      include: {
        _count: { select: { messages: true } },
      },
    });
    if (categories.length > 0) {
      leads = leads.filter((l) =>
        categories.some((c) => matchesCategory(l.category, c)),
      );
    }

    res.json({
      leads: sortLeadsForDisplay(leads).map((l) => ({
        ...serializeLead(l),
        messageCount: l._count.messages,
      })),
      scope: {
        categories: categories.map((c) => c.label),
        city: cityParam,
      },
    });
  } catch (err) {
    next(err);
  }
});

router.post('/leads', async (req, res, next) => {
  try {
    const data = parseBody(createLeadSchema, req, res);
    if (!data) return;

    const websiteUrl = normalizeWebsiteUrl(data.websiteUrl || '');
    const phone = normalizeIndianPhone(data.phone || '');
    const hasWebsite = Boolean(websiteUrl);
    const priorityScore = computeLeadScore({
      hasWebsite,
      websiteUrl,
      phone,
      email: data.email,
      rating: data.rating ?? null,
      reviewCount: data.reviewCount ?? null,
    });

    const lead = await prisma.lead.create({
      data: {
        userId: req.user.id,
        source: 'manual',
        businessName: data.businessName,
        category: data.category || '',
        address: data.address || '',
        city: data.city || '',
        phone,
        email: data.email || '',
        websiteUrl,
        hasWebsite,
        rating: data.rating ?? null,
        reviewCount: data.reviewCount ?? null,
        notes: data.notes || '',
        priorityScore,
      },
    });

    res.status(201).json({ lead: serializeLead(lead) });
  } catch (err) {
    next(err);
  }
});

router.post('/leads/import-csv', async (req, res, next) => {
  try {
    const data = parseBody(importCsvSchema, req, res);
    if (!data) return;

    let parsed;
    try {
      parsed = parseLeadsCsv(data.csvText);
    } catch (err) {
      return res.status(400).json({ error: err.message });
    }

    if (parsed.length === 0) {
      return res.status(400).json({ error: 'No valid lead rows found in CSV.' });
    }

    const existing = await prisma.lead.findMany({
      where: { userId: req.user.id },
      select: { businessName: true, city: true },
    });
    const seen = new Set(existing.map(leadNameKey));

    let added = 0;
    let skipped = 0;

    for (const row of parsed.slice(0, 250)) {
      const dedupeKey = leadNameKey(row);
      if (seen.has(dedupeKey)) {
        skipped += 1;
        continue;
      }
      seen.add(dedupeKey);

      const websiteUrl = normalizeWebsiteUrl(row.websiteUrl);
      const hasWebsite = Boolean(websiteUrl);
      await prisma.lead.create({
        data: {
          userId: req.user.id,
          source: 'csv',
          businessName: row.businessName,
          category: row.category,
          address: row.address,
          city: row.city,
          phone: row.phone,
          email: row.email,
          websiteUrl,
          hasWebsite,
          rating: row.rating,
          reviewCount: row.reviewCount,
          notes: row.notes,
          priorityScore: computeLeadScore({
            hasWebsite,
            websiteUrl,
            phone: row.phone,
            email: row.email,
            rating: row.rating,
            reviewCount: row.reviewCount,
          }),
        },
      });
      added += 1;
    }

    res.status(201).json({ added, skipped, totalParsed: parsed.length });
  } catch (err) {
    next(err);
  }
});

router.post('/leads/discover-free', async (req, res, next) => {
  try {
    const data = parseBody(discoverSchema, req, res);
    if (!data) return;

    const phoneOnly = Boolean(data.phoneOnly);
    // In phone-verified mode never drop a real number just because the business has a website.
    const noWebsite = phoneOnly ? false : Boolean(data.onlyNoWebsite);
    const limit = Math.min(
      phoneOnly ? 25 : 100,
      data.maxResults || (phoneOnly ? 25 : 100),
    );
    const sources = [];
    const sourceNotes = [];
    const mergeIn = (incoming) => {
      const seenNames = new Set(results.map((r) => leadNameKey(r)));
      const seenPhones = new Set(
        results.map((r) => parseIndianPhone(r.phone).e164).filter(Boolean),
      );
      for (const item of incoming) {
        if (results.length >= limit) break;
        const nameKey = leadNameKey(item);
        const phoneKey = parseIndianPhone(item.phone).e164;
        if (seenNames.has(nameKey) || (phoneKey && seenPhones.has(phoneKey))) continue;
        seenNames.add(nameKey);
        if (phoneKey) seenPhones.add(phoneKey);
        results.push(item);
      }
    };

    // Stage 1: free OpenStreetMap (only contact-tagged shops in phone-verified mode).
    let results = await searchFreeOpenStreetMap({
      query: data.query,
      location: data.location,
      maxResults: phoneOnly ? Math.max(limit, 40) : limit,
      onlyNoWebsite: noWebsite,
      contactOnly: phoneOnly,
    });
    if (results.length > 0) sources.push('OpenStreetMap');

    // Stage 2: free keyless IndiaRestros for Indian food categories (published phones).
    if (phoneOnly && results.length < limit) {
      const foodLeads = await searchIndiaRestros({
        query: data.query,
        location: data.location,
        // Fetch extra to absorb duplicates with OSM before capping at `limit`.
        maxResults: Math.min(50, limit + 15),
        onlyNoWebsite: noWebsite,
      });
      if (foodLeads.length > 0) {
        mergeIn(foodLeads);
        sources.push('IndiaRestros');
      }
    }

    // Stage 3: optional free Foursquare key (500 free Pro calls/month, no card).
    if (phoneOnly && results.length < limit && data.foursquareKey) {
      const { leads: fsqLeads, report: fsqReport } = await searchFoursquarePlaces({
        apiKey: data.foursquareKey,
        query: data.query,
        location: data.location,
        maxResults: Math.min(50, limit + 15),
        onlyNoWebsite: noWebsite,
      });
      if (fsqLeads.length > 0) {
        mergeIn(fsqLeads);
        sources.push('Foursquare');
      } else {
        const reason = fsqReport.error
          ? fsqReport.error
          : fsqReport.rawCount > 0
            ? `Foursquare returned ${fsqReport.rawCount} places but ${fsqReport.withPhoneCount} had a published phone`
            : 'Foursquare returned no matching places';
        sourceNotes.push(reason);
      }
    }

    if (phoneOnly) {
      results = sortLeadsForDisplay(
        results.filter((l) => Boolean(String(l.phone || '').trim())),
      ).slice(0, limit);
    }

    const { added, duplicates, enriched, savedLeads } = await saveDiscoveredResults(
      req.user.id,
      results,
      phoneOnly && sources.includes('IndiaRestros') && !sources.includes('OpenStreetMap')
        ? 'indiarestros'
        : 'openstreetmap',
    );
    const settings = await ensureOutreachSettings(req.user.id);
    const autoContacts = await autoEnrichContacts({
      userId: req.user.id,
      query: data.query,
      location: data.location,
      apiKey: resolveOutreachRuntime(settings).googlePlacesKey,
    });

    await prisma.leadSearchLog.create({
      data: {
        userId: req.user.id,
        query: `${data.query}${phoneOnly ? ' (25 verified numbers)' : ' (Free OSM)'}`,
        location: data.location,
        onlyNoWebsite: noWebsite,
        resultsCount: results.length,
        newLeadsAdded: added,
      },
    });

    res.json({
      source: phoneOnly ? 'verified-phones' : 'openstreetmap',
      sources,
      sourceNotes,
      phoneOnly,
      withPhoneCount: results.filter((l) => Boolean(l.phone)).length,
      resultsCount: results.length,
      added,
      enriched,
      duplicates,
      autoContacts,
      leads: savedLeads.map(serializeLead),
    });
  } catch (err) {
    if (err.status) {
      return res.status(err.status).json({ error: err.message, code: err.code });
    }
    next(err);
  }
});

router.post('/leads/discover', async (req, res, next) => {
  try {
    const data = parseBody(discoverSchema, req, res);
    if (!data) return;

    const settings = await ensureOutreachSettings(req.user.id);
    const runtime = resolveOutreachRuntime(settings);

    const results = await searchGooglePlaces({
      apiKey: runtime.googlePlacesKey,
      query: data.query,
      location: data.location,
      maxResults: data.maxResults || 100,
      onlyNoWebsite: Boolean(data.onlyNoWebsite),
    });

    const { added, duplicates, enriched, savedLeads } = await saveDiscoveredResults(
      req.user.id,
      results,
      'google_places',
    );
    const autoContacts = await autoEnrichContacts({
      userId: req.user.id,
      query: data.query,
      location: data.location,
      apiKey: runtime.googlePlacesKey,
    });

    await prisma.leadSearchLog.create({
      data: {
        userId: req.user.id,
        query: data.query,
        location: data.location,
        onlyNoWebsite: Boolean(data.onlyNoWebsite),
        resultsCount: results.length,
        newLeadsAdded: added,
      },
    });

    res.json({
      resultsCount: results.length,
      added,
      enriched,
      duplicates,
      autoContacts,
      leads: savedLeads.map(serializeLead),
    });
  } catch (err) {
    if (err.status) {
      return res.status(err.status).json({ error: err.message, code: err.code });
    }
    next(err);
  }
});

router.patch('/leads/:id', async (req, res, next) => {
  try {
    const data = parseBody(updateLeadSchema, req, res);
    if (!data) return;

    const existing = await prisma.lead.findFirst({
      where: { id: req.params.id, userId: req.user.id },
    });
    if (!existing) return res.status(404).json({ error: 'Lead not found.' });

    const websiteUrl =
      data.websiteUrl !== undefined ? normalizeWebsiteUrl(data.websiteUrl) : existing.websiteUrl;
    const hasWebsite = Boolean(websiteUrl);
    const phone =
      data.phone !== undefined ? normalizeIndianPhone(data.phone) : existing.phone;
    const email = data.email !== undefined ? data.email : existing.email;
    const rating = data.rating !== undefined ? data.rating : existing.rating;
    const reviewCount = data.reviewCount !== undefined ? data.reviewCount : existing.reviewCount;

    const optedOut =
      data.optedOut !== undefined
        ? data.optedOut
        : data.status === 'opted_out'
          ? true
          : existing.optedOut;

    const updated = await prisma.lead.update({
      where: { id: existing.id },
      data: {
        ...(data.businessName !== undefined ? { businessName: data.businessName } : {}),
        ...(data.category !== undefined ? { category: data.category } : {}),
        ...(data.address !== undefined ? { address: data.address } : {}),
        ...(data.city !== undefined ? { city: data.city } : {}),
        phone,
        email,
        websiteUrl,
        hasWebsite,
        rating,
        reviewCount,
        ...(data.notes !== undefined ? { notes: data.notes } : {}),
        ...(data.status !== undefined ? { status: data.status } : optedOut ? { status: 'opted_out' } : {}),
        optedOut,
        optedOutAt: optedOut ? existing.optedOutAt || new Date() : null,
        priorityScore: computeLeadScore({ hasWebsite, websiteUrl, phone, email, rating, reviewCount }),
      },
    });

    if (optedOut) {
      await prisma.outreachMessage.updateMany({
        where: { leadId: existing.id, userId: req.user.id, status: { in: ['draft', 'approved'] } },
        data: { status: 'cancelled', error: 'Lead opted out.' },
      });
    }

    res.json({ lead: serializeLead(updated) });
  } catch (err) {
    next(err);
  }
});

const enrichAllSchema = z.object({
  categories: z.array(z.string().trim().max(120)).max(12).optional(),
  category: z.string().trim().max(120).optional(),
  city: z.string().trim().max(120).optional(),
});

router.post('/leads/enrich-all', async (req, res, next) => {
  try {
    const data = parseBody(enrichAllSchema, req, res);
    if (!data) return;
    const settings = await ensureOutreachSettings(req.user.id);
    const runtime = resolveOutreachRuntime(settings);
    const result = await autoEnrichContacts({
      userId: req.user.id,
      categoryFilters: data.categories?.length
        ? data.categories
        : data.category
          ? [data.category]
          : [],
      cityFilter: data.city || '',
      apiKey: runtime.googlePlacesKey,
    });
    res.json(result);
  } catch (err) {
    next(err);
  }
});

router.post('/leads/enrich', async (req, res, next) => {
  try {
    const data = parseBody(enrichSchema, req, res);
    if (!data) return;

    const leads = await prisma.lead.findMany({
      where: { id: { in: data.leadIds }, userId: req.user.id },
    });
    if (leads.length === 0) {
      return res.status(404).json({ error: 'No matching leads found.' });
    }

    const settings = await ensureOutreachSettings(req.user.id);
    const googlePlacesKey = resolveOutreachRuntime(settings).googlePlacesKey;

    let updatedCount = 0;
    let foundEmails = 0;
    let foundPhones = 0;
    let foundWebsites = 0;
    const results = [];

    // Run up to 8 public contact lookups in parallel
    let cursor = 0;
    const worker = async () => {
      while (cursor < leads.length) {
        const lead = leads[cursor++];
        const enriched = await enrichLeadContacts(lead, { googlePlacesKey });
        if (enriched.changed) {
          await prisma.lead.update({
            where: { id: lead.id },
            data: {
              email: enriched.email,
              phone: enriched.phone,
              websiteUrl: enriched.websiteUrl,
              hasWebsite: Boolean(enriched.websiteUrl),
              priorityScore: enriched.priorityScore,
            },
          });
          updatedCount += 1;
          if (enriched.foundEmail) foundEmails += 1;
          if (enriched.foundPhone) foundPhones += 1;
          if (enriched.foundWebsite) foundWebsites += 1;
        }
        results.push({
          leadId: lead.id,
          businessName: lead.businessName,
          changed: enriched.changed,
          foundEmail: enriched.foundEmail,
          foundPhone: enriched.foundPhone,
          foundWebsite: enriched.foundWebsite,
          sources: enriched.sources,
        });
      }
    };

    await Promise.all(
      Array.from({ length: Math.min(8, leads.length) }, () => worker()),
    );

    res.json({
      checked: leads.length,
      updatedCount,
      foundEmails,
      foundPhones,
      foundWebsites,
      results,
    });
  } catch (err) {
    next(err);
  }
});

router.delete('/leads/:id', async (req, res, next) => {
  try {
    const existing = await prisma.lead.findFirst({
      where: { id: req.params.id, userId: req.user.id },
    });
    if (!existing) return res.status(404).json({ error: 'Lead not found.' });

    await prisma.lead.delete({ where: { id: existing.id } });
    res.json({ ok: true });
  } catch (err) {
    next(err);
  }
});

// ---- Outreach Queue & AI Drafting ----
router.get('/outreach/queue', async (req, res, next) => {
  try {
    const status = typeof req.query.status === 'string' ? req.query.status.trim() : '';
    const channel = typeof req.query.channel === 'string' ? req.query.channel.trim() : '';

    const messages = await prisma.outreachMessage.findMany({
      where: {
        userId: req.user.id,
        ...(status && status !== 'all' ? { status } : {}),
        ...(channel && channel !== 'all' ? { channel } : {}),
      },
      orderBy: [{ updatedAt: 'desc' }],
      include: {
        lead: {
          select: {
            id: true,
            businessName: true,
            category: true,
            city: true,
            email: true,
            phone: true,
            websiteUrl: true,
            hasWebsite: true,
            status: true,
            optedOut: true,
          },
        },
      },
    });

    const settings = await ensureOutreachSettings(req.user.id);
    const today = await getTodaySentCounts(req.user.id);

    res.json({
      messages: messages.map((m) => {
        const parsedPhone = parseIndianPhone(m.lead.phone);
        return {
          ...m,
          lead: {
            ...m.lead,
            phone: parsedPhone.formatted || m.lead.phone || '',
            telUrl: parsedPhone.telUrl,
            phoneType: parsedPhone.phoneType,
          },
          whatsappUrl: m.channel === 'whatsapp' ? buildWhatsappLink(m.lead.phone, m.body) : null,
        };
      }),
      today: {
        ...today,
        dailyEmailCap: settings.dailyEmailCap,
        dailyWhatsappCap: settings.dailyWhatsappCap,
        outreachEnabled: settings.outreachEnabled,
      },
    });
  } catch (err) {
    next(err);
  }
});

router.post('/outreach/generate', async (req, res, next) => {
  try {
    const data = parseBody(generateSchema, req, res);
    if (!data) return;

    const [aiConfig, outreachSettings, leads] = await Promise.all([
      ensureActiveConfig(req.user.id),
      ensureOutreachSettings(req.user.id),
      prisma.lead.findMany({
        where: { id: { in: data.leadIds }, userId: req.user.id, optedOut: false },
      }),
    ]);

    if (leads.length === 0) {
      return res.status(400).json({ error: 'No eligible (non-opted-out) leads selected.' });
    }

    const aiRuntime = resolveProviderRuntime(aiConfig);
    const useTemplate = data.mode === 'template';
    const createdMessages = [];
    const errors = [];

    const jobs = [];
    for (const lead of leads) {
      for (const channel of data.channels) {
        jobs.push({ lead, channel });
      }
    }

    // Run up to 4 AI pitch generations in parallel for ~3-4x faster batch drafting
    const CONCURRENCY = useTemplate ? 12 : 4;
    let cursor = 0;
    const worker = async () => {
      while (cursor < jobs.length) {
        const idx = cursor++;
        const { lead, channel } = jobs[idx];
        try {
          const draft = useTemplate
            ? buildTemplateDraft({
                lead,
                outreachSettings,
                channel,
                sequenceStep: data.sequenceStep || 1,
              })
            : await generateOutreachDraft({
                aiRuntime,
                lead,
                outreachSettings,
                channel,
                sequenceStep: data.sequenceStep || 1,
              });

          const msg = await prisma.outreachMessage.create({
            data: {
              userId: req.user.id,
              leadId: lead.id,
              channel,
              subject: draft.subject,
              body: draft.body,
              status: 'draft',
              sequenceStep: data.sequenceStep || 1,
            },
            include: { lead: true },
          });
          createdMessages.push(msg);

          if (lead.status === 'new') {
            await prisma.lead.update({
              where: { id: lead.id },
              data: { status: 'drafted' },
            });
          }
        } catch (err) {
          if (err.code === 'AI_NOT_CONFIGURED') {
            throw err;
          }
          errors.push({ leadId: lead.id, businessName: lead.businessName, channel, error: err.message });
        }
      }
    };

    try {
      await Promise.all(
        Array.from({ length: Math.min(CONCURRENCY, jobs.length) }, () => worker()),
      );
    } catch (err) {
      if (err.code === 'AI_NOT_CONFIGURED') {
        return res.status(400).json({ error: err.message, code: err.code });
      }
      throw err;
    }

    res.status(201).json({
      createdCount: createdMessages.length,
      messages: createdMessages,
      errors,
    });
  } catch (err) {
    next(err);
  }
});

router.patch('/outreach/messages/:id', async (req, res, next) => {
  try {
    const data = parseBody(updateMessageSchema, req, res);
    if (!data) return;

    const existing = await prisma.outreachMessage.findFirst({
      where: { id: req.params.id, userId: req.user.id },
      include: { lead: true },
    });
    if (!existing) return res.status(404).json({ error: 'Message not found.' });
    if (existing.status === 'sent') {
      return res.status(400).json({ error: 'Sent messages cannot be modified.' });
    }
    if (data.status === 'approved' && existing.lead.optedOut) {
      return res.status(409).json({ error: 'Cannot approve a message for an opted-out lead.' });
    }

    const updated = await prisma.outreachMessage.update({
      where: { id: existing.id },
      data: {
        ...(data.subject !== undefined ? { subject: data.subject } : {}),
        ...(data.body !== undefined ? { body: data.body } : {}),
        ...(data.status !== undefined
          ? {
              status: data.status,
              approvedAt: data.status === 'approved' ? new Date() : existing.approvedAt,
            }
          : {}),
      },
      include: { lead: true },
    });

    if (data.status === 'approved' && ['new', 'drafted'].includes(existing.lead.status)) {
      await prisma.lead.update({
        where: { id: existing.leadId },
        data: { status: 'approved' },
      });
    }

    res.json({
      message: {
        ...updated,
        whatsappUrl: updated.channel === 'whatsapp' ? buildWhatsappLink(updated.lead.phone, updated.body) : null,
      },
    });
  } catch (err) {
    next(err);
  }
});

router.post('/outreach/messages/batch-approve', async (req, res, next) => {
  try {
    const data = parseBody(batchApproveSchema, req, res);
    if (!data) return;

    const result = await prisma.outreachMessage.updateMany({
      where: {
        id: { in: data.messageIds },
        userId: req.user.id,
        status: 'draft',
        lead: { optedOut: false },
      },
      data: { status: 'approved', approvedAt: new Date() },
    });

    res.json({ approvedCount: result.count });
  } catch (err) {
    next(err);
  }
});

router.post('/outreach/messages/:id/mark-sent', async (req, res, next) => {
  try {
    const existing = await prisma.outreachMessage.findFirst({
      where: { id: req.params.id, userId: req.user.id },
      include: { lead: true },
    });
    if (!existing) return res.status(404).json({ error: 'Message not found.' });
    if (existing.lead.optedOut) {
      return res.status(409).json({ error: 'This lead has opted out.' });
    }

    const updated = await prisma.outreachMessage.update({
      where: { id: existing.id },
      data: {
        status: 'sent',
        approvedAt: existing.approvedAt || new Date(),
        sentAt: new Date(),
        providerMessageId: 'manual-whatsapp',
        error: null,
      },
      include: { lead: true },
    });

    await prisma.lead.update({
      where: { id: existing.leadId },
      data: {
        status: ['replied', 'won'].includes(existing.lead.status)
          ? existing.lead.status
          : 'contacted',
        lastContactedAt: new Date(),
      },
    });

    res.json({
      message: {
        ...updated,
        whatsappUrl:
          updated.channel === 'whatsapp' ? buildWhatsappLink(updated.lead.phone, updated.body) : null,
      },
    });
  } catch (err) {
    next(err);
  }
});

router.post('/outreach/messages/:id/send', async (req, res, next) => {
  try {
    const sent = await sendApprovedMessage({ userId: req.user.id, messageId: req.params.id });
    res.json({ message: sent });
  } catch (err) {
    res.status(err.status || 500).json({ error: err.message, code: err.code });
  }
});

router.post('/outreach/send-approved', async (req, res, next) => {
  try {
    const data = parseBody(sendBatchSchema, req, res);
    if (!data) return;

    const settings = await ensureOutreachSettings(req.user.id);
    if (!settings.outreachEnabled) {
      return res.status(403).json({
        error: 'Sending is paused. Enable "Automated Sending" in Outreach → Setup & API Keys first.',
        code: 'OUTREACH_PAUSED',
      });
    }

    const approved = await prisma.outreachMessage.findMany({
      where: {
        userId: req.user.id,
        status: 'approved',
        ...(data.channel && data.channel !== 'all' ? { channel: data.channel } : {}),
      },
      orderBy: { approvedAt: 'asc' },
      take: data.limit || 10,
      select: { id: true },
    });

    if (approved.length === 0) {
      return res.json({ sentCount: 0, failedCount: 0, results: [] });
    }

    const results = [];
    let sentCount = 0;
    let failedCount = 0;
    const delayMs = Math.min(3000, Math.max(0, (settings.minDelaySeconds || 0) * 1000));

    for (let i = 0; i < approved.length; i += 1) {
      try {
        await sendApprovedMessage({ userId: req.user.id, messageId: approved[i].id });
        sentCount += 1;
        results.push({ id: approved[i].id, ok: true });
      } catch (err) {
        failedCount += 1;
        results.push({ id: approved[i].id, ok: false, error: err.message, code: err.code });
        if (err.code === 'DAILY_CAP_REACHED' || err.code === 'OUTREACH_PAUSED') break;
      }

      if (i < approved.length - 1 && delayMs > 0) {
        await new Promise((r) => setTimeout(r, delayMs));
      }
    }

    res.json({ sentCount, failedCount, results });
  } catch (err) {
    next(err);
  }
});

router.delete('/outreach/messages/:id', async (req, res, next) => {
  try {
    const existing = await prisma.outreachMessage.findFirst({
      where: { id: req.params.id, userId: req.user.id },
    });
    if (!existing) return res.status(404).json({ error: 'Message not found.' });

    await prisma.outreachMessage.delete({ where: { id: existing.id } });
    res.json({ ok: true });
  } catch (err) {
    next(err);
  }
});

router.get('/outreach/export', async (req, res, next) => {
  try {
    const leads = sortLeadsForDisplay(
      await prisma.lead.findMany({
        where: { userId: req.user.id },
        orderBy: [{ priorityScore: 'desc' }, { updatedAt: 'desc' }],
      }),
    );

    const escape = (val, isPhone = false) => {
      let s = String(val ?? '');
      // Mitigate CSV formula injection in spreadsheet apps without breaking +91 phone numbers
      if (!isPhone && /^[=@\t\r]/.test(s)) s = `'${s}`;
      else if (/^[-+]/.test(s) && !isPhone && !/^\+\d[\d\s-]*$/.test(s)) s = `'${s}`;
      return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
    };

    const header = [
      'businessName',
      'category',
      'address',
      'city',
      'phone',
      'email',
      'websiteUrl',
      'hasWebsite',
      'rating',
      'reviewCount',
      'googleMapsUrl',
      'priorityScore',
      'status',
      'optedOut',
      'notes',
    ].join(',');

    const lines = leads.map((l) => {
      const normalized = serializeLead(l);
      return [
        [normalized.businessName, false],
        [normalized.category, false],
        [normalized.address, false],
        [normalized.city, false],
        [normalized.phone, true],
        [normalized.email, false],
        [normalized.websiteUrl, false],
        [normalized.hasWebsite, false],
        [normalized.rating ?? '', false],
        [normalized.reviewCount ?? '', false],
        [normalized.googleMapsUrl, false],
        [normalized.priorityScore, false],
        [normalized.status, false],
        [normalized.optedOut, false],
        [normalized.notes, false],
      ]
        .map(([v, isPhone]) => escape(v, isPhone))
        .join(',');
    });

    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', 'attachment; filename="lok-industries-leads.csv"');
    res.send([header, ...lines].join('\n'));
  } catch (err) {
    next(err);
  }
});

export default router;
