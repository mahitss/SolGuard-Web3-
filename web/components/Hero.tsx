const TRUST_ITEMS = [
  'Rust simulation engine',
  'v0 + LUT decoding',
  '8 deterministic rules',
  'Zero custody',
];

const SIGNALS = [
  { label: 'Wire transaction', value: 'v0 · 2 signatures' },
  { label: 'Lookup tables', value: 'Resolved' },
  { label: 'RPC enrichment', value: 'SOL + SPL' },
  { label: 'Risk engine', value: '8 rules' },
];

function CheckIcon() {
  return (
    <span className="flex h-4 w-4 shrink-0 items-center justify-center rounded-full border border-sky-400/30 bg-sky-400/10 text-sky-300">
      <svg viewBox="0 0 12 12" fill="none" className="h-2.5 w-2.5" aria-hidden="true">
        <path
          d="M2.5 6.2l2.2 2.2 4.8-4.9"
          stroke="currentColor"
          strokeWidth="1.5"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </svg>
    </span>
  );
}

export function Hero() {
  return (
    <section className="relative overflow-hidden bg-[#070b16] text-white">
      <div
        className="sg-grid-bg-dark sg-mask-fade pointer-events-none absolute inset-0"
        aria-hidden
      />
      <div
        className="pointer-events-none absolute -top-40 left-[10%] h-[520px] w-[520px] rounded-full bg-[#0ea5e9]/20 blur-[130px]"
        aria-hidden
      />
      <div
        className="pointer-events-none absolute -right-20 top-24 h-[420px] w-[420px] rounded-full bg-indigo-500/15 blur-[120px]"
        aria-hidden
      />
      <div className="relative mx-auto grid w-full max-w-[1200px] items-center gap-12 px-4 pb-20 pt-16 sm:px-6 sm:pb-28 sm:pt-24 lg:grid-cols-[minmax(0,1.05fr)_minmax(0,0.95fr)] lg:gap-14">
        <div className="min-w-0 text-center lg:text-left">
          <div className="inline-flex items-center gap-2 rounded-full border border-white/10 bg-white/5 px-3 py-1.5 text-[10.5px] font-semibold uppercase tracking-[0.16em] text-sky-200 backdrop-blur">
            <span className="h-1.5 w-1.5 rounded-full bg-sky-400" aria-hidden="true" />
            Solana pre-execution firewall · v0.2.0
          </div>

          <h1 className="mx-auto mt-6 max-w-3xl text-balance text-[36px] font-semibold leading-[1.05] tracking-[-0.045em] text-white min-[400px]:text-[40px] sm:text-[56px] lg:mx-0 lg:text-[64px]">
            Simulate every Solana transaction{' '}
            <span className="sg-text-gradient">before you sign.</span>
          </h1>

          <p className="mx-auto mt-5 max-w-2xl text-pretty text-sm leading-6 text-slate-400 sm:text-base sm:leading-7 lg:mx-0">
            Decode v0 and legacy wire transactions with LUT resolution, enrich with RPC SOL and SPL
            balance diffs, and enforce 8 deterministic risk rules before a wallet signs.
          </p>

          <div className="mt-8 flex flex-col items-center justify-center gap-3 sm:flex-row lg:justify-start">
            <a
              href="#simulator"
              className="inline-flex h-11 w-full items-center justify-center gap-2 rounded-xl bg-white px-5 text-sm font-semibold text-[#070b16] shadow-[0_8px_30px_rgba(56,189,248,0.18)] transition-all duration-150 hover:bg-sky-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-300 focus-visible:ring-offset-2 focus-visible:ring-offset-[#070b16] sm:w-auto"
            >
              Try Live Simulator
              <svg viewBox="0 0 20 20" fill="none" className="h-3.5 w-3.5" aria-hidden="true">
                <path
                  d="M4.5 10h11m-4-4l4 4-4 4"
                  stroke="currentColor"
                  strokeWidth="1.7"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              </svg>
            </a>
            <a
              href="/docs"
              className="inline-flex h-11 w-full items-center justify-center rounded-xl border border-white/15 bg-white/5 px-5 text-sm font-semibold text-white backdrop-blur transition-colors duration-150 hover:border-white/25 hover:bg-white/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/30 sm:w-auto"
            >
              View Documentation / SDK
            </a>
          </div>

          <ul className="mx-auto mt-11 grid max-w-2xl grid-cols-2 gap-x-5 gap-y-3 border-t border-white/10 pt-6 text-left sm:grid-cols-4 lg:mx-0">
            {TRUST_ITEMS.map((item) => (
              <li
                key={item}
                className="flex min-w-0 items-center gap-2 text-[11.5px] font-medium text-slate-300"
              >
                <CheckIcon />
                <span className="min-w-0">{item}</span>
              </li>
            ))}
          </ul>
        </div>

        <div className="relative mx-auto min-w-0 w-full max-w-[520px]" aria-hidden="true">
          <div className="absolute -inset-4 rounded-[2rem] bg-gradient-to-br from-sky-400/20 via-transparent to-indigo-400/10 blur-2xl" />
          <div className="relative overflow-hidden rounded-2xl border border-white/10 bg-[#0b1220]/90 shadow-[0_30px_90px_rgba(0,0,0,0.5)] backdrop-blur">
            <div className="flex items-center justify-between gap-3 border-b border-white/10 bg-white/[0.03] px-4 py-3">
              <div className="flex min-w-0 items-center gap-2.5">
                <span className="flex items-center gap-1.5">
                  <span className="h-2.5 w-2.5 rounded-full bg-white/15" />
                  <span className="h-2.5 w-2.5 rounded-full bg-white/15" />
                  <span className="h-2.5 w-2.5 rounded-full bg-white/15" />
                </span>
                <span className="truncate font-mono text-[11px] text-slate-400">
                  solguard · evaluation trace
                </span>
              </div>
              <span className="inline-flex shrink-0 items-center gap-1.5 rounded-full border border-emerald-400/20 bg-emerald-400/10 px-2.5 py-1 font-mono text-[10px] font-medium text-emerald-300">
                <span className="h-1.5 w-1.5 rounded-full bg-emerald-400" />
                200 OK
              </span>
            </div>

            <div className="p-4 sm:p-5">
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-white/10 bg-white/[0.03] px-3.5 py-3">
                <code className="font-mono text-[11px] text-sky-300">POST /v1/simulate</code>
                <span className="font-mono text-[10.5px] text-slate-500">deterministic · 24ms</span>
              </div>

              <div className="mt-4 grid gap-2">
                {SIGNALS.map((signal) => (
                  <div
                    key={signal.label}
                    className="flex items-center justify-between gap-3 rounded-lg border border-white/[0.07] bg-white/[0.02] px-3 py-2.5"
                  >
                    <span className="text-[11.5px] text-slate-400">{signal.label}</span>
                    <span className="font-mono text-[11px] font-medium text-slate-200">
                      {signal.value}
                    </span>
                  </div>
                ))}
              </div>

              <div className="mt-4 rounded-xl border border-white/10 bg-gradient-to-br from-white/[0.06] to-transparent p-3.5">
                <div className="flex items-center justify-between text-[10px] font-semibold uppercase tracking-[0.14em] text-slate-500">
                  <span>Evaluation pipeline</span>
                  <span className="font-mono text-sky-300">ready</span>
                </div>
                <div className="mt-3 h-1.5 overflow-hidden rounded-full bg-white/10">
                  <div className="h-full w-[72%] rounded-full bg-gradient-to-r from-sky-400 via-cyan-300 to-indigo-300" />
                </div>
                <div className="mt-3 flex items-center justify-between font-mono text-[10.5px] text-slate-500">
                  <span>decode → enrich → enforce</span>
                  <span>live</span>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
