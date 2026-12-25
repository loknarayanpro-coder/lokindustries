import { useState } from 'react';
import { Link, NavLink, Outlet, useLocation } from 'react-router-dom';
import { AnimatePresence, motion } from 'framer-motion';
import { ChevronDown, LogOut, Menu, X } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { VoiceOrb } from '../ui/VoiceOrb';
import { CursorSpotlight } from '../ui/CursorSpotlight';
import { ALL_NAV, MOBILE_NAV, PRIMARY_NAV, UPCOMING_NAV } from './navItems';

export function AppShell() {
  const { user, provider, logout } = useAuth();
  const location = useLocation();
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [modulesOpen, setModulesOpen] = useState(false);

  const isChatRoute = location.pathname.startsWith('/chat');
  const assistantName = (user?.assistantName || 'LOK').toUpperCase();

  return (
    <div className="relative flex min-h-[100dvh] w-full flex-col overflow-x-clip bg-[#030302] text-[#f5f3ed]">
      {/* Live desktop cursor gold spotlight across EVERY page */}
      <CursorSpotlight />
      {/* Subtle slow horizontal telemetry scan beam across desktop viewport */}
      <div
        className="page-beam pointer-events-none fixed inset-x-0 top-0 z-[4] hidden h-[1px] bg-gradient-to-r from-transparent via-[#f5c518]/50 to-transparent lg:block"
        aria-hidden="true"
      />
      <header className="sticky top-0 z-40 flex h-16 shrink-0 items-center justify-between border-b border-[#f5c518]/20 bg-[#030302]/95 px-4 backdrop-blur-md md:px-8">
        {/* Animated gold sweep line fired whenever route changes */}
        <motion.div
          key={location.pathname}
          initial={{ scaleX: 0, opacity: 0.9 }}
          animate={{ scaleX: 1, opacity: 0 }}
          transition={{ duration: 0.55, ease: [0.22, 1, 0.36, 1] }}
          className="pointer-events-none absolute inset-x-0 bottom-0 h-[2px] origin-left bg-[#f5c518]"
          aria-hidden="true"
        />

        <div className="flex items-center gap-4">
          <Link to="/" className="flex items-center gap-3">
            <VoiceOrb state="idle" size="sm" />
            <div className="leading-none">
              <div className="font-display text-xl font-bold tracking-[0.14em] text-[#f5f3ed]">
                {assistantName}
              </div>
              <div className="font-mono text-[9px] tracking-[0.2em] text-[#f5c518]/80">
                INDUSTRIES
              </div>
            </div>
          </Link>
        </div>

        <nav className="hidden items-center gap-1 lg:flex" aria-label="Main navigation">
          {PRIMARY_NAV.map(({ to, label }) => (
            <NavLink
              key={to}
              to={to}
              end={to === '/'}
              className={({ isActive }) =>
                `font-hud relative px-4 py-2 text-xs font-bold uppercase tracking-[0.12em] transition-colors duration-150 ${
                  isActive ? 'text-[#f5c518]' : 'text-[#a8a391] hover:text-[#f5f3ed]'
                }`
              }
            >
              {({ isActive }) => (
                <>
                  {label}
                  {isActive && (
                    <motion.span
                      layoutId="nav-gold-underline"
                      transition={{ type: 'spring', stiffness: 420, damping: 32 }}
                      className="absolute bottom-0 left-3 right-3 h-[2px] bg-[#f5c518]"
                      aria-hidden="true"
                    />
                  )}
                </>
              )}
            </NavLink>
          ))}

          <div className="relative">
            <button
              type="button"
              onClick={() => setModulesOpen((v) => !v)}
              onBlur={() => setTimeout(() => setModulesOpen(false), 160)}
              className="font-hud inline-flex items-center gap-1 px-3 py-2 text-xs font-bold uppercase tracking-[0.12em] text-[#787364] transition-colors hover:text-[#f5f3ed]"
            >
              Modules
              <motion.span
                animate={{ rotate: modulesOpen ? 180 : 0 }}
                transition={{ duration: 0.18 }}
              >
                <ChevronDown className="h-3.5 w-3.5" strokeWidth={1.5} />
              </motion.span>
            </button>

            <AnimatePresence>
              {modulesOpen && (
                <motion.div
                  initial={{ opacity: 0, y: -6, scale: 0.97 }}
                  animate={{ opacity: 1, y: 0, scale: 1 }}
                  exit={{ opacity: 0, y: -6, scale: 0.97 }}
                  transition={{ duration: 0.16, ease: [0.22, 1, 0.36, 1] }}
                  className="hud-panel absolute right-0 top-full mt-2 w-48 origin-top-right py-1.5 shadow-2xl"
                >
                  {UPCOMING_NAV.map(({ to, label, icon: Icon, phase }) => (
                    <Link
                      key={to}
                      to={to}
                      onClick={() => setModulesOpen(false)}
                      className="flex items-center justify-between px-3.5 py-2 text-xs text-[#a8a391] transition-colors hover:bg-[#1a170f] hover:text-[#f5c518]"
                    >
                      <span className="flex items-center gap-2.5">
                        <Icon className="h-3.5 w-3.5" strokeWidth={1.5} />
                        {label}
                      </span>
                      <span className="font-mono text-[10px] text-[#787364]">P{phase}</span>
                    </Link>
                  ))}
                </motion.div>
              )}
            </AnimatePresence>
          </div>
        </nav>

        <div className="flex items-center gap-3">
          <Link
            to="/settings"
            className="hidden items-center gap-2 border border-[#f5c518]/25 bg-[#0c0b08] px-3 py-1.5 font-mono text-[11px] uppercase tracking-wider sm:inline-flex"
          >
            <span
              className="h-1.5 w-1.5 rounded-full"
              style={{
                backgroundColor: provider?.configured ? '#52c48a' : '#f5c518',
              }}
            />
            <span className="text-[#f5f3ed]">
              {provider?.configured ? provider.preset : 'Setup AI'}
            </span>
          </Link>

          <button
            type="button"
            onClick={logout}
            title="Sign out"
            className="hidden h-8 w-8 items-center justify-center border border-[#f5f3ed]/12 bg-[#0c0b08] text-[#a8a391] transition-colors hover:border-[#e5484d]/50 hover:text-[#e5484d] lg:flex"
            aria-label="Sign out"
          >
            <LogOut className="h-4 w-4" strokeWidth={1.5} />
          </button>

          <button
            type="button"
            onClick={() => setDrawerOpen(true)}
            className="flex h-9 w-9 items-center justify-center border border-[#f5c518]/30 bg-[#0c0b08] text-[#f5c518] lg:hidden"
            aria-label="Open menu"
          >
            <Menu className="h-4 w-4" strokeWidth={1.5} />
          </button>
        </div>
      </header>

      <AnimatePresence>
        {drawerOpen && (
          <>
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.2 }}
              className="fixed inset-0 z-40 bg-black/80 lg:hidden"
              onClick={() => setDrawerOpen(false)}
            />
            <motion.aside
              initial={{ x: '100%' }}
              animate={{ x: 0 }}
              exit={{ x: '100%' }}
              transition={{ type: 'spring', stiffness: 360, damping: 34 }}
              className="fixed inset-y-0 right-0 z-50 flex w-[272px] flex-col border-l border-[#f5c518]/25 bg-[#080807] lg:hidden"
            >
              <div className="flex h-16 items-center justify-between border-b border-[#f5c518]/15 px-5">
                <span className="font-display text-lg font-bold tracking-[0.14em] text-[#f5c518]">
                  NAVIGATION
                </span>
                <button
                  type="button"
                  onClick={() => setDrawerOpen(false)}
                  className="p-1.5 text-[#a8a391] hover:text-[#f5f3ed]"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
              <nav className="flex-1 space-y-0.5 overflow-y-auto p-3">
                {ALL_NAV.map(({ to, label, icon: Icon, phase }) => (
                  <NavLink
                    key={to}
                    to={to}
                    end={to === '/'}
                    onClick={() => setDrawerOpen(false)}
                    className={({ isActive }) =>
                      `font-hud flex items-center justify-between px-3 py-2.5 text-sm font-semibold uppercase tracking-wider transition-colors ${
                        isActive
                          ? 'border-l-2 border-[#f5c518] bg-[#1a170f] text-[#f5c518]'
                          : 'text-[#a8a391] hover:bg-[#121210] hover:text-[#f5f3ed]'
                      }`
                    }
                  >
                    <span className="flex items-center gap-3">
                      <Icon className="h-4 w-4" strokeWidth={1.5} />
                      {label}
                    </span>
                    {phase && <span className="font-mono text-[10px] text-[#787364]">P{phase}</span>}
                  </NavLink>
                ))}
              </nav>
              <div className="border-t border-[#f5c518]/15 p-4">
                <button
                  type="button"
                  onClick={logout}
                  className="flex w-full items-center justify-center gap-2 border border-[#e5484d]/30 bg-[#e5484d]/10 py-2 font-hud text-xs font-bold uppercase tracking-wider text-[#f3a3a6]"
                >
                  <LogOut className="h-3.5 w-3.5" />
                  Sign Out
                </button>
              </div>
            </motion.aside>
          </>
        )}
      </AnimatePresence>

      {/* Smooth route transition wrapper */}
      <AnimatePresence mode="wait">
        <motion.main
          key={location.pathname}
          initial={{ opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: -6 }}
          transition={{ duration: 0.2, ease: [0.22, 1, 0.36, 1] }}
          className={`flex-1 ${
            isChatRoute
              ? 'h-[calc(100dvh-64px-64px)] overflow-hidden lg:h-[calc(100dvh-64px)]'
              : 'min-h-[calc(100dvh-64px)] pb-20 lg:pb-0'
          }`}
        >
          <Outlet />
        </motion.main>
      </AnimatePresence>

      {/* Thumb-friendly Android / Mobile bottom navigation bar */}
      <nav
        aria-label="Mobile navigation"
        className="pb-safe fixed inset-x-0 bottom-0 z-40 grid grid-cols-5 border-t border-[#f5c518]/25 bg-[#030302]/95 backdrop-blur-md lg:hidden"
      >
        {MOBILE_NAV.map(({ to, label, icon: Icon }) => (
          <NavLink
            key={to}
            to={to}
            end={to === '/'}
            className={({ isActive }) =>
              `relative flex h-16 flex-col items-center justify-center gap-1 text-[10px] font-hud font-bold uppercase tracking-wider transition-colors ${
                isActive ? 'text-[#f5c518]' : 'text-[#787364]'
              }`
            }
          >
            {({ isActive }) => (
              <>
                {isActive && (
                  <motion.span
                    layoutId="mobile-nav-bar"
                    transition={{ type: 'spring', stiffness: 420, damping: 32 }}
                    className="absolute inset-x-3 top-0 h-[2px] bg-[#f5c518]"
                    aria-hidden="true"
                  />
                )}
                <Icon className="h-5 w-5" strokeWidth={isActive ? 2 : 1.5} />
                <span className="truncate px-1">{label.replace('Find ', '')}</span>
              </>
            )}
          </NavLink>
        ))}
      </nav>
    </div>
  );
}
