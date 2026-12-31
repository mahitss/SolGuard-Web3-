import type { ReactNode } from "react";

interface Capability {
  title: string;
  description: string;
  icon: ReactNode;
}

const iconProps = {
  viewBox: "0 0 24 24",
  fill: "none",
  className: "h-5 w-5",
  "aria-hidden": true as const,
};

const CAPABILITIES: Capability[] = [
  {
    title: "v0 & LUT Resolution",
    description:
      "Decode legacy and v0 wire transactions, resolve Address Lookup Tables via RPC, and reject deactivated accounts before scoring.",
    icon: (
      <svg {...iconProps}>
        <path
          d="M4 7.5h10.5M4 12h16M4 16.5h7M17.5 7.5l2 2-2 2"
          stroke="currentColor"
          strokeWidth="1.7"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </svg>
    ),
  },
  {
    title: "RPC Balance Diffs (SOL & SPL)",
    description:
      "Enrich raw transactions with pre/post SOL lamports and SPL token balance changes using getBalance and simulateTransaction.",
    icon: (
      <svg {...iconProps}>
        <path
          d="M5 16V8m7 8V5m7 11v-6"
          stroke="currentColor"
          strokeWidth="1.7"
          strokeLinecap="round"
        />
        <path
          d="M3.5 19.5h17"
          stroke="currentColor"
          strokeWidth="1.7"
          strokeLinecap="round"
        />
      </svg>
    ),
  },
  {
    title: "CPI Call-Graph Extraction",
    description:
      "Surface nested cross-program invocations so unknown program calls and hidden delegate spenders cannot hide in the stack.",
    icon: (
      <svg {...iconProps}>
        <circle
          cx="6"
          cy="6"
          r="2.2"
          stroke="currentColor"
          strokeWidth="1.7"
        />
        <circle
          cx="18"
          cy="12"
          r="2.2"
          stroke="currentColor"
          strokeWidth="1.7"
        />
        <circle
          cx="6"
          cy="18"
          r="2.2"
          stroke="currentColor"
          strokeWidth="1.7"
        />
        <path
          d="M8.1 6.8l7.8 4.3M8.1 17.2l7.8-4.3M6 8.2v7.6"
          stroke="currentColor"
          strokeWidth="1.7"
          strokeLinecap="round"
        />
      </svg>
    ),
  },
  {
    title: "8 Deterministic Risk Rules",
    description:
      "Score snapshots from 0–100 with repeatable Safe, Caution, and CriticalBlock verdicts. No LLM guesswork, no nondeterminism.",
    icon: (
      <svg {...iconProps}>
        <path
          d="M12 3.5l7 2.8v5c0 4.2-2.7 7.1-7 9.2-4.3-2.1-7-5-7-9.2v-5l7-2.8z"
          stroke="currentColor"
          strokeWidth="1.7"
          strokeLinejoin="round"
        />
        <path
          d="M8.8 12.1l2 2 4.2-4.3"
          stroke="currentColor"
          strokeWidth="1.7"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </svg>
    ),
  },
  {
    title: "TypeScript SDK & Go Gateway",
    description:
      "Drop the typed @solguard/sdk into any client, backed by a low-latency Go gateway with tier-aware rate limits and request tracing.",
    icon: (
      <svg {...iconProps}>
        <path
          d="M8.5 8L4 12l4.5 4M15.5 8l4.5 4-4.5 4M13.5 5l-3 14"
          stroke="currentColor"
          strokeWidth="1.7"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </svg>
    ),
  },
  {
    title: "Prometheus & Postgres Ready",
    description:
      "Export low-cardinality Prometheus metrics, persist billing entitlements in PostgreSQL, and ship with advisory-locked migrations.",
    icon: (
      <svg {...iconProps}>
        <ellipse
          cx="12"
          cy="6"
          rx="6.5"
          ry="2.8"
          stroke="currentColor"
          strokeWidth="1.7"
        />
        <path
          d="M5.5 6v6c0 1.55 2.9 2.8 6.5 2.8s6.5-1.25 6.5-2.8V6M5.5 12v6c0 1.55 2.9 2.8 6.5 2.8s6.5-1.25 6.5-2.8v-6"
          stroke="currentColor"
          strokeWidth="1.7"
          strokeLinecap="round"
        />
      </svg>
    ),
  },
];

export function Capabilities() {
  return (
    <section
      id="capabilities"
      aria-labelledby="capabilities-heading"
      className="scroll-mt-28 border-b border-[#e4e4e7] bg-white py-16 sm:scroll-mt-24 sm:py-24"
    >
      <div className="mx-auto w-full max-w-[1200px] px-4 sm:px-6">
        <div className="mx-auto max-w-2xl text-center">
          <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-[#52525b]">
            Capabilities
          </p>
          <h2
            id="capabilities-heading"
            className="mt-2 text-balance text-3xl font-semibold tracking-[-0.04em] text-[#111111] sm:text-4xl"
          >
            Everything you need before a signature leaves the wallet.
          </h2>
          <p className="mt-3 text-sm leading-6 text-[#52525b] sm:text-base">
            A production-minded inspection layer for Solana transactions — from
            wire bytes and lookup tables to RPC enrichment and deterministic
            verdicts.
          </p>
        </div>

        <div className="mt-10 grid gap-4 sm:grid-cols-2 sm:gap-5 lg:grid-cols-3">
          {CAPABILITIES.map((capability, index) => (
            <article
              key={capability.title}
              className="group flex min-w-0 flex-col rounded-2xl border border-[#e4e4e7] bg-white p-5 shadow-[0_1px_2px_rgba(17,17,17,0.03)] transition-colors duration-150 hover:border-[#a1a1aa] sm:p-6"
            >
              <div className="flex items-start justify-between gap-3">
                <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-[#e4e4e7] bg-[#f4f4f5] text-[#111111]">
                  {capability.icon}
                </span>
                <span className="font-mono text-[10px] tabular-nums text-[#52525b]/50">
                  {String(index + 1).padStart(2, "0")}
                </span>
              </div>
              <h3 className="mt-4 text-base font-semibold tracking-[-0.02em] text-[#111111]">
                {capability.title}
              </h3>
              <p className="mt-2 text-[13px] leading-6 text-[#52525b]">
                {capability.description}
              </p>
            </article>
          ))}
        </div>
      </div>
    </section>
  );
}
