import { SiteLogo } from "./SiteLogo";

const FOOTER_LINKS = [
  { href: "#simulator", label: "Simulator" },
  { href: "#capabilities", label: "Capabilities" },
  { href: "#how-it-works", label: "How It Works" },
  { href: "#pricing", label: "Pricing" },
  { href: "/terms", label: "Terms of Service" },
  { href: "/privacy", label: "Privacy Policy" },
  { href: "/refunds", label: "Refunds" },
  { href: "/contact", label: "Contact" },
];

export function Footer() {
  return (
    <footer className="border-t border-[#e4e4e7] bg-[#fafafa]">
      <div className="mx-auto w-full max-w-[1200px] px-4 py-10 sm:px-6">
        <div className="flex flex-col gap-6 md:flex-row md:items-start md:justify-between">
          <div className="max-w-sm">
            <a
              href="#top"
              className="inline-flex items-center gap-2 rounded-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#111111]/20"
              aria-label="SolGuard home"
            >
              <SiteLogo />
              <span className="text-[15px] font-semibold tracking-[-0.025em] text-[#111111]">
                SolGuard
              </span>
            </a>
            <p className="mt-3 text-[13px] leading-6 text-[#52525b]">
              Pre-execution transaction security for Solana. Decode, enrich,
              and enforce deterministic verdicts before a wallet signs.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-x-6 gap-y-2 text-[13px] font-medium text-[#52525b]">
            {FOOTER_LINKS.map((link) => (
              <a
                key={link.href}
                href={link.href}
                className="rounded transition-colors duration-150 hover:text-[#111111] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#111111]/20"
              >
                {link.label}
              </a>
            ))}
            <a
              href="https://github.com/mahitss/SolGuard-Web3-"
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 rounded transition-colors duration-150 hover:text-[#111111] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#111111]/20"
            >
              <svg
                viewBox="0 0 24 24"
                fill="none"
                className="h-4 w-4"
                aria-hidden="true"
              >
                <path
                  d="M12 3.5a8.5 8.5 0 00-2.69 16.56c.43.08.58-.18.58-.42v-1.5c-2.37.52-2.87-1.14-2.87-1.14-.39-.99-.95-1.25-.95-1.25-.78-.53.06-.52.06-.52.86.06 1.31.88 1.31.88.77 1.31 2.01.93 2.5.71.08-.55.3-.93.55-1.14-1.89-.21-3.88-.95-3.88-4.2 0-.93.33-1.69.88-2.28-.09-.21-.38-1.08.08-2.25 0 0 .72-.23 2.36.87a8.1 8.1 0 014.3 0c1.64-1.1 2.36-.87 2.36-.87.46 1.17.17 2.04.08 2.25.55.59.88 1.35.88 2.28 0 3.26-1.99 3.99-3.89 4.2.31.27.58.79.58 1.59v2.35c0 .24.15.5.59.42A8.5 8.5 0 0012 3.5z"
                  stroke="currentColor"
                  strokeWidth="1.5"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              </svg>
              GitHub
              <svg
                viewBox="0 0 12 12"
                fill="none"
                className="h-2.5 w-2.5"
                aria-hidden="true"
              >
                <path
                  d="M3.5 8.5l5-5M4.5 3.5h4v4"
                  stroke="currentColor"
                  strokeWidth="1.3"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              </svg>
            </a>
          </div>
        </div>

        <div className="mt-8 flex flex-col gap-2 border-t border-[#e4e4e7] pt-5 text-[11px] text-[#52525b]/70 sm:flex-row sm:items-center sm:justify-between">
          <p>© 2026 SolGuard. All rights reserved.</p>
          <p className="font-mono">Rust engine · Go gateway · TypeScript SDK</p>
        </div>
      </div>
    </footer>
  );
}
