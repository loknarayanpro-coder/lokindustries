import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { AnimatePresence, motion } from 'framer-motion';
import {
  Download,
  ExternalLink,
  Mail,
  MapPin,
  MessageCircle,
  Phone,
  PhoneCall,
  Plus,
  Search,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { apiFetch } from '../lib/api';
import { NICHE_PRESETS, matchesLeadCategory, canonicalizeCategory } from '../lib/leadCategories';
import { useAuth } from '../context/AuthContext';

const PHONE_TYPE_LABEL = {
  mobile: 'Mobile · WA',
  landline: 'Landline',
  tollfree: 'Toll-Free',
  international: 'Intl',
};

const STATUS_DOT = {
  new: '#7c786c',
  drafted: '#f5c518',
  approved: '#f5c518',
  contacted: '#52c48a',
  replied: '#52c48a',
  won: '#52c48a',
  not_interested: '#636369',
  opted_out: '#e5484d',
};

const CSV_TEMPLATE =
  'businessName,category,city,phone,email,websiteUrl,rating,notes\nBright Smile Dental,Dentist,Austin,+15125550199,hello@brightsmile.example,,4.8,No website listed\nApex Auto Detail,Auto Detailing,Austin,+15125550144,info@apexdetail.example,https://apexdetail.example,4.6,Outdated mobile page';

export function LeadsPage() {
  const navigate = useNavigate();
  const { provider } = useAuth();
  const [leads, setLeads] = useState([]);
  const [stats, setStats] = useState(null);
  const [outreachSettings, setOutreachSettings] = useState(null);
  const [loading, setLoading] = useState(true);

  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');
  const [categoryFilters, setCategoryFilters] = useState([]);
  const [cityFilter, setCityFilter] = useState('');
  const [onlyNoWebsiteFilter, setOnlyNoWebsiteFilter] = useState(false);
  const [onlyWithContactFilter, setOnlyWithContactFilter] = useState(false);

  const [selectedIds, setSelectedIds] = useState(new Set());
  const [activePanel, setActivePanel] = useState('discover');
  const [feedback, setFeedback] = useState(null);
  // null = no leads requested yet; leads stay hidden until a search or explicit "Show saved leads".
  const [displayScope, setDisplayScope] = useState(null);
  const fetchedScopeRef = useRef(undefined);
  const [foursquareKey, setFoursquareKey] = useState(
    () => localStorage.getItem('lok.foursquareKey') || '',
  );

  const [discoverForm, setDiscoverForm] = useState({
    query: '',
    location: '',
    maxResults: 25,
    onlyNoWebsite: true,
    phoneOnly: true, // default: 25 leads that actually have a published phone number
    provider: 'free', // defaults to 100% free sources (no paid API key needed!)
  });
  const [discovering, setDiscovering] = useState(false);
  const [mapQuery, setMapQuery] = useState('');
  const [mapDark, setMapDark] = useState(true);

  const [addForm, setAddForm] = useState({
    businessName: '',
    category: '',
    city: '',
    phone: '',
    email: '',
    websiteUrl: '',
    rating: '',
    notes: '',
  });
  const [adding, setAdding] = useState(false);

  const [csvText, setCsvText] = useState('');
  const [importing, setImporting] = useState(false);

  const [generating, setGenerating] = useState(false);
  const [enriching, setEnriching] = useState(false);
  const [sequenceStep, setSequenceStep] = useState(1);
  const [draftMode, setDraftMode] = useState(provider?.configured ? 'ai' : 'template');
  const [editingContact, setEditingContact] = useState(null); // { id, field: 'email'|'phone', value }

  useEffect(() => {
    if (provider?.configured) {
      setDraftMode((prev) => (prev === 'template' ? 'ai' : prev));
    }
  }, [provider?.configured]);

  const fetchLeads = useCallback(
    async (scope, overrides = {}) => {
      try {
        const q = overrides.search ?? search;
        const status = overrides.status ?? statusFilter;
        const noSite = overrides.noWebsiteOnly ?? onlyNoWebsiteFilter;
        const qs = new URLSearchParams();
        if (q.trim()) qs.set('search', q.trim());
        if (status && status !== 'all') qs.set('status', status);
        if (noSite) qs.set('noWebsite', 'true');
        if (scope?.categories?.length) qs.set('category', scope.categories.join(', '));
        if (scope?.city) qs.set('city', scope.city);

        const [leadsRes, statsRes, settingsRes] = await Promise.all([
          apiFetch(`/leads${qs.toString() ? `?${qs.toString()}` : ''}`),
          apiFetch('/leads/stats'),
          apiFetch('/outreach/settings'),
        ]);
        setLeads(leadsRes.leads || []);
        setStats(statsRes);
        setOutreachSettings(settingsRes.settings);
        fetchedScopeRef.current = scope;
      } catch (err) {
        setFeedback({ type: 'error', text: err.message || 'Could not load leads' });
      } finally {
        setLoading(false);
      }
    },
    [search, statusFilter, onlyNoWebsiteFilter],
  );

  const loadAll = useCallback(() => fetchLeads(displayScope), [fetchLeads, displayScope]);

  // On open, show only the dashboard stats/settings — never dump the full lead list.
  useEffect(() => {
    let active = true;
    Promise.all([apiFetch('/leads/stats'), apiFetch('/outreach/settings')])
      .then(([statsRes, settingsRes]) => {
        if (active) {
          setStats(statsRes);
          setOutreachSettings(settingsRes.settings);
        }
      })
      .catch(() => {})
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    if (!displayScope || fetchedScopeRef.current === displayScope) return undefined;
    const timer = setTimeout(() => fetchLeads(displayScope), 180);
    return () => clearTimeout(timer);
  }, [displayScope, fetchLeads]);

  const visibleLeads = useMemo(
    () =>
      leads.filter((l) => {
        if (onlyWithContactFilter && !l.phone && !l.email) return false;
        if (
          categoryFilters.length > 0 &&
          !categoryFilters.some((label) => matchesLeadCategory(l.category, label))
        ) {
          return false;
        }
        if (cityFilter && String(l.city || '').trim().toLowerCase() !== cityFilter) return false;
        return true;
      }),
    [leads, onlyWithContactFilter, categoryFilters, cityFilter],
  );

  const availableCities = useMemo(
    () =>
      [...new Set(leads.map((l) => String(l.city || '').trim()).filter(Boolean))].sort((a, b) =>
        a.localeCompare(b),
      ),
    [leads],
  );

  const availableCategories = useMemo(
    () =>
      [...new Set(leads.map((l) => canonicalizeCategory(l.category)))].sort((a, b) =>
        a.localeCompare(b),
      ),
    [leads],
  );

  const selectedNiches = useMemo(
    () =>
      discoverForm.query
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean),
    [discoverForm.query],
  );

  const toggleNiche = (niche) => {
    setDiscoverForm((f) => {
      const parts = f.query
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean);
      const next = parts.includes(niche) ? parts.filter((p) => p !== niche) : [...parts, niche];
      return { ...f, query: next.join(', ') };
    });
  };

  const toggleSelect = (id) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const toggleSelectAll = () => {
    const eligible = visibleLeads.filter((l) => !l.optedOut);
    if (selectedIds.size === eligible.length && eligible.length > 0) {
      setSelectedIds(new Set());
    } else {
      setSelectedIds(new Set(eligible.map((l) => l.id)));
    }
  };

  const handleDiscover = async (e) => {
    e.preventDefault();
    setDiscovering(true);
    setFeedback(null);
    // Immediately point the live embedded Google Map to the exact query & city
    const combinedQuery = [discoverForm.query.trim(), discoverForm.location.trim()]
      .filter(Boolean)
      .join(' in ');
    if (combinedQuery) setMapQuery(combinedQuery);
    try {
      const endpoint = discoverForm.provider === 'google' ? '/leads/discover' : '/leads/discover-free';
      const phoneOnly = discoverForm.provider === 'free' && discoverForm.phoneOnly;
      const label =
        discoverForm.provider === 'google'
          ? 'Google Places'
          : phoneOnly
            ? 'Free phone-verified search'
            : 'OpenStreetMap (Free)';
      const res = await apiFetch(endpoint, {
        method: 'POST',
        body: {
          query: discoverForm.query,
          location: discoverForm.location,
          maxResults: Number(phoneOnly ? 25 : discoverForm.maxResults),
          onlyNoWebsite: phoneOnly ? false : discoverForm.onlyNoWebsite,
          phoneOnly,
          ...(phoneOnly && foursquareKey.trim()
            ? { foursquareKey: foursquareKey.trim() }
            : {}),
        },
      });
      // Keep the lead table scoped to exactly what the owner just searched.
      const nextScope = {
        categories: selectedNiches.map((n) => canonicalizeCategory(n)),
        city: discoverForm.location.trim().toLowerCase(),
      };
      setCategoryFilters(nextScope.categories);
      setCityFilter(nextScope.city);
      setSearch('');
      setStatusFilter('all');
      setOnlyNoWebsiteFilter(false);
      setDisplayScope(nextScope);
      await fetchLeads(nextScope, {
        search: '',
        status: 'all',
        noWebsiteOnly: false,
      });
      const ac = res.autoContacts || {};
      const contactNote = [
        ac.phonesFound ? `${ac.phonesFound} phone(s)` : '',
        ac.websitesFound ? `${ac.websitesFound} website(s)` : '',
        ac.emailsFound ? `${ac.emailsFound} email(s)` : '',
      ]
        .filter(Boolean)
        .join(', ');
      setFeedback({
        type: 'success',
        text: `${label} returned ${res.resultsCount}${phoneOnly ? ` (${res.withPhoneCount ?? res.resultsCount} with phone)` : ''} results for "${discoverForm.query.trim()}" in ${discoverForm.location.trim()}: ${res.added} added, ${res.enriched || 0} updated, ${res.duplicates} skipped${
          phoneOnly && res.sources?.length ? ` · sources: ${res.sources.join(' + ')}` : ''
        }${res.sourceNotes?.length ? ` · ${res.sourceNotes.join(' · ')}` : ''}${contactNote ? ` · auto-collected ${contactNote}` : ''}`,
      });
    } catch (err) {
      setFeedback({ type: 'error', text: err.message });
    } finally {
      setDiscovering(false);
    }
  };

  const handleShowSavedLeads = async () => {
    const nextScope = { categories: [], city: '' };
    setCategoryFilters([]);
    setCityFilter('');
    setSearch('');
    setStatusFilter('all');
    setOnlyNoWebsiteFilter(false);
    setDisplayScope(nextScope);
    await fetchLeads(nextScope, {
      search: '',
      status: 'all',
      noWebsiteOnly: false,
    });
  };

  const handleAddLead = async (e) => {
    e.preventDefault();
    setAdding(true);
    setFeedback(null);
    try {
      await apiFetch('/leads', {
        method: 'POST',
        body: { ...addForm, rating: addForm.rating ? Number(addForm.rating) : null },
      });
      setAddForm({
        businessName: '',
        category: '',
        city: '',
        phone: '',
        email: '',
        websiteUrl: '',
        rating: '',
        notes: '',
      });
      setFeedback({ type: 'success', text: 'Lead added' });
      if (displayScope) await loadAll();
    } catch (err) {
      setFeedback({ type: 'error', text: err.message });
    } finally {
      setAdding(false);
    }
  };

  const handleCsvImport = async (e) => {
    e.preventDefault();
    setImporting(true);
    setFeedback(null);
    try {
      const res = await apiFetch('/leads/import-csv', {
        method: 'POST',
        body: { csvText },
      });
      setCsvText('');
      setFeedback({
        type: 'success',
        text: `Imported ${res.added} leads (${res.skipped} duplicates skipped)`,
      });
      if (displayScope) await loadAll();
    } catch (err) {
      setFeedback({ type: 'error', text: err.message });
    } finally {
      setImporting(false);
    }
  };

  const handleCsvFile = (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => setCsvText(String(reader.result || ''));
    reader.readAsText(file);
  };

  const handleStatusChange = async (leadId, newStatus) => {
    try {
      await apiFetch(`/leads/${leadId}`, {
        method: 'PATCH',
        body: { status: newStatus, ...(newStatus === 'opted_out' ? { optedOut: true } : {}) },
      });
      await loadAll();
    } catch (err) {
      setFeedback({ type: 'error', text: err.message });
    }
  };

  const handleDeleteLead = async (leadId) => {
    try {
      await apiFetch(`/leads/${leadId}`, { method: 'DELETE' });
      setSelectedIds((prev) => {
        const next = new Set(prev);
        next.delete(leadId);
        return next;
      });
      await loadAll();
    } catch (err) {
      setFeedback({ type: 'error', text: err.message });
    }
  };

  const handleGenerate = async (leadIds, channels, overrideMode) => {
    if (!leadIds.length) return;
    setGenerating(true);
    setFeedback(null);
    const chosenMode = overrideMode || draftMode;
    try {
      const res = await apiFetch('/outreach/generate', {
        method: 'POST',
        body: {
          leadIds: leadIds.slice(0, 15),
          channels,
          sequenceStep,
          mode: chosenMode,
        },
      });
      const errNote = res.errors?.length ? ` · ${res.errors.length} failed` : '';
      setFeedback({
        type: res.createdCount > 0 ? 'success' : 'error',
        text: `Created ${res.createdCount} ${chosenMode === 'template' ? 'template' : 'AI'} draft(s)${errNote}`,
      });
      setSelectedIds(new Set());
      await loadAll();
      if (res.createdCount > 0) setTimeout(() => navigate('/outreach'), 450);
    } catch (err) {
      setFeedback({ type: 'error', text: err.message });
    } finally {
      setGenerating(false);
    }
  };

  const handleEnrich = async (leadIds) => {
    if (!leadIds.length) return;
    setEnriching(true);
    setFeedback(null);
    try {
      const res = await apiFetch('/leads/enrich', {
        method: 'POST',
        body: { leadIds: leadIds.slice(0, 20) },
      });
      setFeedback({
        type: res.updatedCount > 0 ? 'success' : 'error',
        text:
          res.updatedCount > 0
            ? `Found ${res.foundPhones} phone(s), ${res.foundEmails} email(s), ${res.foundWebsites || 0} website(s) across ${res.checked} checked lead(s)`
            : `No public phone or email listed online for the ${res.checked} checked lead(s) — tap Google Search on the row to look up manually`,
      });
      await loadAll();
    } catch (err) {
      setFeedback({ type: 'error', text: err.message });
    } finally {
      setEnriching(false);
    }
  };

  const handleEnrichAll = async () => {
    setEnriching(true);
    setFeedback(null);
    try {
      const res = await apiFetch('/leads/enrich-all', {
        method: 'POST',
        body: {
          categories: categoryFilters,
          city: cityFilter,
        },
      });
      const parts = [
        res.phonesFound ? `${res.phonesFound} phone(s)` : '',
        res.emailsFound ? `${res.emailsFound} email(s)` : '',
        res.websitesFound ? `${res.websitesFound} website(s)` : '',
      ].filter(Boolean);
      const keyHint = res.needsGoogleKey
        ? ' · Add a Google Places API key in Outreach → Setup to unlock the rest'
        : '';
      setFeedback({
        type: parts.length > 0 ? 'success' : 'error',
        text: parts.length > 0
          ? `Auto-collected ${parts.join(', ')} across ${res.checked} scoped lead(s)${keyHint}`
          : `No new public contacts found for ${res.checked} scoped lead(s)${keyHint}`,
      });
      await loadAll();
    } catch (err) {
      setFeedback({ type: 'error', text: err.message });
    } finally {
      setEnriching(false);
    }
  };

  const handleSaveInlineContact = async () => {
    if (!editingContact) return;
    const { id, field, value } = editingContact;
    setEditingContact(null);
    try {
      await apiFetch(`/leads/${id}`, {
        method: 'PATCH',
        body: { [field]: value.trim() },
      });
      await loadAll();
    } catch (err) {
      setFeedback({ type: 'error', text: err.message });
    }
  };

  return (
    <div className="mx-auto max-w-[1440px] space-y-6 p-6 pb-28 md:p-8 md:pb-28">
      {/* Header */}
      <div className="flex flex-col justify-between gap-4 border-b border-[#f5c518]/20 pb-6 sm:flex-row sm:items-end">
        <div>
          <h1 className="font-display text-4xl font-bold uppercase leading-none tracking-[0.04em] text-[#f5f3ed]">
            Client Leads
          </h1>
          <p className="mt-1.5 text-sm text-[#a6a295]">
            Discover by category & city from Free OpenStreetMap or Google Places — only matching leads, contact-ready first
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <a
            href="/api/outreach/export"
            className="inline-flex h-9 items-center gap-2 rounded-lg border border-[#f5c518]/28 bg-[#0c0b08] px-3.5 text-xs text-[#f5f3ed] transition-colors duration-150 hover:bg-[#17150f]"
          >
            <Download className="h-4 w-4 text-[#a6a295]" strokeWidth={1.5} />
            Export CSV
          </a>
          <Link
            to="/outreach"
            className="inline-flex h-9 items-center gap-2 rounded-lg gold-btn hud-chamfer-sm px-4 text-xs transition-colors duration-150 hover:bg-[#ffcf29]"
          >
            Outreach queue
            <span className="tabular font-mono text-xs opacity-70">
              {(stats?.queue?.drafts || 0) + (stats?.queue?.approved || 0)}
            </span>
          </Link>
        </div>
      </div>

      {/* 4 compact stat cards */}
      <section className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <div className="rounded-xl border border-[#f5c518]/20 bg-[#0c0b08] p-5">
          <div className="text-xs text-[#7c786c]">Total leads</div>
          <div className="tabular mt-2 text-[28px] font-medium leading-none text-[#f5f3ed]">
            {stats?.leads?.total ?? 0}
          </div>
          <div className="mt-2 text-xs text-[#a6a295]">{stats?.leads?.new ?? 0} new</div>
        </div>
        <div className="rounded-xl border border-[#f5c518]/20 bg-[#0c0b08] p-5">
          <div className="flex items-center gap-2 text-xs text-[#7c786c]">
            <span className="h-1.5 w-1.5 rounded-full bg-[#f5c518]" />
            No website
          </div>
          <div className="tabular mt-2 text-[28px] font-medium leading-none text-[#f5f3ed]">
            {stats?.leads?.noWebsite ?? 0}
          </div>
          <div className="mt-2 text-xs text-[#a6a295]">Primary targets</div>
        </div>
        <div className="rounded-xl border border-[#f5c518]/20 bg-[#0c0b08] p-5">
          <div className="text-xs text-[#7c786c]">Contacted</div>
          <div className="tabular mt-2 text-[28px] font-medium leading-none text-[#f5f3ed]">
            {stats?.leads?.contacted ?? 0}
          </div>
          <div className="mt-2 text-xs text-[#a6a295]">
            {stats?.leads?.replied ?? 0} replied · {stats?.leads?.won ?? 0} won
          </div>
        </div>
        <div className="rounded-xl border border-[#f5c518]/20 bg-[#0c0b08] p-5">
          <div className="text-xs text-[#7c786c]">Sent today</div>
          <div className="tabular mt-2 text-[28px] font-medium leading-none text-[#f5f3ed]">
            {(stats?.today?.emailSentToday ?? 0) + (stats?.today?.whatsappSentToday ?? 0)}
          </div>
          <div className="mt-2 text-xs text-[#a6a295]">
            Of {(stats?.today?.dailyEmailCap ?? 25) + (stats?.today?.dailyWhatsappCap ?? 20)} cap
          </div>
        </div>
      </section>

      {feedback && (
        <div
          className={`flex items-center justify-between gap-3 rounded-lg border px-4 py-2.5 text-xs ${
            feedback.type === 'success'
              ? 'border-[#52c48a]/30 bg-[#52c48a]/10 text-[#9ae0be]'
              : 'border-[#e5484d]/30 bg-[#e5484d]/10 text-[#f3a3a6]'
          }`}
        >
          <span>{feedback.text}</span>
          <button type="button" onClick={() => setFeedback(null)} className="opacity-70 hover:opacity-100">
            <X className="h-4 w-4" strokeWidth={1.5} />
          </button>
        </div>
      )}

      {/* Acquisition panel */}
      <section className="rounded-xl border border-[#f5c518]/20 bg-[#0c0b08] p-5">
        <div className="mb-4 flex flex-wrap gap-1 border-b border-[#f5c518]/20 pb-3">
          {[
            { id: 'discover', label: 'Find Businesses', icon: Search },
            { id: 'add', label: 'Manual entry', icon: Plus },
            { id: 'csv', label: 'Import CSV', icon: Upload },
          ].map(({ id, label, icon: Icon }) => (
            <button
              key={id}
              type="button"
              onClick={() => setActivePanel(activePanel === id ? null : id)}
              className={`relative inline-flex h-8 items-center gap-2 rounded-lg px-3 text-xs transition-colors duration-150 ${
                activePanel === id
                  ? 'font-medium text-[#050504]'
                  : 'text-[#a6a295] hover:text-[#f5f3ed]'
              }`}
            >
              {activePanel === id && (
                <motion.span
                  layoutId="leads-acq-pill"
                  transition={{ type: 'spring', stiffness: 420, damping: 32 }}
                  className="absolute inset-0 rounded-lg bg-[#f5c518]"
                  aria-hidden="true"
                />
              )}
              <Icon className="relative z-10 h-4 w-4" strokeWidth={1.5} />
              <span className="relative z-10">{label}</span>
            </button>
          ))}
        </div>

        {activePanel === 'discover' && (
          <form onSubmit={handleDiscover} className="space-y-4">
            {/* Free OpenStreetMap vs Google Places switcher */}
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="inline-flex rounded border border-[#f5c518]/25 bg-[#050504] p-0.5 text-xs">
                <button
                  type="button"
                  onClick={() => setDiscoverForm((f) => ({ ...f, provider: 'free' }))}
                  className={`rounded px-3 py-1 font-medium transition-colors ${
                    discoverForm.provider === 'free'
                      ? 'bg-[#f5c518] text-[#050504]'
                      : 'text-[#a6a295] hover:text-[#f5f3ed]'
                  }`}
                >
                  Free Search (No API Key)
                </button>
                <button
                  type="button"
                  onClick={() => setDiscoverForm((f) => ({ ...f, provider: 'google' }))}
                  className={`rounded px-3 py-1 font-medium transition-colors ${
                    discoverForm.provider === 'google'
                      ? 'bg-[#f5c518] text-[#050504]'
                      : 'text-[#a6a295] hover:text-[#f5f3ed]'
                  }`}
                >
                  Google Places API
                </button>
              </div>
              <span className="font-mono text-[11px] text-[#7c786c]">
                {discoverForm.provider === 'free'
                  ? 'OpenStreetMap + IndiaRestros · free, no card'
                  : 'Requires Google Cloud Places API (New) key'}
              </span>
            </div>

            {discoverForm.provider === 'free' && (
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() =>
                    setDiscoverForm((f) => ({
                      ...f,
                      phoneOnly: true,
                      maxResults: 25,
                      onlyNoWebsite: false,
                    }))
                  }
                  className={`rounded border px-3 py-1 text-xs transition-colors ${
                    discoverForm.phoneOnly
                      ? 'border-[#52c48a]/60 bg-[#52c48a]/15 text-[#52c48a]'
                      : 'border-[#f5c518]/20 bg-[#050504] text-[#a6a295] hover:text-[#f5f3ed]'
                  }`}
                >
                  25 verified phone numbers (Free)
                </button>
                <button
                  type="button"
                  onClick={() =>
                    setDiscoverForm((f) => ({
                      ...f,
                      phoneOnly: false,
                      maxResults: 100,
                      onlyNoWebsite: true,
                    }))
                  }
                  className={`rounded border px-3 py-1 text-xs transition-colors ${
                    !discoverForm.phoneOnly
                      ? 'border-[#f5c518]/60 bg-[#f5c518]/15 text-[#f5c518]'
                      : 'border-[#f5c518]/20 bg-[#050504] text-[#a6a295] hover:text-[#f5f3ed]'
                  }`}
                >
                  Up to 100 results (any contact)
                </button>
                {discoverForm.phoneOnly && (
                  <span className="text-[11px] text-[#7c786c]">
                    Only real published numbers — no blank rows
                  </span>
                )}
              </div>
            )}

            {discoverForm.provider === 'free' && discoverForm.phoneOnly && (
              <div className="rounded-lg border border-[#52c48a]/25 bg-[#030302] px-3.5 py-3 text-xs text-[#a6a295]">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span>
                    <strong className="text-[#52c48a]">Free phone sources:</strong> OpenStreetMap +
                    IndiaRestros need no key. For Gyms, Dentists, Salons & other non-food niches,
                    add a free Foursquare <strong>Service API Key</strong> (500 calls/month, no
                    card) to reach 25 numbers.
                  </span>
                  <a
                    href="https://docs.foursquare.com/developer/docs/manage-service-api-keys"
                    target="_blank"
                    rel="noreferrer"
                    className="shrink-0 text-[#f5f3ed] underline underline-offset-4"
                  >
                    Free Service API Key steps ↗
                  </a>
                </div>
                <div className="mt-2.5 flex flex-wrap items-center gap-2">
                  <input
                    type="password"
                    value={foursquareKey}
                    onChange={(e) => {
                      setFoursquareKey(e.target.value);
                      localStorage.setItem('lok.foursquareKey', e.target.value.trim());
                    }}
                    placeholder="Optional free Foursquare Service API key"
                    className="h-8 min-w-[240px] flex-1 rounded border border-[#f5c518]/25 bg-[#0c0b08] px-2.5 font-mono text-xs text-[#f5f3ed] placeholder:text-[#7c786c] focus:border-[#f5c518]"
                  />
                  <Link
                    to="/outreach?tab=settings"
                    className="inline-flex h-8 items-center text-xs text-[#a6a295] underline underline-offset-4 hover:text-[#f5f3ed]"
                  >
                    Google key (optional)
                  </Link>
                </div>
                {foursquareKey.trim().startsWith('fsq3') && (
                  <div className="mt-2 rounded border border-[#d99b38]/50 bg-[#d99b38]/10 px-2.5 py-2 leading-relaxed text-[#f5c518]">
                    Your key starts with <code>fsq3…</code> — that&apos;s Foursquare&apos;s old
                    legacy API key, which Foursquare retired in May 2026. Fix in 3 steps: 1) Open
                    your project in the{' '}
                    <a
                      href="https://foursquare.com/developers/login"
                      target="_blank"
                      rel="noreferrer"
                      className="underline underline-offset-4"
                    >
                      Foursquare Developer Console
                    </a>
                    , 2) go to <strong>API Settings → Service API Keys → Generate Service API Key</strong>
                    , 3) copy the new key and replace it above (free, no card).
                  </div>
                )}
              </div>
            )}

            <div className="space-y-1.5">
              <div className="text-[11px] font-mono text-[#7c786c]">
                Quick pick categories (select one or more):
              </div>
              <div className="flex flex-wrap gap-1.5">
                {NICHE_PRESETS.map(({ label }) => {
                  const active = selectedNiches.some(
                    (n) => n.toLowerCase() === label.toLowerCase(),
                  );
                  return (
                    <button
                      key={label}
                      type="button"
                      onClick={() => toggleNiche(label)}
                      aria-pressed={active}
                      className={`rounded border px-2.5 py-1 text-xs transition-colors ${
                        active
                          ? 'border-[#f5c518] bg-[#f5c518]/15 text-[#f5c518]'
                          : 'border-[#f5c518]/20 bg-[#050504] text-[#a6a295] hover:border-[#f5c518]/50 hover:text-[#f5f3ed]'
                      }`}
                    >
                      {label}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
              <div className="space-y-1.5">
                <label className="block text-xs text-[#a6a295]" htmlFor="gpQuery">
                  Categories / Niche
                </label>
                <input
                  id="gpQuery"
                  required
                  value={discoverForm.query}
                  onChange={(e) => setDiscoverForm((f) => ({ ...f, query: e.target.value }))}
                  placeholder="Gyms, Dentists"
                  className="h-9 w-full rounded-lg border border-[#f5c518]/22 bg-[#030302] px-3 text-sm text-[#f5f3ed] placeholder:text-[#7c786c] focus:border-[#f5c518]"
                />
              </div>
              <div className="space-y-1.5">
                <label className="block text-xs text-[#a6a295]" htmlFor="gpLoc">
                  City
                </label>
                <input
                  id="gpLoc"
                  required
                  value={discoverForm.location}
                  onChange={(e) => setDiscoverForm((f) => ({ ...f, location: e.target.value }))}
                  placeholder="Bengaluru"
                  className="h-9 w-full rounded-lg border border-[#f5c518]/22 bg-[#030302] px-3 text-sm text-[#f5f3ed] placeholder:text-[#7c786c] focus:border-[#f5c518]"
                />
              </div>
              <div className="space-y-1.5">
                <label className="block text-xs text-[#a6a295]" htmlFor="gpMax">
                  Max results {discoverForm.phoneOnly && discoverForm.provider === 'free' ? '(verified phones)' : ''}
                </label>
                <input
                  id="gpMax"
                  type="number"
                  min="1"
                  max={discoverForm.phoneOnly && discoverForm.provider === 'free' ? 25 : 100}
                  value={discoverForm.maxResults}
                  onChange={(e) => setDiscoverForm((f) => ({ ...f, maxResults: e.target.value }))}
                  className="tabular h-9 w-full rounded-lg border border-[#f5c518]/22 bg-[#030302] px-3 font-mono text-sm text-[#f5f3ed] focus:border-[#f5c518]"
                />
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3">
              <label
                className={`inline-flex items-center gap-2 text-xs ${
                  discoverForm.phoneOnly && discoverForm.provider === 'free'
                    ? 'cursor-not-allowed text-[#7c786c]'
                    : 'cursor-pointer text-[#a6a295]'
                }`}
                title={
                  discoverForm.phoneOnly && discoverForm.provider === 'free'
                    ? 'Off in 25-number mode so gyms/shops with real phone numbers are not dropped'
                    : undefined
                }
              >
                <input
                  type="checkbox"
                  disabled={discoverForm.phoneOnly && discoverForm.provider === 'free'}
                  checked={
                    discoverForm.phoneOnly && discoverForm.provider === 'free'
                      ? false
                      : discoverForm.onlyNoWebsite
                  }
                  onChange={(e) =>
                    setDiscoverForm((f) => ({ ...f, onlyNoWebsite: e.target.checked }))
                  }
                  className="h-4 w-4 accent-[#f5c518]"
                />
                Only businesses without a website
                {discoverForm.phoneOnly && discoverForm.provider === 'free' && (
                  <span className="text-[11px]">(off in phone-number mode)</span>
                )}
              </label>

              <button
                type="submit"
                disabled={discovering}
                className="inline-flex h-9 items-center gap-2 rounded-lg gold-btn hud-chamfer-sm px-4 text-xs transition-colors duration-150 hover:bg-[#ffcf29] disabled:opacity-50"
              >
                {discovering ? 'Searching' : 'Search & Show on Map'}
              </button>
            </div>

            {/* Live Interactive Google Maps Viewer (no API key required!) */}
            {mapQuery && (
              <div className="hud-panel hud-reticle mt-4 overflow-hidden rounded-lg">
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#f5c518]/20 bg-[#080806] px-3.5 py-2 text-xs">
                  <div className="flex items-center gap-2 font-mono text-[11px] text-[#f5c518]">
                    <span className="h-1.5 w-1.5 rounded-full bg-[#52c48a]" />
                    <span className="truncate">GOOGLE MAPS · {mapQuery.toUpperCase()}</span>
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => setMapDark((d) => !d)}
                      className="rounded border border-[#f5c518]/25 bg-[#0c0b08] px-2 py-1 font-mono text-[10px] uppercase text-[#a6a295] hover:text-[#f5c518]"
                    >
                      {mapDark ? 'Standard Map' : 'Dark HUD Map'}
                    </button>
                    <a
                      href={`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(mapQuery)}`}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 rounded border border-[#f5c518]/30 bg-[#f5c518]/12 px-2.5 py-1 font-mono text-[10px] uppercase text-[#f5c518] hover:bg-[#f5c518]/22"
                    >
                      Open Full Map
                      <ExternalLink className="h-3 w-3" />
                    </a>
                    <button
                      type="button"
                      onClick={() => setMapQuery('')}
                      className="rounded p-1 text-[#7c786c] hover:text-[#f5f3ed]"
                      title="Hide map"
                    >
                      <X className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
                <div className="relative h-[320px] w-full bg-[#050504] sm:h-[380px]">
                  <iframe
                    title={`Google Maps search for ${mapQuery}`}
                    src={`https://maps.google.com/maps?q=${encodeURIComponent(mapQuery)}&t=&z=13&ie=UTF8&iwloc=&output=embed`}
                    loading="lazy"
                    referrerPolicy="no-referrer-when-downgrade"
                    className="h-full w-full border-0 transition-all duration-300"
                    style={
                      mapDark
                        ? { filter: 'invert(92%) hue-rotate(180deg) contrast(0.95) saturate(0.8)' }
                        : undefined
                    }
                    allowFullScreen
                  />
                </div>
              </div>
            )}
          </form>
        )}

        {activePanel === 'add' && (
          <form onSubmit={handleAddLead} className="grid grid-cols-1 gap-3 md:grid-cols-3">
            <input
              required
              placeholder="Business name"
              value={addForm.businessName}
              onChange={(e) => setAddForm((f) => ({ ...f, businessName: e.target.value }))}
              className="h-9 rounded-lg border border-[#f5c518]/22 bg-[#030302] px-3 text-sm text-[#f5f3ed] placeholder:text-[#7c786c] focus:border-[#f5c518]"
            />
            <input
              placeholder="Category"
              value={addForm.category}
              onChange={(e) => setAddForm((f) => ({ ...f, category: e.target.value }))}
              className="h-9 rounded-lg border border-[#f5c518]/22 bg-[#030302] px-3 text-sm text-[#f5f3ed] placeholder:text-[#7c786c] focus:border-[#f5c518]"
            />
            <input
              placeholder="City"
              value={addForm.city}
              onChange={(e) => setAddForm((f) => ({ ...f, city: e.target.value }))}
              className="h-9 rounded-lg border border-[#f5c518]/22 bg-[#030302] px-3 text-sm text-[#f5f3ed] placeholder:text-[#7c786c] focus:border-[#f5c518]"
            />
            <input
              placeholder="Phone"
              value={addForm.phone}
              onChange={(e) => setAddForm((f) => ({ ...f, phone: e.target.value }))}
              className="h-9 rounded-lg border border-[#f5c518]/22 bg-[#030302] px-3 font-mono text-sm text-[#f5f3ed] placeholder:font-sans placeholder:text-[#7c786c] focus:border-[#f5c518]"
            />
            <input
              type="email"
              placeholder="Email"
              value={addForm.email}
              onChange={(e) => setAddForm((f) => ({ ...f, email: e.target.value }))}
              className="h-9 rounded-lg border border-[#f5c518]/22 bg-[#030302] px-3 text-sm text-[#f5f3ed] placeholder:text-[#7c786c] focus:border-[#f5c518]"
            />
            <input
              placeholder="Website URL (blank if none)"
              value={addForm.websiteUrl}
              onChange={(e) => setAddForm((f) => ({ ...f, websiteUrl: e.target.value }))}
              className="h-9 rounded-lg border border-[#f5c518]/22 bg-[#030302] px-3 text-sm text-[#f5f3ed] placeholder:text-[#7c786c] focus:border-[#f5c518]"
            />
            <input
              placeholder="Notes"
              value={addForm.notes}
              onChange={(e) => setAddForm((f) => ({ ...f, notes: e.target.value }))}
              className="h-9 rounded-lg border border-[#f5c518]/22 bg-[#030302] px-3 text-sm text-[#f5f3ed] placeholder:text-[#7c786c] focus:border-[#f5c518] md:col-span-2"
            />
            <button
              type="submit"
              disabled={adding}
              className="h-9 rounded-lg gold-btn hud-chamfer-sm px-4 text-xs transition-colors duration-150 hover:bg-[#ffcf29] disabled:opacity-50"
            >
              {adding ? 'Saving' : 'Save lead'}
            </button>
          </form>
        )}

        {activePanel === 'csv' && (
          <form onSubmit={handleCsvImport} className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-[#a6a295]">
              <span>Paste CSV or choose a file with a businessName column</span>
              <div className="flex items-center gap-3">
                <button
                  type="button"
                  onClick={() => setCsvText(CSV_TEMPLATE)}
                  className="text-[#f5f3ed] underline underline-offset-4"
                >
                  Load sample
                </button>
                <label className="cursor-pointer rounded-lg border border-[#f5c518]/28 bg-[#17150f] px-3 py-1.5 text-xs text-[#f5f3ed] hover:bg-[#1f1c12]">
                  Choose file
                  <input type="file" accept=".csv,text/csv" onChange={handleCsvFile} className="hidden" />
                </label>
              </div>
            </div>
            <textarea
              required
              rows={5}
              value={csvText}
              onChange={(e) => setCsvText(e.target.value)}
              placeholder={CSV_TEMPLATE}
              className="w-full rounded-lg border border-[#f5c518]/22 bg-[#030302] p-3 font-mono text-xs text-[#f5f3ed] placeholder:text-[#636369] focus:border-[#f5c518]"
            />
            <div className="flex justify-end">
              <button
                type="submit"
                disabled={importing || !csvText.trim()}
                className="h-9 rounded-lg gold-btn hud-chamfer-sm px-4 text-xs transition-colors duration-150 hover:bg-[#ffcf29] disabled:opacity-50"
              >
                {importing ? 'Importing' : 'Import CSV'}
              </button>
            </div>
          </form>
        )}
      </section>

      {/* Filters */}
      <div className="flex flex-wrap items-center gap-2">
        <div className="relative min-w-[220px] flex-1">
          <Search
            className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#7c786c]"
            strokeWidth={1.5}
          />
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search"
            className="h-9 w-full rounded-lg border border-[#f5c518]/20 bg-[#0c0b08] pl-9 pr-3 text-sm text-[#f5f3ed] placeholder:text-[#7c786c] focus:border-[#f5c518]"
          />
        </div>

        <select
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
          className="h-9 rounded-lg border border-[#f5c518]/20 bg-[#0c0b08] px-3 text-xs text-[#f5f3ed] focus:border-[#f5c518]"
        >
          <option value="all">All statuses</option>
          <option value="new">New</option>
          <option value="drafted">Drafted</option>
          <option value="approved">Approved</option>
          <option value="contacted">Contacted</option>
          <option value="replied">Replied</option>
          <option value="won">Won</option>
          <option value="not_interested">Not interested</option>
          <option value="opted_out">Opted out</option>
        </select>

        <select
          value={categoryFilters.length === 1 ? categoryFilters[0] : 'all'}
          onChange={(e) =>
            setCategoryFilters(e.target.value === 'all' ? [] : [e.target.value])
          }
          className="h-9 rounded-lg border border-[#f5c518]/20 bg-[#0c0b08] px-3 text-xs text-[#f5f3ed] focus:border-[#f5c518]"
        >
          <option value="all">
            {categoryFilters.length > 1
              ? `${categoryFilters.length} categories selected`
              : 'All categories'}
          </option>
          {availableCategories.map((category) => (
            <option key={category} value={category}>
              {category}
            </option>
          ))}
        </select>

        <select
          value={cityFilter}
          onChange={(e) => setCityFilter(e.target.value)}
          className="h-9 rounded-lg border border-[#f5c518]/20 bg-[#0c0b08] px-3 text-xs text-[#f5f3ed] focus:border-[#f5c518]"
        >
          <option value="">All cities</option>
          {availableCities.map((city) => (
            <option key={city} value={city.toLowerCase()}>
              {city}
            </option>
          ))}
        </select>

        {(categoryFilters.length > 0 || cityFilter) && (
          <button
            type="button"
            onClick={handleShowSavedLeads}
            className="h-9 rounded-lg border border-[#f5c518]/40 bg-[#f5c518]/10 px-3 text-xs text-[#f5c518]"
          >
            Clear scope
          </button>
        )}

        <button
          type="button"
          onClick={() => setOnlyNoWebsiteFilter((v) => !v)}
          className={`h-9 rounded-lg border px-3 text-xs transition-colors duration-150 ${
            onlyNoWebsiteFilter
              ? 'border-[#f5c518]/50 bg-[#17150f] text-[#f5f3ed]'
              : 'border-[#f5c518]/20 bg-[#0c0b08] text-[#a6a295] hover:text-[#f5f3ed]'
          }`}
        >
          No site only
        </button>

        <button
          type="button"
          onClick={() => setOnlyWithContactFilter((v) => !v)}
          className={`h-9 rounded-lg border px-3 text-xs transition-colors duration-150 ${
            onlyWithContactFilter
              ? 'border-[#52c48a]/50 bg-[#52c48a]/12 text-[#9ae0be]'
              : 'border-[#f5c518]/20 bg-[#0c0b08] text-[#a6a295] hover:text-[#f5f3ed]'
          }`}
        >
          Has Phone / Email
        </button>

        <button
          type="button"
          disabled={enriching || discovering}
          onClick={handleEnrichAll}
          className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-[#52c48a]/45 bg-[#52c48a]/12 px-3 text-xs text-[#9ae0be] hover:bg-[#52c48a]/20 disabled:opacity-50"
        >
          <PhoneCall className="h-3.5 w-3.5" />
          {enriching ? 'Collecting…' : 'Get All Contacts'}
        </button>

        <button
          type="button"
          onClick={toggleSelectAll}
          className="h-9 rounded-lg border border-[#f5c518]/20 bg-[#0c0b08] px-3 text-xs text-[#a6a295] hover:text-[#f5f3ed]"
        >
          {selectedIds.size > 0 ? 'Clear' : 'Select all'}
        </button>

        {selectedIds.size > 0 && (
          <button
            type="button"
            disabled={enriching}
            onClick={() => handleEnrich([...selectedIds])}
            className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-[#f5c518]/40 bg-[#f5c518]/12 px-3 text-xs text-[#f5c518] hover:bg-[#f5c518]/20 disabled:opacity-50"
          >
            <PhoneCall className="h-3.5 w-3.5" />
            {enriching ? 'Scanning…' : `Find Contact (${Math.min(selectedIds.size, 20)})`}
          </button>
        )}
      </div>

      {(categoryFilters.length > 0 || cityFilter) && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[#f5c518]/25 bg-[#f5c518]/8 px-4 py-2 text-xs text-[#f5f3ed]">
          <span>
            Showing <strong className="tabular font-mono text-[#f5c518]">{visibleLeads.length}</strong> of{' '}
            <span className="tabular font-mono">{leads.length}</span> leads ·{' '}
            {categoryFilters.length > 0 ? categoryFilters.join(', ') : 'All categories'}
            {cityFilter ? ` · ${cityFilter}` : ''}
          </span>
          <button
            type="button"
            onClick={handleShowSavedLeads}
            className="text-[#f5c518] underline underline-offset-4"
          >
            Show all saved leads
          </button>
        </div>
      )}

      {/* Aligned tabular leads table */}
      {loading ? (
        <div className="space-y-2">
          <div className="h-14 rounded-lg bg-[#0c0b08]" />
          <div className="h-14 rounded-lg bg-[#0c0b08]" />
        </div>
      ) : !displayScope ? (
        <div className="rounded-xl border border-dashed border-[#f5c518]/22 bg-[#0c0b08] px-6 py-12 text-center">
          <p className="text-sm text-[#f5f3ed]">Leads are hidden until you ask</p>
          <p className="mt-1 text-xs text-[#7c786c]">
            Pick categories & city above and run a search, or load your saved leads on demand
          </p>
          <div className="mt-4 flex flex-wrap items-center justify-center gap-3">
            <button
              type="button"
              onClick={() => document.getElementById('gpQuery')?.scrollIntoView({ behavior: 'smooth' })}
              className="rounded-lg border border-[#f5c518]/45 bg-[#f5c518]/14 px-4 py-2 text-xs text-[#f5c518] hover:bg-[#f5c518]/22"
            >
              Search for businesses
            </button>
            <button
              type="button"
              onClick={handleShowSavedLeads}
              className="rounded-lg border border-[#f5c518]/25 bg-[#0c0b08] px-4 py-2 text-xs text-[#a6a295] hover:text-[#f5f3ed]"
            >
              Show saved leads ({stats?.leads?.total ?? 0})
            </button>
          </div>
        </div>
      ) : leads.length === 0 ? (
        <div className="rounded-xl border border-dashed border-[#f5c518]/22 bg-[#0c0b08] px-6 py-12 text-center">
          <p className="text-sm text-[#f5f3ed]">No leads found for this search</p>
          <button
            type="button"
            onClick={handleShowSavedLeads}
            className="mt-2 text-xs text-[#f5c518] underline underline-offset-4"
          >
            Show all saved leads ({stats?.leads?.total ?? 0})
          </button>
        </div>
      ) : visibleLeads.length === 0 ? (
        <div className="rounded-xl border border-dashed border-[#f5c518]/22 bg-[#0c0b08] px-6 py-12 text-center">
          <p className="text-sm text-[#f5f3ed]">No leads match the selected filters</p>
          <button
            type="button"
            onClick={handleShowSavedLeads}
            className="mt-2 text-xs text-[#f5c518] underline underline-offset-4"
          >
            Clear filters & show all saved leads
          </button>
        </div>
      ) : (
        <>
          {/* Mobile / Android card layout (no horizontal scroll!) */}
          <div className="space-y-3 md:hidden">
            {visibleLeads.map((lead) => {
              const isSelected = selectedIds.has(lead.id);
              return (
                <div
                  key={lead.id}
                  className={`hud-panel hud-chamfer-sm space-y-3 p-4 ${
                    isSelected ? 'border-[#f5c518]' : ''
                  }`}
                >
                  <div className="flex items-start justify-between gap-3">
                    <label className="flex min-w-0 flex-1 items-start gap-3">
                      <input
                        type="checkbox"
                        disabled={lead.optedOut}
                        checked={isSelected}
                        onChange={() => toggleSelect(lead.id)}
                        className="mt-1 h-5 w-5 shrink-0 accent-[#f5c518]"
                      />
                      <div className="min-w-0">
                        <div className="truncate font-display text-lg font-bold uppercase leading-tight text-[#f5f3ed]">
                          {lead.businessName}
                        </div>
                        <div className="mt-0.5 text-xs text-[#a6a295]">
                          {[lead.category, lead.city].filter(Boolean).join(' · ')}
                        </div>
                      </div>
                    </label>
                    <span className="tabular shrink-0 border border-[#f5c518]/30 bg-[#050504] px-2 py-0.5 font-mono text-xs text-[#f5c518]">
                      {lead.priorityScore}
                    </span>
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                    {lead.hasWebsite ? (
                      <a
                        href={lead.websiteUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 text-[#a6a295]"
                      >
                        Has site <ExternalLink className="h-3.5 w-3.5" />
                      </a>
                    ) : (
                      <span className="inline-flex items-center gap-1.5 font-medium text-[#f5c518]">
                        <span className="h-1.5 w-1.5 rounded-full bg-[#f5c518]" />
                        No website yet
                      </span>
                    )}
                    <select
                      value={lead.status}
                      onChange={(e) => handleStatusChange(lead.id, e.target.value)}
                      className="h-8 rounded border border-[#f5c518]/25 bg-[#050504] px-2 text-xs text-[#f5f3ed]"
                    >
                      <option value="new">New</option>
                      <option value="drafted">Drafted</option>
                      <option value="approved">Approved</option>
                      <option value="contacted">Contacted</option>
                      <option value="replied">Replied</option>
                      <option value="won">Won</option>
                      <option value="not_interested">Not interested</option>
                      <option value="opted_out">Opted out</option>
                    </select>
                  </div>

                  <div className="space-y-1 border-t border-[#f5c518]/12 pt-2 font-mono text-xs text-[#a6a295]">
                    {lead.address && (
                      <div className="flex items-start gap-1.5 font-sans text-[11px] text-[#7c786c]">
                        <MapPin className="mt-0.5 h-3 w-3 shrink-0" />
                        <span className="line-clamp-2">{lead.address}</span>
                      </div>
                    )}
                    <div className="truncate">{lead.email || 'No email'}</div>
                    <div className="flex flex-wrap items-center gap-2">
                      <span className={lead.phone ? 'text-[#f5f3ed]' : 'text-[#7c786c]'}>
                        {lead.phone || 'No phone'}
                      </span>
                      {lead.phone && PHONE_TYPE_LABEL[lead.phoneType] && (
                        <span className="rounded border border-[#f5c518]/25 bg-[#050504] px-1.5 py-0.5 font-mono text-[10px] text-[#f5c518]">
                          {PHONE_TYPE_LABEL[lead.phoneType]}
                        </span>
                      )}
                    </div>
                  </div>

                  <div className="grid grid-cols-2 gap-2">
                    {lead.telUrl ? (
                      <a
                        href={lead.telUrl}
                        className="flex h-10 items-center justify-center gap-1.5 border border-[#f5c518]/35 bg-[#f5c518]/10 text-xs font-medium text-[#f5c518]"
                      >
                        <Phone className="h-3.5 w-3.5" />
                        Call
                      </a>
                    ) : (
                      <button
                        type="button"
                        disabled={enriching}
                        onClick={() => handleEnrich([lead.id])}
                        className="flex h-10 items-center justify-center gap-1.5 border border-[#f5c518]/30 bg-[#050504] text-xs text-[#f5c518] disabled:opacity-50"
                      >
                        <PhoneCall className="h-3.5 w-3.5" />
                        {enriching ? 'Scanning' : 'Find Contact'}
                      </button>
                    )}
                    {!lead.optedOut && (
                      <button
                        type="button"
                        disabled={generating}
                        onClick={() => handleGenerate([lead.id], ['email', 'whatsapp'])}
                        className="gold-btn hud-chamfer-sm h-10 text-xs disabled:opacity-50"
                      >
                        Draft Pitch
                      </button>
                    )}
                    {lead.whatsappUrl && !lead.optedOut ? (
                      <a
                        href={lead.whatsappUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="flex h-10 items-center justify-center gap-1.5 border border-[#52c48a]/40 bg-[#52c48a]/12 text-xs font-medium text-[#9ae0be]"
                      >
                        <MessageCircle className="h-4 w-4" />
                        WhatsApp
                      </a>
                    ) : null}
                    {lead.googleMapsUrl && (
                      <a
                        href={lead.googleMapsUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className={`flex h-10 items-center justify-center gap-1.5 border border-[#f5c518]/20 bg-[#050504] text-xs text-[#a6a295] ${
                          lead.whatsappUrl && !lead.optedOut ? '' : 'col-span-2'
                        }`}
                      >
                        <MapPin className="h-3.5 w-3.5" />
                        Open in Maps
                      </a>
                    )}
                  </div>
                </div>
              );
            })}
          </div>

          {/* Desktop aligned tabular table */}
          <div className="hidden overflow-x-auto rounded-xl border border-[#f5c518]/20 bg-[#0c0b08] md:block">
          <table className="w-full min-w-[780px] border-collapse text-left text-sm">
            <thead>
              <tr className="border-b border-[#f5c518]/20 text-xs font-normal text-[#7c786c]">
                <th className="w-10 py-3 pl-4 pr-2 font-normal" />
                <th className="py-3 pr-4 font-normal">Business</th>
                <th className="py-3 pr-4 font-normal">Website</th>
                <th className="py-3 pr-4 font-normal">Contact</th>
                <th className="w-20 py-3 pr-4 text-right font-normal">Score</th>
                <th className="w-36 py-3 pr-4 font-normal">Status</th>
                <th className="w-40 py-3 pl-2 pr-4 text-right font-normal">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#f5c518]/12">
              {visibleLeads.map((lead) => {
                const isSelected = selectedIds.has(lead.id);
                return (
                  <tr
                    key={lead.id}
                    className={`transition-colors duration-150 ${
                      isSelected ? 'bg-[#17150f]' : 'hover:bg-[#14120c]'
                    }`}
                  >
                    <td className="py-3 pl-4 pr-2 align-middle">
                      <input
                        type="checkbox"
                        disabled={lead.optedOut}
                        checked={isSelected}
                        onChange={() => toggleSelect(lead.id)}
                        className="h-4 w-4 accent-[#f5c518]"
                        aria-label={`Select ${lead.businessName}`}
                      />
                    </td>
                    <td className="py-3 pr-4 align-middle">
                      <div className="font-medium text-[#f5f3ed]">{lead.businessName}</div>
                      <div className="mt-0.5 text-xs text-[#7c786c]">
                        {[lead.category, lead.city, typeof lead.rating === 'number' ? `${lead.rating} (${lead.reviewCount ?? 0})` : null]
                          .filter(Boolean)
                          .join(' · ')}
                      </div>
                      {lead.address && (
                        <div className="mt-0.5 max-w-[260px] truncate text-[11px] text-[#636369]" title={lead.address}>
                          {lead.address}
                        </div>
                      )}
                    </td>
                    <td className="py-3 pr-4 align-middle text-xs">
                      {lead.hasWebsite ? (
                        <a
                          href={lead.websiteUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 text-[#a6a295] hover:text-[#f5f3ed]"
                        >
                          Has site
                          <ExternalLink className="h-3.5 w-3.5" strokeWidth={1.5} />
                        </a>
                      ) : (
                        <span className="inline-flex items-center gap-1.5 text-[#f5f3ed]">
                          <span className="h-1.5 w-1.5 rounded-full bg-[#f5c518]" />
                          No site
                        </span>
                      )}
                    </td>
                    <td className="py-3 pr-4 align-middle font-mono text-xs text-[#a6a295]">
                      {editingContact?.id === lead.id && editingContact.field === 'email' ? (
                        <input
                          autoFocus
                          type="email"
                          value={editingContact.value}
                          onChange={(e) =>
                            setEditingContact((ec) => ({ ...ec, value: e.target.value }))
                          }
                          onBlur={handleSaveInlineContact}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter') handleSaveInlineContact();
                            if (e.key === 'Escape') setEditingContact(null);
                          }}
                          placeholder="name@business.com"
                          className="h-7 w-full rounded border border-[#f5c518] bg-[#050504] px-2 text-xs text-[#f5f3ed]"
                        />
                      ) : (
                        <button
                          type="button"
                          onClick={() =>
                            setEditingContact({
                              id: lead.id,
                              field: 'email',
                              value: lead.email || '',
                            })
                          }
                          title="Click to add or edit email"
                          className="block max-w-[200px] truncate text-left hover:text-[#f5c518]"
                        >
                          {lead.email || '+ Add email'}
                        </button>
                      )}
                      {editingContact?.id === lead.id && editingContact.field === 'phone' ? (
                        <input
                          autoFocus
                          type="text"
                          value={editingContact.value}
                          onChange={(e) =>
                            setEditingContact((ec) => ({ ...ec, value: e.target.value }))
                          }
                          onBlur={handleSaveInlineContact}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter') handleSaveInlineContact();
                            if (e.key === 'Escape') setEditingContact(null);
                          }}
                          placeholder="+91… or +1…"
                          className="mt-1 h-7 w-full rounded border border-[#f5c518] bg-[#050504] px-2 text-xs text-[#f5f3ed]"
                        />
                      ) : (
                        <div className="mt-0.5 flex flex-wrap items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() =>
                              setEditingContact({
                                id: lead.id,
                                field: 'phone',
                                value: lead.phone || '',
                              })
                            }
                            title="Click to add or edit phone / WhatsApp"
                            className={`text-left hover:text-[#f5c518] ${lead.phone ? 'text-[#f5f3ed]' : 'text-[#7c786c]'}`}
                          >
                            {lead.phone || '+ Add phone'}
                          </button>
                          {lead.phone && PHONE_TYPE_LABEL[lead.phoneType] && (
                            <span className="rounded border border-[#f5c518]/20 bg-[#050504] px-1.5 py-0.5 text-[10px] text-[#a6a295]">
                              {PHONE_TYPE_LABEL[lead.phoneType]}
                            </span>
                          )}
                        </div>
                      )}
                    </td>
                    <td className="tabular py-3 pr-4 text-right align-middle font-mono text-xs text-[#f5f3ed]">
                      {lead.priorityScore}
                    </td>
                    <td className="py-3 pr-4 align-middle">
                      <div className="flex items-center gap-2">
                        <span
                          className="h-1.5 w-1.5 shrink-0 rounded-full"
                          style={{ backgroundColor: STATUS_DOT[lead.status] || '#7c786c' }}
                        />
                        <select
                          value={lead.status}
                          onChange={(e) => handleStatusChange(lead.id, e.target.value)}
                          className="rounded border border-transparent bg-transparent py-1 text-xs text-[#f5f3ed] hover:bg-[#17150f] focus:border-[#f5c518]"
                        >
                          <option value="new">New</option>
                          <option value="drafted">Drafted</option>
                          <option value="approved">Approved</option>
                          <option value="contacted">Contacted</option>
                          <option value="replied">Replied</option>
                          <option value="won">Won</option>
                          <option value="not_interested">Not interested</option>
                          <option value="opted_out">Opted out</option>
                        </select>
                      </div>
                    </td>
                    <td className="py-3 pl-2 pr-4 text-right align-middle">
                      <div className="inline-flex items-center justify-end gap-1">
                        {lead.telUrl && (
                          <a
                            href={lead.telUrl}
                            title={`Call ${lead.phone}`}
                            className="flex h-7 w-7 items-center justify-center rounded-md border border-[#f5c518]/30 bg-[#f5c518]/10 text-[#f5c518] transition-colors hover:bg-[#f5c518]/20"
                          >
                            <Phone className="h-3.5 w-3.5" strokeWidth={1.6} />
                          </a>
                        )}
                        <button
                          type="button"
                          disabled={enriching}
                          onClick={() => handleEnrich([lead.id])}
                          title="Auto-find public phone & email"
                          className="flex h-7 w-7 items-center justify-center rounded-md border border-[#f5c518]/25 bg-[#050504] text-[#f5c518] transition-colors hover:bg-[#f5c518]/15 disabled:opacity-40"
                        >
                          <PhoneCall className="h-3.5 w-3.5" strokeWidth={1.6} />
                        </button>
                        {lead.googleMapsUrl && (
                          <a
                            href={lead.googleMapsUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            title="Open location in Google Maps"
                            className="flex h-7 w-7 items-center justify-center rounded-md text-[#7c786c] hover:bg-[#17150f] hover:text-[#f5c518]"
                          >
                            <MapPin className="h-3.5 w-3.5" strokeWidth={1.5} />
                          </a>
                        )}
                        {!lead.phone && !lead.email && (
                          <a
                            href={`https://www.google.com/search?q=${encodeURIComponent(`${lead.businessName} ${lead.city || ''} phone contact`)}`}
                            target="_blank"
                            rel="noopener noreferrer"
                            title="Search Google for phone / contact"
                            className="flex h-7 w-7 items-center justify-center rounded-md text-[#7c786c] hover:bg-[#17150f] hover:text-[#f5c518]"
                          >
                            <Search className="h-3.5 w-3.5" strokeWidth={1.5} />
                          </a>
                        )}
                        {!lead.optedOut && (
                          <button
                            type="button"
                            disabled={generating}
                            onClick={() => handleGenerate([lead.id], ['email', 'whatsapp'])}
                            className="h-7 rounded-md border border-[#f5c518]/22 bg-[#17150f] px-2.5 text-xs text-[#f5f3ed] transition-colors duration-150 hover:bg-[#1f1c12] disabled:opacity-50"
                          >
                            Draft
                          </button>
                        )}
                        {lead.whatsappUrl && !lead.optedOut && (
                          <a
                            href={lead.whatsappUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            title="Open in WhatsApp"
                            className="flex h-7 w-7 items-center justify-center rounded-md text-[#52c48a] hover:bg-[#52c48a]/15"
                          >
                            <MessageCircle className="h-4 w-4" strokeWidth={1.5} />
                          </a>
                        )}
                        <button
                          type="button"
                          onClick={() => handleDeleteLead(lead.id)}
                          title="Delete"
                          className="flex h-7 w-7 items-center justify-center rounded-md text-[#7c786c] hover:bg-[#e5484d]/15 hover:text-[#e5484d]"
                        >
                          <Trash2 className="h-4 w-4" strokeWidth={1.5} />
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        </>
      )}

      {/* Flat sticky batch bar */}
      <AnimatePresence>
        {selectedIds.size > 0 && (
          <motion.div
            initial={{ opacity: 0, y: 24, scale: 0.97 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 20, scale: 0.97 }}
            transition={{ type: 'spring', stiffness: 380, damping: 30 }}
            className="fixed bottom-20 left-1/2 z-30 flex w-[calc(100%-24px)] max-w-3xl -translate-x-1/2 flex-wrap items-center justify-between gap-3 rounded-xl border border-[#f5c518]/40 bg-[#0c0b08] px-4 py-3 shadow-[0_8px_24px_rgba(0,0,0,0.75)] lg:bottom-6"
          >
          <div className="flex flex-wrap items-center gap-2 text-xs">
            <span className="tabular font-medium text-[#f5f3ed]">{selectedIds.size} selected</span>
            <select
              value={draftMode}
              onChange={(e) => setDraftMode(e.target.value)}
              className="h-8 rounded-lg border border-[#f5c518]/25 bg-[#030302] px-2.5 text-xs text-[#f5c518]"
            >
              <option value="template">Instant Template (No key needed)</option>
              <option value="ai">AI Personalized</option>
            </select>
            <select
              value={sequenceStep}
              onChange={(e) => setSequenceStep(Number(e.target.value))}
              className="h-8 rounded-lg border border-[#f5c518]/22 bg-[#030302] px-2.5 text-xs text-[#f5f3ed]"
            >
              <option value={1}>Step 1 · Initial pitch</option>
              <option value={2}>Step 2 · Follow-up</option>
            </select>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={enriching}
              onClick={() => handleEnrich([...selectedIds])}
              className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-[#f5c518]/35 bg-[#f5c518]/12 px-3 text-xs font-medium text-[#f5c518] hover:bg-[#f5c518]/20 disabled:opacity-50"
            >
              <PhoneCall className="h-3.5 w-3.5" strokeWidth={1.6} />
              {enriching ? 'Scanning…' : 'Find Contacts'}
            </button>
            <button
              type="button"
              disabled={generating}
              onClick={() => handleGenerate([...selectedIds], ['email'])}
              className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-[#f5c518]/28 bg-[#17150f] px-3 text-xs text-[#f5f3ed] hover:bg-[#1f1c12] disabled:opacity-50"
            >
              <Mail className="h-4 w-4 text-[#a6a295]" strokeWidth={1.5} />
              Email
            </button>
            <button
              type="button"
              disabled={generating}
              onClick={() => handleGenerate([...selectedIds], ['whatsapp'])}
              className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-[#f5c518]/28 bg-[#17150f] px-3 text-xs text-[#f5f3ed] hover:bg-[#1f1c12] disabled:opacity-50"
            >
              <MessageCircle className="h-4 w-4 text-[#a6a295]" strokeWidth={1.5} />
              WhatsApp
            </button>
            <button
              type="button"
              disabled={generating}
              onClick={() => handleGenerate([...selectedIds], ['email', 'whatsapp'])}
              className="inline-flex h-8 items-center rounded-lg gold-btn hud-chamfer-sm px-3.5 text-xs hover:bg-[#ffcf29] disabled:opacity-50"
            >
              {generating ? 'Drafting' : 'Draft both'}
            </button>
          </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
