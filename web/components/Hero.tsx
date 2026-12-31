const TRUST_ITEMS = [
  "Rust Simulation Engine",
  "v0 + LUT Decoding",
  "8 Security Rules",
  "Zero-Custody",
];

function CheckIcon() {
  return (
    <span className="flex h-4 w-4 shrink-0 items-center justify-center rounded-full border border-[#e4e4e7] bg-white text-[#111111]">
      <svg
        viewBox="0 0 12 12"
        fill="none"
        className="h-2.5 w-2.5"
        aria-hidden="true"
      >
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
    <section className="relative overflow-hidden border-b border-[#e4e4e7] bg-white">
      <div
        className="sg-hero-grid pointer-events-none absolute inset-0"
        aria-hidden="true"
      />
      <div className="relative mx-auto w-full max-w-[1200px] px-4 pb-14 pt-14 text-center sm:px-6 sm:pb-20 sm:pt-24">
        <div className="inline-flex items-center gap-2 rounded-full border border-[#e4e4e7] bg-[#fafafa] px-3 py-1.5 text-[10.5px] font-semibold uppercase tracking-[0.14em] text-[#52525b] sm:text-[11px]">
          <span
            className="h-1.5 w-1.5 rounded-full bg-[#111111]"
            aria-hidden="true"
          />
          Solana Pre-Execution Firewall · v0.2.0
        </div>

        <h1 className="mx-auto mt-6 max-w-4xl text-balance text-[38px] font-semibold leading-[1.04] tracking-[-0.045em] text-[#111111] sm:text-[56px] lg:text-[68px]">
          Simulate every Solana transaction before you sign.
        </h1>

        <p className="mx-auto mt-5 max-w-2xl text-pretty text-sm leading-6 text-[#52525b] sm:text-base sm:leading-7">
          Decode v0 and legacy wire transactions with LUT resolution, enrich
          with RPC SOL and SPL balance diffs, and enforce 8 deterministic risk
          rules before a wallet signs.
        </p>

        <div className="mt-8 flex flex-col items-center justify-center gap-3 sm:flex-row">
          <a
            href="#simulator"
            className="inline-flex h-11 w-full items-center justify-center gap-2 rounded-lg bg-[#111111] px-5 text-sm font-semibold text-white transition-colors duration-150 hover:bg-[#27272a] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#111111]/30 focus-visible:ring-offset-2 focus-visible:ring-offset-white sm:w-auto"
          >
            Try Live Simulator
            <svg
              viewBox="0 0 20 20"
              fill="none"
              className="h-3.5 w-3.5"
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
          <a
            href="#how-it-works"
            className="inline-flex h-11 w-full items-center justify-center rounded-lg border border-[#e4e4e7] bg-white px-5 text-sm font-semibold text-[#111111] transition-colors duration-150 hover:bg-[#fafafa] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#111111]/20 sm:w-auto"
          >
            View Documentation / SDK
          </a>
        </div>

        <ul className="mx-auto mt-12 grid max-w-3xl grid-cols-2 gap-x-6 gap-y-3 border-t border-[#e4e4e7] pt-6 text-left sm:grid-cols-4">
          {TRUST_ITEMS.map((item) => (
            <li
              key={item}
              className="flex min-w-0 items-center gap-2 text-[12px] font-medium text-[#52525b]"
            >
              <CheckIcon />
              <span className="min-w-0">{item}</span>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}
