const PRO_FEATURES = [
  "Higher gateway rate limits",
  "Priority RPC enrichment",
  "API key SLA",
  "Dodo Payments test-mode checkout",
];

const FREE_FEATURES = [
  "Offline transaction decoding and 8-rule risk engine",
  "Configurable local gateway rate limits",
  "Optional SOLANA_RPC_URL simulation on the engine",
  "No payment method required",
];

function resolveCheckoutUrl(raw: string | undefined): string | null {
  const trimmed = raw?.trim();
  if (!trimmed) {
    return null;
  }
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== "https:" && parsed.protocol !== "http:") {
      return null;
    }
    return parsed.toString();
  } catch {
    return null;
  }
}

export function PlansBilling() {
  const checkoutUrl = resolveCheckoutUrl(
    process.env.NEXT_PUBLIC_DODO_CHECKOUT_URL,
  );
  const guidanceId = "dodo-checkout-guidance";

  return (
    <section
      aria-labelledby="plans-billing-heading"
      data-testid="plans-billing"
      className="min-w-0 rounded-2xl border border-slate-800 bg-slate-900/40 p-5 sm:p-6"
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <h2
              id="plans-billing-heading"
              className="text-sm font-semibold uppercase tracking-[0.14em] text-slate-300"
            >
              Plans &amp; Billing
            </h2>
            <span className="rounded-md border border-amber-400/40 bg-amber-400/10 px-2 py-0.5 text-[11px] font-medium text-amber-300">
              Test Mode / Preview
            </span>
          </div>
          <p className="mt-2 max-w-2xl text-sm leading-6 text-slate-400">
            Billing is optional. Local development and this console stay fully
            usable on the Free tier without Dodo Payments keys.
          </p>
        </div>
      </div>

      <div className="mt-5 grid min-w-0 gap-4 md:grid-cols-2">
        <article className="min-w-0 rounded-xl border border-slate-800 bg-slate-950/60 p-4 sm:p-5">
          <div className="flex items-baseline justify-between gap-3">
            <h3 className="text-base font-semibold text-white">Free</h3>
            <span className="font-mono text-sm text-slate-400">$0</span>
          </div>
          <p className="mt-1 text-xs uppercase tracking-[0.14em] text-slate-500">
            Local / Developer
          </p>
          <ul className="mt-4 flex flex-col gap-2 text-sm leading-6 text-slate-300">
            {FREE_FEATURES.map((feature) => (
              <li key={feature} className="flex min-w-0 gap-2">
                <span aria-hidden="true" className="text-emerald-400">
                  &#8226;
                </span>
                <span className="min-w-0 break-words">{feature}</span>
              </li>
            ))}
          </ul>
        </article>

        <article className="min-w-0 rounded-xl border border-emerald-400/30 bg-emerald-400/[0.04] p-4 sm:p-5">
          <div className="flex items-baseline justify-between gap-3">
            <h3 className="text-base font-semibold text-white">Pro</h3>
            <span className="rounded-md border border-emerald-400/30 bg-emerald-400/10 px-2 py-0.5 text-[11px] font-medium text-emerald-300">
              Test Mode
            </span>
          </div>
          <p className="mt-1 text-xs uppercase tracking-[0.14em] text-slate-500">
            Preview tier
          </p>
          <ul className="mt-4 flex flex-col gap-2 text-sm leading-6 text-slate-300">
            {PRO_FEATURES.map((feature) => (
              <li key={feature} className="flex min-w-0 gap-2">
                <span aria-hidden="true" className="text-emerald-400">
                  &#8226;
                </span>
                <span className="min-w-0 break-words">{feature}</span>
              </li>
            ))}
          </ul>
          <div className="mt-5 flex flex-col gap-2">
            {checkoutUrl ? (
              <a
                href={checkoutUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex w-full items-center justify-center rounded-md border border-emerald-400/50 bg-emerald-400/15 px-3 py-2 text-sm font-medium text-emerald-200 transition hover:border-emerald-300 hover:bg-emerald-400/25 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-400/60 sm:w-auto"
              >
                Continue to Test-Mode Checkout
              </a>
            ) : (
              <button
                type="button"
                disabled
                aria-describedby={guidanceId}
                className="inline-flex w-full cursor-not-allowed items-center justify-center rounded-md border border-slate-700 bg-slate-800/70 px-3 py-2 text-sm font-medium text-slate-400 opacity-70 sm:w-auto"
              >
                Upgrade to Pro (Test Mode)
              </button>
            )}
            <p
              id={guidanceId}
              className="text-xs leading-5 text-slate-500"
            >
              {checkoutUrl
                ? "Opens the configured public Dodo Payments test-mode checkout link. No real charges are made in Test Mode / Preview."
                : "Test-mode checkout is not configured. Set NEXT_PUBLIC_DODO_CHECKOUT_URL in web/ to enable the upgrade link."}
            </p>
          </div>
        </article>
      </div>
    </section>
  );
}
