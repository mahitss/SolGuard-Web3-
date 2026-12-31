"use client";

import type { BadgeState, HealthSnapshot } from "./useGatewayHealth";
import { SiteLogo } from "./SiteLogo";
import { Spinner } from "./Spinner";

interface StatusBarProps {
  health: HealthSnapshot;
  checking: boolean;
  onRefresh: () => void | Promise<void>;
  onOpenApiKey: () => void;
  apiKeyOpen: boolean;
}

const DOT_STYLES: Record<BadgeState, string> = {
  checking: "animate-pulse bg-[#a1a1aa]",
  ok: "bg-emerald-500",
  unavailable: "bg-amber-500",
  offline: "bg-red-500",
};

const NAV_LINKS = [
  { href: "#simulator", label: "Simulator" },
  { href: "#capabilities", label: "Capabilities" },
  { href: "#how-it-works", label: "How It Works" },
  { href: "#pricing", label: "Pricing" },
];

function StatusBadge({
  label,
  state,
  title,
}: {
  label: string;
  state: BadgeState;
  title: string;
}) {
  return (
    <span
      className="inline-flex items-center gap-1 rounded-full border border-[#e4e4e7] bg-[#fafafa] px-1.5 py-1 text-[10px] leading-none text-[#52525b] sm:gap-1.5 sm:px-2.5 sm:text-[11px]"
      title={title}
    >
      <span
        className={`h-1.5 w-1.5 shrink-0 rounded-full ${DOT_STYLES[state]}`}
        aria-hidden="true"
      />
      <span className="sr-only font-medium sm:not-sr-only">{label}</span>
      <span className="font-mono font-semibold text-[#111111]">
        {state === "checking" ? "…" : state}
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
    <header className="sticky top-0 z-40 border-b border-[#e4e4e7] bg-white">
      <div className="mx-auto flex h-14 w-full max-w-[1240px] items-center justify-between gap-2 px-3 sm:h-16 sm:px-6">
        <a
          href="#top"
          className="flex shrink-0 items-center gap-2 rounded-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#111111]/20"
          aria-label="SolGuard home"
        >
          <SiteLogo />
          <span className="text-[15px] font-semibold tracking-[-0.025em] text-[#111111]">
            SolGuard
          </span>
        </a>

        <nav
          aria-label="Primary"
          className="hidden items-center gap-7 lg:flex"
        >
          {NAV_LINKS.map((link) => (
            <a
              key={link.href}
              href={link.href}
              className="rounded text-[13px] font-medium text-[#52525b] transition-colors duration-150 hover:text-[#111111] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#111111]/20"
            >
              {link.label}
            </a>
          ))}
        </nav>

        <div className="flex min-w-0 items-center justify-end gap-1 sm:gap-1.5">
          <StatusBadge
            label="Gateway"
            state={health.gateway}
            title={lastChecked}
          />
          <StatusBadge
            label="Engine"
            state={health.engine}
            title={lastChecked}
          />
          <button
            type="button"
            onClick={() => void onRefresh()}
            disabled={checking}
            aria-label="Refresh"
            title="Refresh gateway health"
            className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-[#e4e4e7] bg-white text-[#52525b] transition-colors duration-150 hover:bg-[#fafafa] hover:text-[#111111] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#111111]/20 disabled:cursor-not-allowed disabled:opacity-50"
          >
            {checking ? (
              <Spinner className="h-3.5 w-3.5" />
            ) : (
              <svg
                viewBox="0 0 24 24"
                fill="none"
                className="h-3.5 w-3.5"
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
            className="inline-flex h-8 shrink-0 items-center gap-1.5 rounded-lg border border-[#e4e4e7] bg-white px-2 text-[11px] font-medium text-[#52525b] transition-colors duration-150 hover:bg-[#fafafa] hover:text-[#111111] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#111111]/20 sm:px-2.5"
          >
            <svg
              viewBox="0 0 24 24"
              fill="none"
              className="h-3.5 w-3.5"
              aria-hidden="true"
            >
              <circle
                cx="8.5"
                cy="15.5"
                r="3.5"
                stroke="currentColor"
                strokeWidth="1.7"
              />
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
            className="inline-flex h-8 shrink-0 items-center gap-1.5 rounded-lg bg-[#111111] px-2.5 text-[11px] font-semibold text-white transition-colors duration-150 hover:bg-[#27272a] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#111111]/30 focus-visible:ring-offset-2 focus-visible:ring-offset-white sm:h-9 sm:px-3.5 sm:text-xs"
          >
            <span className="sm:hidden">Launch</span>
            <span className="hidden sm:inline">Launch Console</span>
            <svg
              viewBox="0 0 20 20"
              fill="none"
              className="h-3 w-3"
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

      <div className="border-t border-[#e4e4e7] bg-white lg:hidden">
        <nav
          aria-label="Section navigation"
          className="mx-auto flex max-w-[1240px] items-center justify-center gap-5 overflow-x-auto px-3 py-2 text-[11px] font-medium text-[#52525b] sm:gap-8 sm:text-xs"
        >
          {NAV_LINKS.map((link) => (
            <a
              key={link.href}
              href={link.href}
              className="whitespace-nowrap rounded transition-colors duration-150 hover:text-[#111111] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#111111]/20"
            >
              {link.label}
            </a>
          ))}
        </nav>
      </div>
    </header>
  );
}
