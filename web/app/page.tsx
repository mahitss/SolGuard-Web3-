const services = [
  {
    name: "Engine",
    path: "engine/",
    role: "Rust simulation and risk-scoring foundation",
    state: "Health API + unit test",
  },
  {
    name: "Gateway",
    path: "gateway/",
    role: "Go API gateway and webhook boundary",
    state: "GET /health + unit test",
  },
  {
    name: "Web",
    path: "web/",
    role: "Next.js App Router developer console",
    state: "App shell builds",
  },
  {
    name: "SDK",
    path: "sdk/",
    role: "TypeScript client for gateway consumers",
    state: "SDK_VERSION export",
  },
];

const checks = [
  "cargo test",
  "go test -v ./...",
  "pnpm --filter @solguard/sdk typecheck",
  "pnpm --filter @solguard/web build",
];

export default function Home() {
  return (
    <main className="min-h-screen bg-slate-950 text-slate-100">
      <div className="mx-auto flex max-w-6xl flex-col gap-14 px-6 py-14 sm:px-10 lg:py-20">
        <header className="flex max-w-3xl flex-col items-start gap-6">
          <span className="rounded-full border border-emerald-400/30 bg-emerald-400/10 px-3 py-1 text-xs font-medium uppercase tracking-[0.18em] text-emerald-300">
            Prototype Scaffold · SG-M001.1
          </span>
          <div className="flex flex-col gap-4">
            <h1 className="text-4xl font-semibold tracking-tight text-white sm:text-6xl">
              SolGuard
            </h1>
            <p className="text-lg leading-8 text-slate-300 sm:text-xl">
              Solana transaction simulation and security firewall.
            </p>
            <p className="max-w-2xl text-base leading-7 text-slate-400">
              The monorepo foundation is in place. Simulation, risk scoring,
              persistence, and payment integrations are intentionally not
              implemented yet.
            </p>
          </div>
        </header>

        <section aria-labelledby="services-heading" className="flex flex-col gap-5">
          <div className="flex flex-col gap-1">
            <h2
              id="services-heading"
              className="text-xl font-semibold tracking-tight text-white"
            >
              Baseline services
            </h2>
            <p className="text-sm text-slate-400">
              Four independently verifiable scaffolds, no application logic.
            </p>
          </div>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {services.map((service) => (
              <article
                key={service.path}
                className="flex flex-col gap-4 rounded-2xl border border-slate-800 bg-slate-900/60 p-6 transition-colors hover:border-slate-700"
              >
                <div className="flex items-center justify-between gap-3">
                  <h3 className="text-base font-semibold text-white">
                    {service.name}
                  </h3>
                  <code className="rounded-md bg-slate-800 px-2 py-1 text-xs text-slate-300">
                    {service.path}
                  </code>
                </div>
                <p className="text-sm leading-6 text-slate-400">
                  {service.role}
                </p>
                <p className="mt-auto text-xs font-medium uppercase tracking-wider text-emerald-300">
                  {service.state}
                </p>
              </article>
            ))}
          </div>
        </section>

        <section className="flex flex-col gap-5">
          <div className="flex flex-col gap-1">
            <h2 className="text-xl font-semibold tracking-tight text-white">
              Baseline verification
            </h2>
            <p className="text-sm text-slate-400">
              Each layer is checked locally and in the baseline CI workflow.
            </p>
          </div>
          <div className="grid gap-3 rounded-2xl border border-slate-800 bg-slate-900/40 p-6 sm:grid-cols-2">
            {checks.map((check) => (
              <code
                key={check}
                className="overflow-x-auto rounded-lg bg-slate-950/80 px-3 py-2 text-sm text-slate-300"
              >
                {check}
              </code>
            ))}
          </div>
        </section>

        <footer className="border-t border-slate-800 pt-6 text-sm text-slate-500">
          SolGuard baseline · Built for a zero-cost, Solana Devnet-first
          workflow
        </footer>
      </div>
    </main>
  );
}
