'use client';

import type { BadgeState, HealthSnapshot } from './useGatewayHealth';
import { SiteLogo } from './SiteLogo';
import { Spinner } from './Spinner';

interface StatusBarProps {
  health: HealthSnapshot;
  checking: boolean;
  onRefresh: () => void | Promise<void>;
  onOpenApiKey: () => void;
  apiKeyOpen: boolean;
}

const DOT_STYLES: Record<BadgeState, string> = {
  checking: 'animate-pulse bg-slate-400',
  ok: 'bg-emerald-400',
  unavailable: 'bg-amber-400',
  offline: 'bg-red-400',
};

const NAV_LINKS = [
  { href: '#simulator', label: 'Simulator' },
  { href: '#capabilities', label: 'Capabilities' },
  { href: '#how-it-works', label: 'How It Works' },
  { href: '#pricing', label: 'Pricing' },
];

function StatusBadge({ label, state, title }: { label: string; state: BadgeState; title: string }) {
  return (
    <span
      className="inline-flex h-11 shrink-0 items-center justify-center gap-1 rounded-full border border-white/10 bg-white/[0.06] px-1.5 text-[10px] leading-none text-slate-300 backdrop-blur sm:h-auto sm:gap-1.5 sm:px-2.5 sm:py-1 sm:text-[11px]"
      title={title}
    >
      <span
        className={`h-1.5 w-1.5 shrink-0 rounded-full ${DOT_STYLES[state]}`}
        aria-hidden="true"
      />
      <span className="sr-only font-medium sm:not-sr-only">{label}</span>
      <span className="font-mono font-semibold text-white">
        {state === 'checking' ? '…' : state}
      </span>
    </span>
  );
}

export function StatusBar({
  health,
  checking,
  onRefresh,
  onOpenApiKey,
  apiKeyOpen,
}: StatusBarProps) {
  const lastChecked = health.checkedAt
    ? `Last checked ${health.checkedAt}. ${health.detail}`
    : health.detail;

  return (
    <header className="sg-safe-top sticky top-0 z-40 border-b border-white/10 bg-[#070b16]/90 backdrop-blur-xl">
      <div className="mx-auto flex h-14 w-full max-w-[1280px] items-center justify-between gap-2 px-3 sm:h-16 sm:px-6">
        <a
          href="#top"
          className="flex shrink-0 items-center gap-2.5 rounded-md"
          aria-label="SolGuard home"
        >
          <SiteLogo />
          <span className="hidden text-[15px] font-semibold tracking-[-0.025em] text-white min-[420px]:inline">
            SolGuard
          </span>
        </a>

        <nav aria-label="Primary" className="hidden items-center gap-1 lg:flex">
          {NAV_LINKS.map((link) => (
            <a
              key={link.href}
              href={link.href}
              className="inline-flex min-h-10 items-center rounded-lg px-3 text-[13px] font-medium text-slate-300 transition-colors duration-150 hover:bg-white/5 hover:text-white"
            >
              {link.label}
            </a>
          ))}
        </nav>

        <div className="flex min-w-0 items-center justify-end gap-1 sm:gap-1.5">
          <StatusBadge label="Gateway" state={health.gateway} title={lastChecked} />
          <StatusBadge label="Engine" state={health.engine} title={lastChecked} />
          <button
            type="button"
            onClick={() => void onRefresh()}
            disabled={checking}
            aria-label="Refresh"
            title="Refresh gateway health"
            className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-lg border border-white/10 bg-white/[0.06] text-slate-300 transition-colors duration-150 hover:bg-white/10 hover:text-white disabled:cursor-not-allowed disabled:opacity-50 sm:h-8 sm:w-8"
          >
            {checking ? (
              <Spinner className="h-4 w-4 sm:h-3.5 sm:w-3.5" />
            ) : (
              <svg
                viewBox="0 0 24 24"
                fill="none"
                className="h-4 w-4 sm:h-3.5 sm:w-3.5"
                aria-hidden="true"
              >
                <path
                  d="M20 11a8 8 0 1 0-2.34 6.34M20 4v7h-7"
                  stroke="currentColor"
                  strokeWidth="1.8"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              </svg>
            )}
          </button>
          <button
            type="button"
            onClick={onOpenApiKey}
            aria-haspopup="dialog"
            aria-expanded={apiKeyOpen}
            aria-label="API Key settings"
            title="API Key settings"
            className="inline-flex h-11 w-11 shrink-0 items-center justify-center gap-1.5 rounded-lg border border-white/10 bg-white/[0.06] text-[11px] font-medium text-slate-300 transition-colors duration-150 hover:bg-white/10 hover:text-white sm:h-8 sm:w-auto sm:px-2.5"
          >
            <svg
              viewBox="0 0 24 24"
              fill="none"
              className="h-4 w-4 sm:h-3.5 sm:w-3.5"
              aria-hidden="true"
            >
              <circle cx="8.5" cy="15.5" r="3.5" stroke="currentColor" strokeWidth="1.7" />
              <path
                d="M11 13l8-8m-2.5 2.5l2 2M14.5 12l1.5 1.5"
                stroke="currentColor"
                strokeWidth="1.7"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            </svg>
            <span className="hidden lg:inline">API Key</span>
          </button>
          <a
            href="#simulator"
            aria-label="Launch Console"
            className="inline-flex h-11 w-11 shrink-0 items-center justify-center gap-1.5 rounded-lg bg-white px-0 text-xs font-semibold text-[#070b16] transition-colors duration-150 hover:bg-sky-100 sm:h-9 sm:w-auto sm:px-3.5"
          >
            <span className="hidden sm:inline">Launch Console</span>
            <svg
              viewBox="0 0 20 20"
              fill="none"
              className="h-4 w-4 sm:h-3 sm:w-3"
              aria-hidden="true"
            >
              <path
                d="M4.5 10h11m-4-4l4 4-4 4"
                stroke="currentColor"
                strokeWidth="1.7"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            </svg>
          </a>
        </div>
      </div>

      <div className="border-t border-white/10 bg-[#070b16]/60 lg:hidden">
        <nav
          aria-label="Section navigation"
          className="sg-scrollbar-none mx-auto flex max-w-[1280px] items-center gap-1 overflow-x-auto px-2 py-1 text-xs font-medium text-slate-400 sm:gap-2 sm:px-4"
        >
          {NAV_LINKS.map((link) => (
            <a
              key={link.href}
              href={link.href}
              className="inline-flex min-h-11 shrink-0 items-center whitespace-nowrap rounded-lg px-3 transition-colors duration-150 hover:bg-white/5 hover:text-white active:bg-white/10"
            >
              {link.label}
            </a>
          ))}
        </nav>
      </div>
    </header>
  );
}
