"use client";

import { useState } from "react";

const STEPS = [
  {
    number: "01",
    title: "Encode or Fetch",
    description:
      "Paste a base64 wire transaction or compose a deterministic EvaluateRequest snapshot in the playground.",
  },
  {
    number: "02",
    title: "Decode & Simulate",
    description:
      "The gateway resolves lookup tables, enriches RPC SOL and SPL balance diffs, and forwards to the Rust engine.",
  },
  {
    number: "03",
    title: "Enforce Verdict",
    description:
      "Receive a 0–100 risk score, structured findings, and a Safe, Caution, or CriticalBlock decision before signing.",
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
      className="scroll-mt-28 border-b border-[#e4e4e7] bg-[#fafafa] py-16 sm:scroll-mt-24 sm:py-24"
    >
      <div className="mx-auto w-full max-w-[1200px] px-4 sm:px-6">
        <div className="mx-auto max-w-2xl text-center">
          <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-[#52525b]">
            How It Works
          </p>
          <h2
            id="how-it-works-heading"
            className="mt-2 text-balance text-3xl font-semibold tracking-[-0.04em] text-[#111111] sm:text-4xl"
          >
            Three steps from wire bytes to a confident verdict.
          </h2>
          <p className="mt-3 text-sm leading-6 text-[#52525b] sm:text-base">
            Deterministic by design. The same request produces the same report
            every time, with no hidden heuristics.
          </p>
        </div>

        <ol className="mt-10 grid gap-6 md:grid-cols-3 md:gap-0 md:divide-x md:divide-[#e4e4e7]">
          {STEPS.map((step) => (
            <li
              key={step.number}
              className="min-w-0 md:px-7 md:first:pl-0 md:last:pr-0"
            >
              <span className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-[#e4e4e7] bg-white font-mono text-[11px] font-semibold tabular-nums text-[#111111]">
                {step.number}
              </span>
              <h3 className="mt-4 text-base font-semibold tracking-[-0.02em] text-[#111111]">
                {step.title}
              </h3>
              <p className="mt-2 text-[13px] leading-6 text-[#52525b]">
                {step.description}
              </p>
            </li>
          ))}
        </ol>

        <div className="mx-auto mt-12 max-w-3xl overflow-hidden rounded-2xl border border-[#27272a] bg-[#18181b] shadow-[0_20px_50px_rgba(17,17,17,0.14)] sm:mt-16">
          <div className="flex items-center justify-between gap-3 border-b border-white/10 bg-[#1f1f23] px-3 py-2.5 sm:px-4">
            <div className="flex min-w-0 items-center gap-2.5">
              <span className="flex items-center gap-1.5" aria-hidden="true">
                <span className="h-2 w-2 rounded-full bg-white/20" />
                <span className="h-2 w-2 rounded-full bg-white/20" />
                <span className="h-2 w-2 rounded-full bg-white/20" />
              </span>
              <span className="truncate font-mono text-[11px] text-[#a1a1aa]">
                quickstart.ts · @solguard/sdk
              </span>
            </div>
            <button
              type="button"
              onClick={() => void handleCopy()}
              aria-label={
                copied ? "SDK snippet copied" : "Copy SDK code snippet"
              }
              className="inline-flex h-7 shrink-0 items-center gap-1.5 rounded-md border border-white/10 bg-white/5 px-2.5 text-[11px] font-medium text-[#e4e4e7] transition-colors duration-150 hover:bg-white/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/30"
            >
              {copied ? "Copied" : "Copy"}
            </button>
          </div>
          <pre className="overflow-x-auto p-4 font-mono text-[12px] leading-6 text-[#e4e4e7] sm:p-5 sm:text-[12.5px]">
            <code>{SDK_SNIPPET}</code>
          </pre>
        </div>
      </div>
    </section>
  );
}
