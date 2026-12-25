import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { motion } from 'framer-motion';
import { ArrowRight, Check, MessageSquare, Send, Settings, Target } from 'lucide-react';
import { apiFetch, formatRelativeTime } from '../lib/api';
import { FuturisticCanvas } from '../components/ui/FuturisticCanvas';
import { GoldGyroCenter } from '../components/ui/GoldGyroCenter';
import { AnimatedNumber } from '../components/ui/AnimatedNumber';

function PipelineChart({ pipeline }) {
  const rows = pipeline || [];
  const maxVal = Math.max(1, ...rows.map((r) => r.count));

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between border-b border-[#f5c518]/15 pb-3">
        <div>
          <h2 className="font-display text-lg font-bold uppercase tracking-[0.08em] text-[#f5f3ed]">
            Outreach Pipeline
          </h2>
          <p className="font-mono text-[11px] uppercase tracking-wider text-[#787364]">
            Live stage counts from SQLite
          </p>
        </div>
        <Link
          to="/leads"
          className="font-hud text-xs font-bold uppercase tracking-wider text-[#f5c518] hover:underline"
        >
          Manage Leads →
        </Link>
      </div>

      <div className="space-y-3">
        {rows.map((row) => {
          const pct = row.count === 0 ? 0 : Math.max(4, Math.round((row.count / maxVal) * 100));
          const isNoSite = row.key === 'no_site';
          const isWon = row.key === 'won';
          return (
            <div key={row.key} className="grid grid-cols-[96px_1fr_44px] items-center gap-3">
              <span className="font-hud text-xs font-semibold uppercase tracking-wider text-[#a8a391]">
                {row.label}
              </span>
              <div className="h-6 w-full overflow-hidden border border-[#f5c518]/15 bg-[#050504]">
                <motion.div
                  initial={{ scaleX: 0 }}
                  whileInView={{ scaleX: 1 }}
                  viewport={{ once: true }}
                  transition={{ duration: 0.55, ease: [0.22, 1, 0.36, 1] }}
                  className="h-full origin-left"
                  style={{
                    width: `${pct}%`,
                    backgroundColor: isNoSite ? '#f5c518' : isWon ? '#52c48a' : '#2f2b1c',
                  }}
                />
              </div>
              <span className="tabular text-right font-mono text-xs text-[#f5f3ed]">
                {row.count}
              </span>
            </div>
          );
        })}
      </div>
    </div>
  );
}

export function DashboardPage() {
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [now, setNow] = useState(() => new Date());

  useEffect(() => {
    const timer = setInterval(() => setNow(new Date()), 1000);
    return () => clearInterval(timer);
  }, []);

  useEffect(() => {
    let active = true;
    apiFetch('/dashboard')
      .then((res) => {
        if (active) setData(res);
      })
      .catch((err) => {
        if (active) setError(err.message || 'Could not load overview');
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  if (loading) {
    return (
      <div className="flex min-h-[70dvh] items-center justify-center bg-[#030302]">
        <div className="font-mono text-xs uppercase tracking-[0.2em] text-[#f5c518]">
          Loading telemetry…
        </div>
      </div>
    );
  }

  if (error) {
    return (
      <div className="mx-auto max-w-3xl p-8">
        <div className="border border-[#e5484d]/40 bg-[#e5484d]/10 p-4 text-sm text-[#f3a3a6]">
          {error}
        </div>
      </div>
    );
  }

  const aiReady = data.status.aiConfigured;
  const emailSent = data.counts.emailSentToday ?? 0;
  const emailCap = data.counts.dailyEmailCap ?? 25;
  const waSent = data.counts.whatsappSentToday ?? 0;
  const waCap = data.counts.dailyWhatsappCap ?? 20;
  const totalSent = emailSent + waSent;
  const totalCap = Math.max(1, emailCap + waCap);
  const capPct = Math.min(100, Math.round((totalSent / totalCap) * 100));

  const pipeline = data.leadsPipeline || [
    { key: 'total', label: 'Leads', count: data.counts.leads ?? 0 },
    { key: 'no_site', label: 'No Site', count: data.counts.noWebsiteLeads ?? 0 },
    { key: 'drafted', label: 'Drafted', count: 0 },
    { key: 'approved', label: 'Approved', count: data.counts.approvedOutreach ?? 0 },
    { key: 'contacted', label: 'Contacted', count: 0 },
    { key: 'replied', label: 'Replied', count: 0 },
    { key: 'won', label: 'Won', count: 0 },
  ];

  const timeLabel = now.toLocaleTimeString(undefined, {
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  });

  return (
    <div className="bg-[#030302]">
      {/* === CINEMATIC HERO COMMAND HUB (Matches Eugenius Industries reference layout!) === */}
      <section className="relative min-h-[calc(100dvh-64px)] overflow-hidden border-b border-[#f5c518]/20 px-5 py-8 md:px-10 md:py-10">
        {/* Studio-rendered 16:9 isometric obsidian-and-gold architectural world with slow Ken Burns drift */}
        <div className="pointer-events-none absolute inset-0 overflow-hidden" aria-hidden="true">
          <img
            src="/hub-city.jpg"
            alt=""
            className="ken-burns-bg h-full w-full object-cover opacity-[0.42] select-none"
          />
          <div
            className="absolute inset-0"
            style={{
              background:
                'radial-gradient(ellipse at center, rgba(3,3,2,0.35) 0%, rgba(3,3,2,0.82) 72%, #030302 100%)',
            }}
          />
        </div>

        {/* 60fps real-time HTML5 Canvas circuit packets, embers & cursor reticle */}
        <FuturisticCanvas />

        {/* Top-right dot-matrix halftone gold fade */}
        <div
          className="gold-dots-bg pointer-events-none absolute right-0 top-0 h-56 w-[440px] opacity-35"
          style={{ maskImage: 'radial-gradient(ellipse at top right, black 18%, transparent 72%)' }}
          aria-hidden="true"
        />

        {/* Hero 3-column tactical frame */}
        <div className="relative z-10 mx-auto flex min-h-[calc(100dvh-140px)] max-w-[1440px] flex-col justify-between gap-8">
          {/* Top row: Huge condensed headline (left) + Minimap Radar tile (right) */}
          <div className="flex flex-col justify-between gap-6 lg:flex-row lg:items-start">
            <div className="max-w-xl">
              <div className="mb-2 flex items-center gap-2 font-mono text-[11px] uppercase tracking-[0.2em] text-[#f5c518]">
                <span className="h-1.5 w-1.5 rounded-full bg-[#f5c518]" />
                <span>{timeLabel}</span>
                <span className="text-[#787364]">·</span>
                <span className="text-[#a8a391]">{data.ownerName.toUpperCase()}</span>
              </div>
              <h1 className="font-display text-5xl font-bold uppercase leading-[0.92] tracking-[0.01em] text-[#f5f3ed] sm:text-6xl xl:text-7xl">
                ONE SYSTEM
                <br />
                ALL YOUR <span className="text-[#f5c518]">CLIENTS</span>
              </h1>
              <p className="mt-3 max-w-md text-sm text-[#a8a391]">
                Follow the 3 steps below to find local businesses without a website and send your
                first message in under 2 minutes.
              </p>

              {/* Simple 1-2-3 Quick Start buttons */}
              <div className="mt-5 flex flex-wrap gap-2">
                <Link
                  to="/leads"
                  className="inline-flex items-center gap-2 border border-[#f5c518]/35 bg-[#0c0b08] px-3 py-2 font-hud text-xs font-bold uppercase tracking-wider text-[#f5f3ed] transition-colors hover:border-[#f5c518]"
                >
                  <span
                    className={`flex h-4 w-4 items-center justify-center text-[10px] font-bold ${
                      (data.counts.leads ?? 0) > 0
                        ? 'bg-[#52c48a] text-[#050504]'
                        : 'bg-[#f5c518] text-[#050504]'
                    }`}
                  >
                    {(data.counts.leads ?? 0) > 0 ? <Check className="h-3 w-3" strokeWidth={2.5} /> : '1'}
                  </span>
                  Add Leads
                </Link>
                <Link
                  to="/outreach"
                  className="inline-flex items-center gap-2 border border-[#f5c518]/35 bg-[#0c0b08] px-3 py-2 font-hud text-xs font-bold uppercase tracking-wider text-[#f5f3ed] transition-colors hover:border-[#f5c518]"
                >
                  <span
                    className={`flex h-4 w-4 items-center justify-center text-[10px] font-bold ${
                      (data.counts.approvedOutreach ?? 0) > 0 || totalSent > 0
                        ? 'bg-[#52c48a] text-[#050504]'
                        : 'bg-[#f5c518] text-[#050504]'
                    }`}
                  >
                    {(data.counts.approvedOutreach ?? 0) > 0 || totalSent > 0 ? (
                      <Check className="h-3 w-3" strokeWidth={2.5} />
                    ) : (
                      '2'
                    )}
                  </span>
                  Review &amp; Send
                </Link>
                <Link
                  to="/settings"
                  className="inline-flex items-center gap-2 border border-[#f5c518]/25 bg-[#0c0b08] px-3 py-2 font-hud text-xs font-bold uppercase tracking-wider text-[#a8a391] transition-colors hover:border-[#f5c518] hover:text-[#f5f3ed]"
                >
                  <span
                    className={`flex h-4 w-4 items-center justify-center text-[10px] font-bold ${
                      aiReady ? 'bg-[#52c48a] text-[#050504]' : 'bg-[#2f2b1c] text-[#f5c518]'
                    }`}
                  >
                    {aiReady ? <Check className="h-3 w-3" strokeWidth={2.5} /> : '3'}
                  </span>
                  {aiReady ? 'AI Ready' : 'Optional AI Key'}
                </Link>
              </div>
            </div>

            {/* Top-right compact tactical radar node box with sweeping scanline */}
            <div className="hud-panel hud-reticle hud-scan hidden w-52 shrink-0 overflow-hidden p-3 sm:block">
              <div className="mb-2 flex items-center justify-between border-b border-[#f5c518]/15 pb-1.5 font-mono text-[9px] uppercase tracking-[0.18em] text-[#f5c518]">
                <span>SYSTEM MAP</span>
                <span>LIVE</span>
              </div>
              <div className="grid grid-cols-2 gap-1.5 font-mono text-[10px]">
                <div className="flex items-center justify-between border border-[#f5c518]/15 bg-[#050504] px-2 py-1">
                  <span className="text-[#a8a391]">DB</span>
                  <span className="text-[#52c48a]">OK</span>
                </div>
                <div className="flex items-center justify-between border border-[#f5c518]/15 bg-[#050504] px-2 py-1">
                  <span className="text-[#a8a391]">AI</span>
                  <span className={aiReady ? 'text-[#52c48a]' : 'text-[#f5c518]'}>
                    {aiReady ? 'ON' : 'OFF'}
                  </span>
                </div>
                <div className="flex items-center justify-between border border-[#f5c518]/15 bg-[#050504] px-2 py-1">
                  <span className="text-[#a8a391]">GUARD</span>
                  <span className={data.outreachEnabled ? 'text-[#52c48a]' : 'text-[#f5c518]'}>
                    {data.outreachEnabled ? 'ARM' : 'SAFE'}
                  </span>
                </div>
                <div className="flex items-center justify-between border border-[#f5c518]/15 bg-[#050504] px-2 py-1">
                  <span className="text-[#a8a391]">CAP</span>
                  <span className="tabular text-[#f5f3ed]">{capPct}%</span>
                </div>
              </div>
            </div>
          </div>

          {/* Centerpiece: Studio gold hollow triangle with 4 wired navigation callout nodes */}
          <div className="relative mx-auto flex w-full max-w-5xl items-center justify-center py-4 lg:py-2">
            {/* Desktop orbital connector crosshairs locked through exact center */}
            <div
              className="pointer-events-none absolute inset-0 hidden items-center justify-center lg:flex"
              aria-hidden="true"
            >
              <div className="h-[1px] w-[72%] bg-gradient-to-r from-transparent via-[#f5c518]/40 to-transparent" />
              <div className="absolute h-[92%] w-[1px] bg-gradient-to-b from-transparent via-[#f5c518]/40 to-transparent" />
            </div>

            <div className="grid w-full grid-cols-1 items-center gap-6 lg:grid-cols-[220px_1fr_220px]">
              {/* Left node: CLIENT LEADS */}
              <motion.div
                initial={{ opacity: 0, x: -16 }}
                animate={{ opacity: 1, x: 0 }}
                whileHover={{ y: -3, scale: 1.02 }}
                whileTap={{ scale: 0.96 }}
                transition={{ duration: 0.25, ease: [0.22, 1, 0.36, 1] }}
              >
                <Link
                  to="/leads"
                  className="gold-node hud-chamfer-sm z-10 flex flex-col gap-1 p-4 text-left"
                >
                  <div className="flex items-center justify-between text-[#f5c518]">
                    <span className="font-hud text-xs font-bold uppercase tracking-[0.14em]">
                      Client Leads
                    </span>
                    <Target className="h-4 w-4" strokeWidth={1.6} />
                  </div>
                  <div className="tabular font-display text-3xl font-bold text-[#f5f3ed]">
                    <AnimatedNumber value={data.counts.leads ?? 0} />
                  </div>
                  <div className="font-mono text-[10px] uppercase text-[#a8a391]">
                    {data.counts.noWebsiteLeads ?? 0} without website
                  </div>
                </Link>
              </motion.div>

              {/* Center stack: Top node + Gold Triangle + Bottom node */}
              <div className="flex flex-col items-center gap-4">
                <motion.div
                  initial={{ opacity: 0, y: -12 }}
                  animate={{ opacity: 1, y: 0 }}
                  whileHover={{ y: -2, scale: 1.02 }}
                  whileTap={{ scale: 0.96 }}
                  transition={{ duration: 0.25, delay: 0.05, ease: [0.22, 1, 0.36, 1] }}
                  className="w-full max-w-[220px]"
                >
                  <Link
                    to="/chat"
                    className="gold-node hud-chamfer-sm z-10 flex w-full items-center justify-between px-4 py-2.5"
                  >
                    <div>
                      <div className="font-hud text-xs font-bold uppercase tracking-[0.14em] text-[#f5c518]">
                        AI Chat
                      </div>
                      <div className="font-mono text-[10px] text-[#a8a391]">
                        {data.counts.messages} messages
                      </div>
                    </div>
                    <MessageSquare className="h-4 w-4 text-[#f5c518]" strokeWidth={1.6} />
                  </Link>
                </motion.div>

                <GoldGyroCenter className="h-56 w-56 sm:h-72 sm:w-72" />

                <motion.div
                  initial={{ opacity: 0, y: 12 }}
                  animate={{ opacity: 1, y: 0 }}
                  whileHover={{ y: -2, scale: 1.02 }}
                  whileTap={{ scale: 0.96 }}
                  transition={{ duration: 0.25, delay: 0.1, ease: [0.22, 1, 0.36, 1] }}
                  className="w-full max-w-[220px]"
                >
                  <Link
                    to="/settings"
                    className="gold-node hud-chamfer-sm z-10 flex w-full items-center justify-between px-4 py-2.5"
                  >
                    <div>
                      <div className="font-hud text-xs font-bold uppercase tracking-[0.14em] text-[#f5c518]">
                        System Setup
                      </div>
                      <div className="font-mono text-[10px] text-[#a8a391]">
                        {aiReady ? data.status.aiModel : 'Connect AI key'}
                      </div>
                    </div>
                    <Settings className="h-4 w-4 text-[#f5c518]" strokeWidth={1.6} />
                  </Link>
                </motion.div>
              </div>

              {/* Right node: OUTREACH QUEUE */}
              <motion.div
                initial={{ opacity: 0, x: 16 }}
                animate={{ opacity: 1, x: 0 }}
                whileHover={{ y: -3, scale: 1.02 }}
                whileTap={{ scale: 0.96 }}
                transition={{ duration: 0.25, delay: 0.08, ease: [0.22, 1, 0.36, 1] }}
              >
                <Link
                  to="/outreach"
                  className="gold-node hud-chamfer-sm z-10 flex flex-col gap-1 p-4 text-left"
                >
                  <div className="flex items-center justify-between text-[#f5c518]">
                    <span className="font-hud text-xs font-bold uppercase tracking-[0.14em]">
                      Outreach Queue
                    </span>
                    <Send className="h-4 w-4" strokeWidth={1.6} />
                  </div>
                  <div className="tabular font-display text-3xl font-bold text-[#f5f3ed]">
                    <AnimatedNumber value={data.counts.approvedOutreach ?? 0} />
                  </div>
                  <div className="font-mono text-[10px] uppercase text-[#a8a391]">
                    {data.outreachEnabled ? 'Sending armed' : 'Safe mode paused'}
                  </div>
                </Link>
              </motion.div>
            </div>
          </div>

          {/* Bottom row: Classic yellow-header Telemetry HUD card (left) + Quick CTA strip (right) */}
          <div className="flex flex-col justify-between gap-4 lg:flex-row lg:items-end">
            <div className="hud-panel hud-reticle hud-chamfer w-full max-w-sm overflow-hidden">
              <div className="flex items-center justify-between bg-[#f5c518] px-4 py-2 text-[#050504]">
                <span className="font-display text-sm font-bold uppercase tracking-[0.12em]">
                  Pipeline Telemetry
                </span>
                <span className="font-mono text-[10px] font-semibold">
                  {totalSent}/{totalCap} TODAY
                </span>
              </div>
              <div className="space-y-3 p-4">
                <div className="h-2 w-full overflow-hidden border border-[#f5c518]/25 bg-[#050504]">
                  <div
                    className="h-full bg-[#f5c518] transition-[width] duration-300"
                    style={{ width: `${capPct}%` }}
                  />
                </div>
                <div className="grid grid-cols-3 gap-2 font-mono text-xs">
                  <div>
                    <div className="text-[10px] text-[#787364]">EMAIL</div>
                    <div className="tabular text-[#f5f3ed]">
                      {emailSent}/{emailCap}
                    </div>
                  </div>
                  <div>
                    <div className="text-[10px] text-[#787364]">WHATSAPP</div>
                    <div className="tabular text-[#f5f3ed]">
                      {waSent}/{waCap}
                    </div>
                  </div>
                  <div>
                    <div className="text-[10px] text-[#787364]">NO SITE</div>
                    <div className="tabular text-[#f5c518]">
                      <AnimatedNumber value={data.counts.noWebsiteLeads ?? 0} />
                    </div>
                  </div>
                </div>
                <div className="flex gap-2 pt-1">
                  <Link
                    to="/leads"
                    className="gold-btn flex h-9 flex-1 items-center justify-center gap-1.5 text-xs"
                  >
                    Find Clients
                    <ArrowRight className="h-3.5 w-3.5" strokeWidth={2.2} />
                  </Link>
                  <Link
                    to="/outreach"
                    className="font-hud flex h-9 flex-1 items-center justify-center border border-[#f5c518]/35 bg-[#0c0b08] text-xs font-bold uppercase tracking-wider text-[#f5f3ed] transition-colors hover:border-[#f5c518]"
                  >
                    Open Queue
                  </Link>
                </div>
              </div>
            </div>

            <div className="flex flex-col items-start gap-2 sm:items-end">
              <div className="flex h-6 items-end gap-1" aria-hidden="true">
                {[0.1, 0.35, 0.6, 0.25, 0.8, 0.45, 0.15, 0.7, 0.5, 0.3].map((delay, i) => (
                  <span
                    key={i}
                    className="signal-bar w-1 bg-[#f5c518]"
                    style={{
                      height: `${10 + (i % 4) * 4}px`,
                      animationDelay: `${delay}s`,
                      animationDuration: `${1 + (i % 3) * 0.28}s`,
                    }}
                  />
                ))}
              </div>
              <div className="font-mono text-[10px] uppercase tracking-[0.2em] text-[#787364]">
                SCROLL FOR PIPELINE &amp; ACTIVITY ↓
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* === LOWER SECTION: Full Pipeline Breakdown + Recent Conversations === */}
      <section className="mx-auto max-w-[1440px] space-y-6 px-5 py-10 md:px-10">
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
          <div className="hud-panel hud-chamfer p-6 lg:col-span-2">
            <PipelineChart pipeline={pipeline} />
          </div>

          <div className="hud-panel hud-chamfer flex flex-col justify-between gap-5 p-6">
            <div>
              <h2 className="font-display text-lg font-bold uppercase tracking-[0.08em] text-[#f5f3ed]">
                Recent Activity
              </h2>
              <p className="font-mono text-[11px] uppercase tracking-wider text-[#787364]">
                Latest AI chat threads
              </p>
            </div>

            {data.recentConversations.length === 0 ? (
              <div className="border border-dashed border-[#f5c518]/20 py-8 text-center">
                <p className="font-mono text-xs text-[#787364]">No chats recorded yet</p>
                <Link
                  to="/chat"
                  className="gold-btn mt-3 inline-flex h-8 items-center px-4 text-[11px]"
                >
                  Launch AI Chat
                </Link>
              </div>
            ) : (
              <div className="divide-y divide-[#f5c518]/12">
                {data.recentConversations.map((conv) => (
                  <Link
                    key={conv.id}
                    to={`/chat/${conv.id}`}
                    className="flex items-center justify-between gap-3 py-2.5 text-sm transition-colors hover:text-[#f5c518]"
                  >
                    <span className="truncate text-[#f5f3ed]">{conv.title}</span>
                    <span className="tabular shrink-0 font-mono text-[11px] text-[#787364]">
                      {formatRelativeTime(conv.updatedAt)}
                    </span>
                  </Link>
                ))}
              </div>
            )}
          </div>
        </div>
      </section>
    </div>
  );
}
