'use client';

import { useEffect, useState } from 'react';
import { InstallAppButton } from './InstallAppButton';
import { SiteLogo } from './SiteLogo';

const NAV_LINKS = [
  { href: '/simulator', label: 'Simulator' },
  { href: '/docs', label: 'Docs' },
  { href: '/pricing', label: 'Pricing' },
  { href: '/about', label: 'About' },
];

export function Navbar() {
  const [menuOpen, setMenuOpen] = useState(false);

  useEffect(() => {
    if (!menuOpen) {
      return;
    }
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setMenuOpen(false);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [menuOpen]);

  return (
    <header className="sg-safe-top sticky top-0 z-40 border-b border-white/10 bg-[#070b16]/90 backdrop-blur-xl">
      <div className="mx-auto flex h-16 w-full max-w-[1200px] items-center justify-between gap-3 px-4 sm:px-8">
        <a
          href="/"
          className="flex shrink-0 items-center gap-2.5 rounded-lg"
          aria-label="SolGuard home"
        >
          <SiteLogo />
          <span className="text-[15px] font-semibold tracking-[-0.025em] text-white">SolGuard</span>
        </a>

        <nav aria-label="Primary" className="hidden items-center gap-1 lg:flex">
          {NAV_LINKS.map((link) => (
            <a
              key={link.href}
              href={link.href}
              className="inline-flex min-h-10 items-center rounded-lg px-3 text-[13px] font-medium text-slate-300 transition-colors hover:bg-white/5 hover:text-white"
            >
              {link.label}
            </a>
          ))}
        </nav>

        <div className="flex min-w-0 items-center gap-1.5 sm:gap-2">
          <a
            href="/status"
            className="hidden items-center gap-1.5 rounded-lg px-2.5 py-2 text-xs font-medium text-slate-400 transition-colors hover:text-white md:inline-flex"
          >
            <span className="h-1.5 w-1.5 rounded-full bg-emerald-400" aria-hidden="true" />
            Status
          </a>
          <a
            href="/login"
            className="hidden rounded-lg px-3 py-2 text-xs font-medium text-slate-300 transition-colors hover:text-white sm:inline-flex"
          >
            Sign in
          </a>
          <a
            href="/simulator"
            className="inline-flex h-11 items-center justify-center gap-1.5 rounded-lg bg-white px-3.5 text-xs font-semibold text-[#0b1220] transition-colors hover:bg-slate-200 sm:h-9"
          >
            <span className="sm:hidden">Launch</span>
            <span className="hidden sm:inline">Launch Console</span>
            <svg viewBox="0 0 20 20" fill="none" className="h-3 w-3" aria-hidden="true">
              <path
                d="M4.5 10h11m-4-4l4 4-4 4"
                stroke="currentColor"
                strokeWidth="1.7"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            </svg>
          </a>
          <button
            type="button"
            onClick={() => setMenuOpen((open) => !open)}
            aria-expanded={menuOpen}
            aria-controls="mobile-nav"
            aria-label={menuOpen ? 'Close navigation menu' : 'Open navigation menu'}
            className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-lg border border-white/10 bg-white/5 text-slate-200 transition-colors hover:bg-white/10 hover:text-white lg:hidden"
          >
            {menuOpen ? (
              <svg viewBox="0 0 20 20" fill="none" className="h-4 w-4" aria-hidden="true">
                <path
                  d="M5 5l10 10M15 5L5 15"
                  stroke="currentColor"
                  strokeWidth="1.7"
                  strokeLinecap="round"
                />
              </svg>
            ) : (
              <svg viewBox="0 0 20 20" fill="none" className="h-4 w-4" aria-hidden="true">
                <path
                  d="M3.5 6h13M3.5 10h13M3.5 14h13"
                  stroke="currentColor"
                  strokeWidth="1.7"
                  strokeLinecap="round"
                />
              </svg>
            )}
          </button>
        </div>
      </div>

      {menuOpen ? (
        <div
          id="mobile-nav"
          className="absolute inset-x-0 top-full z-50 max-h-[calc(100dvh-4rem)] overflow-y-auto border-t border-white/10 bg-[#070b16] px-4 pb-[max(1rem,env(safe-area-inset-bottom))] pt-3 shadow-[0_24px_60px_-20px_rgba(0,0,0,0.6)] lg:hidden"
        >
          <nav aria-label="Mobile" className="flex flex-col gap-1">
            {NAV_LINKS.map((link) => (
              <a
                key={link.href}
                href={link.href}
                onClick={() => setMenuOpen(false)}
                className="flex min-h-12 items-center justify-between rounded-xl px-3 text-[15px] font-medium text-slate-200 transition-colors hover:bg-white/5 hover:text-white"
              >
                {link.label}
                <svg viewBox="0 0 20 20" fill="none" className="h-3.5 w-3.5" aria-hidden="true">
                  <path
                    d="M7.5 5l5 5-5 5"
                    stroke="currentColor"
                    strokeWidth="1.6"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />
                </svg>
              </a>
            ))}
          </nav>
          <div className="mt-3 grid grid-cols-2 gap-2 border-t border-white/10 pt-3">
            <a
              href="/status"
              onClick={() => setMenuOpen(false)}
              className="flex min-h-12 items-center justify-center gap-2 rounded-xl border border-white/10 bg-white/5 px-3 text-[13px] font-medium text-slate-200 transition-colors hover:bg-white/10 hover:text-white"
            >
              <span className="h-1.5 w-1.5 rounded-full bg-emerald-400" aria-hidden="true" />
              Status
            </a>
            <a
              href="/login"
              onClick={() => setMenuOpen(false)}
              className="flex min-h-12 items-center justify-center rounded-xl border border-white/10 bg-white/5 px-3 text-[13px] font-medium text-slate-200 transition-colors hover:bg-white/10 hover:text-white"
            >
              Sign in
            </a>
          </div>
          <div className="mt-3 empty:hidden">
            <InstallAppButton variant="menu" />
          </div>
        </div>
      ) : null}
    </header>
  );
}

export default Navbar;
