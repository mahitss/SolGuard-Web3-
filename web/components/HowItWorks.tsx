'use client';

import { useState } from 'react';

const STEPS = [
  {
    number: '01',
    title: 'Encode or Fetch',
    description:
      'Paste a base64 wire transaction or compose a deterministic EvaluateRequest snapshot in the playground.',
  },
  {
    number: '02',
    title: 'Decode & Simulate',
    description:
      'The gateway resolves lookup tables, enriches RPC SOL and SPL balance diffs, and forwards to the Rust engine.',
  },
  {
    number: '03',
    title: 'Enforce Verdict',
    description:
      'Receive a 0–100 risk score, structured findings, and a Safe, Caution, or CriticalBlock decision before signing.',
  },
];

const SDK_SNIPPET = `import { SolGuardClient } from "@solguard/sdk";

const client = new SolGuardClient({
  baseUrl: process.env.NEXT_PUBLIC_GATEWAY_URL!,
});

const report = await client.simulate(snapshot);

if (report.severity === "CriticalBlock") {
  throw new Error("Transaction blocked by SolGuard");
}`;

export function HowItWorks() {
  const [copied, setCopied] = useState(false);

  async function handleCopy() {
    try {
      await navigator.clipboard.writeText(SDK_SNIPPET);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1600);
    } catch {
      setCopied(false);
    }
  }

  return (
    <section
      id="how-it-works"
      aria-labelledby="how-it-works-heading"
      className="scroll-mt-28 border-b border-slate-200/80 bg-[#f6f8fb] py-16 sm:scroll-mt-20 sm:py-28"
    >
      <div className="mx-auto w-full max-w-[1200px] px-4 sm:px-6">
        <div className="mx-auto max-w-2xl text-center">
          <p className="inline-flex items-center gap-2 rounded-full border border-slate-200 bg-white px-3 py-1 text-[10.5px] font-semibold uppercase tracking-[0.16em] text-slate-600">
            How It Works
          </p>
          <h2
            id="how-it-works-heading"
            className="mt-4 text-balance text-3xl font-semibold tracking-[-0.04em] text-[#0b1220] sm:text-4xl"
          >
            Three steps from wire bytes to a confident verdict.
          </h2>
          <p className="mt-4 text-pretty text-sm leading-6 text-slate-600 sm:text-base sm:leading-7">
            Deterministic by design. The same request produces the same report every time, with no
            hidden heuristics.
          </p>
        </div>

        <ol className="mt-12 grid gap-4 md:grid-cols-3 md:gap-5">
          {STEPS.map((step) => (
            <li
              key={step.number}
              className="min-w-0 rounded-2xl border border-slate-200 bg-white p-6 shadow-[0_1px_2px_rgba(15,23,42,0.04)]"
            >
              <span className="inline-flex h-9 w-9 items-center justify-center rounded-xl bg-[#0b1220] font-mono text-[11px] font-semibold tabular-nums text-sky-300 shadow-[inset_0_0_0_1px_rgba(255,255,255,0.1)]">
                {step.number}
              </span>
              <h3 className="mt-4 text-[15px] font-semibold tracking-[-0.02em] text-[#0b1220]">
                {step.title}
              </h3>
              <p className="mt-2 text-[13px] leading-6 text-slate-600">{step.description}</p>
            </li>
          ))}
        </ol>

        <div className="relative mx-auto mt-14 max-w-3xl sm:mt-16">
          <div
            className="absolute -inset-3 rounded-[1.75rem] bg-gradient-to-r from-sky-400/15 via-cyan-300/10 to-indigo-400/15 blur-2xl"
            aria-hidden="true"
          />
          <div className="relative overflow-hidden rounded-2xl border border-white/10 bg-[#070b16] shadow-[0_28px_70px_-24px_rgba(7,11,22,0.55)]">
            <div className="flex items-center justify-between gap-3 border-b border-white/10 bg-white/[0.03] px-4 py-3">
              <div className="flex min-w-0 items-center gap-2.5">
                <span className="flex items-center gap-1.5" aria-hidden="true">
                  <span className="h-2.5 w-2.5 rounded-full bg-rose-400/60" />
                  <span className="h-2.5 w-2.5 rounded-full bg-amber-400/60" />
                  <span className="h-2.5 w-2.5 rounded-full bg-emerald-400/60" />
                </span>
                <span className="truncate font-mono text-[11px] text-slate-400">
                  quickstart.ts · @solguard/sdk
                </span>
              </div>
              <button
                type="button"
                onClick={() => void handleCopy()}
                aria-label={copied ? 'SDK snippet copied' : 'Copy SDK code snippet'}
                className="inline-flex h-10 min-w-16 shrink-0 items-center justify-center gap-1.5 rounded-md border border-white/10 bg-white/5 px-3 text-[11px] font-medium text-slate-200 transition-colors duration-150 hover:bg-white/10 sm:h-7 sm:px-2.5"
              >
                {copied ? 'Copied' : 'Copy'}
              </button>
            </div>
            <pre className="overflow-x-auto p-4 font-mono text-[12px] leading-6 text-slate-200 sm:p-5">
              <code>{SDK_SNIPPET}</code>
            </pre>
          </div>
        </div>
      </div>
    </section>
  );
}
