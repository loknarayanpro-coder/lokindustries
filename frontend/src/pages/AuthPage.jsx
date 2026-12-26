import { useState } from 'react';
import { Link } from 'react-router-dom';
import { motion } from 'framer-motion';
import { ArrowRight } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { VoiceOrb } from '../components/ui/VoiceOrb';
import { FuturisticCanvas } from '../components/ui/FuturisticCanvas';

export function GoldTriangleHero({ className = '' }) {
  const [imgFailed, setImgFailed] = useState(false);

  if (!imgFailed) {
    return (
      <div className={`relative flex items-center justify-center ${className}`}>
        <img
          src="/emblem-gold.png"
          alt="LOK INDUSTRIES geometric gold core"
          onError={() => setImgFailed(true)}
          className="h-full w-full object-contain select-none"
          style={{ filter: 'drop-shadow(0 0 22px rgba(245, 197, 24, 0.34))' }}
        />
      </div>
    );
  }

  return (
    <div className={`relative flex items-center justify-center ${className}`} aria-hidden="true">
      <svg viewBox="0 0 280 280" className="h-full w-full">
        <defs>
          <radialGradient id="goldCoreGlow" cx="50%" cy="46%" r="48%">
            <stop offset="0%" stopColor="#f5c518" stopOpacity="0.28" />
            <stop offset="60%" stopColor="#f5c518" stopOpacity="0.06" />
            <stop offset="100%" stopColor="#030302" stopOpacity="0" />
          </radialGradient>
        </defs>
        <circle cx="140" cy="135" r="128" fill="url(#goldCoreGlow)" />
        <polygon
          points="36,68 244,68 140,242"
          fill="none"
          stroke="#f5c518"
          strokeWidth="6"
          strokeLinejoin="miter"
        />
        <polygon
          points="66,86 214,86 140,208"
          fill="none"
          stroke="#ffd43b"
          strokeWidth="2"
          strokeOpacity="0.65"
        />
        <polygon
          points="96,104 184,104 140,176"
          fill="#0c0b08"
          stroke="#b89210"
          strokeWidth="1.5"
        />
      </svg>
    </div>
  );
}

export function AuthPage() {
  const { initialized, setup, register, login } = useAuth();
  const isFirstRun = !initialized;
  const [mode, setMode] = useState(isFirstRun ? 'signup' : 'login');
  const isCreateMode = isFirstRun || mode === 'signup';

  const [form, setForm] = useState({
    ownerName: '',
    ownerEmail: '',
    password: '',
    assistantName: 'LOK',
  });
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');
    setSubmitting(true);
    try {
      if (isFirstRun) await setup(form);
      else if (mode === 'signup') await register(form);
      else await login({ ownerEmail: form.ownerEmail, password: form.password });
    } catch (err) {
      setError(err.message || 'Authentication failed');
    } finally {
      setSubmitting(false);
    }
  };

  const switchMode = (nextMode) => {
    setMode(nextMode);
    setError('');
  };

  return (
    <div className="relative flex min-h-[100dvh] w-full flex-col overflow-hidden bg-[#030302] text-[#f5f3ed]">
      {/* Studio-rendered isometric obsidian-and-gold backdrop with slow Ken Burns drift */}
      <div className="pointer-events-none absolute inset-0 overflow-hidden" aria-hidden="true">
        <img
          src="/hub-city.jpg"
          alt=""
          className="ken-burns-bg h-full w-full object-cover opacity-[0.38] select-none"
        />
        <div
          className="absolute inset-0"
          style={{
            background:
              'radial-gradient(ellipse at center, rgba(3,3,2,0.42) 0%, rgba(3,3,2,0.86) 76%, #030302 100%)',
          }}
        />
      </div>
      <FuturisticCanvas />
      {/* Top-right Eugenius dot-matrix gold corner */}
      <div
        className="gold-dots-bg pointer-events-none absolute right-0 top-0 h-56 w-80 opacity-40"
        style={{ maskImage: 'radial-gradient(ellipse at top right, black 20%, transparent 72%)' }}
        aria-hidden="true"
      />

      {/* Minimal top strip */}
      <header className="relative z-10 flex h-16 items-center justify-between border-b border-[#f5c518]/15 px-6 md:px-10">
        <div className="flex items-center gap-3">
          <VoiceOrb state="idle" size="sm" />
          <span className="font-display text-xl font-bold tracking-[0.16em] text-[#f5f3ed]">
            LOK <span className="text-[#f5c518]">INDUSTRIES</span>
          </span>
        </div>
        <span className="font-mono text-[11px] uppercase tracking-[0.16em] text-[#787364]">
          ISOLATED WORKSPACES · MULTI-ACCOUNT
        </span>
      </header>

      {/* Main split composition matching reference */}
      <div className="relative z-10 mx-auto flex w-full max-w-6xl flex-1 flex-col items-center justify-center gap-12 px-6 py-12 lg:flex-row lg:justify-between">
        {/* Left: Bold headline + gold triangle visual */}
        <div className="flex flex-col items-center text-center lg:items-start lg:text-left">
          <div className="mb-3 font-mono text-[11px] uppercase tracking-[0.22em] text-[#f5c518]">
            CLIENT ACQUISITION &amp; OUTREACH ENGINE
          </div>
          <h1 className="font-display text-5xl font-bold uppercase leading-[0.94] tracking-[0.01em] text-[#f5f3ed] sm:text-6xl lg:text-7xl">
            ONE SYSTEM
            <br />
            <span className="text-[#f5c518]">ALL YOUR</span> CLIENTS
          </h1>
          <p className="mt-4 max-w-md text-sm leading-relaxed text-[#a8a391]">
            Discover local businesses without websites through Google Places, draft tailored
            pitches with AI, and send approved Email and WhatsApp sequences from one vault.
          </p>
          <GoldTriangleHero className="mt-6 h-56 w-56 sm:h-64 sm:w-64" />
        </div>

        {/* Right: Chamfered obsidian & gold HUD login card */}
        <div className="w-full max-w-[410px]">
          <div className="hud-panel hud-chamfer overflow-hidden">
            {/* Solid gold header bar matching reference card */}
            <div className="flex items-center justify-between bg-[#f5c518] px-5 py-2.5 text-[#050504]">
              <span className="font-display text-base font-bold uppercase tracking-[0.1em]">
                {isFirstRun ? 'Initialize Vault' : mode === 'signup' ? 'Create Account' : 'Vault Access'}
              </span>
              <span className="font-mono text-[10px] font-medium uppercase">
                {isFirstRun ? 'FIRST RUN' : mode === 'signup' ? 'NEW SPACE' : 'SECURE'}
              </span>
            </div>

            {!isFirstRun && (
              <div className="grid grid-cols-2 border-b border-[#f5c518]/15 bg-[#080705] p-1">
                {[
                  { id: 'login', label: 'Sign In' },
                  { id: 'signup', label: 'Sign Up' },
                ].map((tab) => {
                  const active = mode === tab.id;
                  return (
                    <button
                      key={tab.id}
                      type="button"
                      onClick={() => switchMode(tab.id)}
                      className={`relative h-9 font-hud text-xs font-semibold uppercase tracking-[0.14em] transition-colors ${
                        active ? 'text-[#050504]' : 'text-[#a8a391] hover:text-[#f5c518]'
                      }`}
                    >
                      {active && (
                        <motion.span
                          layoutId="authModeIndicator"
                          transition={{ type: 'spring', stiffness: 460, damping: 34 }}
                          className="absolute inset-0 bg-[#f5c518]"
                        />
                      )}
                      <span className="relative z-10">{tab.label}</span>
                    </button>
                  );
                })}
              </div>
            )}

            <form onSubmit={handleSubmit} className="space-y-4 p-6">
              {isCreateMode && (
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <div className="space-y-1">
                    <label
                      className="font-hud block text-xs font-semibold uppercase tracking-wider text-[#a8a391]"
                      htmlFor="ownerName"
                    >
                      Name
                    </label>
                    <input
                      id="ownerName"
                      required
                      value={form.ownerName}
                      onChange={(e) => setForm((f) => ({ ...f, ownerName: e.target.value }))}
                      placeholder="Alex"
                      className="h-10 w-full border border-[#f5c518]/25 bg-[#050504] px-3 text-sm text-[#f5f3ed] placeholder:text-[#787364] focus:border-[#f5c518]"
                    />
                  </div>
                  <div className="space-y-1">
                    <label
                      className="font-hud block text-xs font-semibold uppercase tracking-wider text-[#a8a391]"
                      htmlFor="assistantName"
                    >
                      System Name
                    </label>
                    <input
                      id="assistantName"
                      required
                      value={form.assistantName}
                      onChange={(e) => setForm((f) => ({ ...f, assistantName: e.target.value }))}
                      placeholder="LOK"
                      className="h-10 w-full border border-[#f5c518]/25 bg-[#050504] px-3 text-sm text-[#f5f3ed] placeholder:text-[#787364] focus:border-[#f5c518]"
                    />
                  </div>
                </div>
              )}

              <div className="space-y-1">
                <label
                  className="font-hud block text-xs font-semibold uppercase tracking-wider text-[#a8a391]"
                  htmlFor="ownerEmail"
                >
                  Email
                </label>
                <input
                  id="ownerEmail"
                  type="email"
                  required
                  autoComplete="email"
                  value={form.ownerEmail}
                  onChange={(e) => setForm((f) => ({ ...f, ownerEmail: e.target.value }))}
                  placeholder="name@example.com"
                  className="h-10 w-full border border-[#f5c518]/25 bg-[#050504] px-3 text-sm text-[#f5f3ed] placeholder:text-[#787364] focus:border-[#f5c518]"
                />
              </div>

              <div className="space-y-1">
                <label
                  className="font-hud block text-xs font-semibold uppercase tracking-wider text-[#a8a391]"
                  htmlFor="password"
                >
                  Password
                </label>
                <input
                  id="password"
                  type="password"
                  required
                  minLength={isCreateMode ? 8 : 1}
                  autoComplete={isCreateMode ? 'new-password' : 'current-password'}
                  value={form.password}
                  onChange={(e) => setForm((f) => ({ ...f, password: e.target.value }))}
                  placeholder={isCreateMode ? 'Min 8 characters' : '••••••••'}
                  className="h-10 w-full border border-[#f5c518]/25 bg-[#050504] px-3 text-sm text-[#f5f3ed] placeholder:text-[#787364] focus:border-[#f5c518]"
                />
              </div>

              {error && (
                <div className="border border-[#e5484d]/40 bg-[#e5484d]/10 px-3 py-2 text-xs text-[#f3a3a6]">
                  {error}
                </div>
              )}

              <button
                type="submit"
                disabled={submitting}
                className="gold-btn hud-chamfer-sm flex h-11 w-full items-center justify-center gap-2 text-sm disabled:opacity-60"
              >
                <span>
                  {submitting
                    ? isCreateMode
                      ? 'Creating Workspace…'
                      : 'Authenticating…'
                    : isFirstRun
                      ? 'Initialize System'
                      : mode === 'signup'
                        ? 'Create Account'
                        : 'Enter Command Hub'}
                </span>
                <ArrowRight className="h-4 w-4" strokeWidth={2.2} />
              </button>
            </form>

            <div className="flex items-center justify-between border-t border-[#f5c518]/15 bg-[#080705] px-6 py-3 font-mono text-[10px] uppercase tracking-wider text-[#787364]">
              <span>AES-256-GCM KEY VAULT</span>
              <Link to="/" className="text-[#f5c518]/80">
                PRIVATE DATA
              </Link>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
