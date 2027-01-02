import { SiteLogo } from './SiteLogo';

const FOOTER_GROUPS = [
  {
    heading: 'Product',
    links: [
      { href: '/simulator', label: 'Simulator' },
      { href: '/pricing', label: 'Pricing' },
      { href: '/docs', label: 'Documentation' },
      { href: '/status', label: 'System Status' },
    ],
  },
  {
    heading: 'Company',
    links: [
      { href: '/about', label: 'About' },
      { href: '/blog', label: 'Blog' },
      { href: '/changelog', label: 'Changelog' },
      { href: '/contact', label: 'Contact' },
    ],
  },
  {
    heading: 'Legal',
    links: [
      { href: '/terms', label: 'Terms of Service' },
      { href: '/privacy', label: 'Privacy Policy' },
      { href: '/refunds', label: 'Refund Policy' },
    ],
  },
];

export function Footer() {
  return (
    <footer className="border-t border-white/10 bg-[#070b16] text-slate-400">
      <div className="mx-auto w-full max-w-[1200px] px-5 py-14 sm:px-8 sm:py-16">
        <div className="grid gap-10 lg:grid-cols-[1.4fr_2fr] lg:gap-16">
          <div className="max-w-sm">
            <a href="/" className="inline-flex items-center gap-2.5" aria-label="SolGuard home">
              <SiteLogo />
              <span className="text-[15px] font-semibold tracking-[-0.025em] text-white">
                SolGuard
              </span>
            </a>
            <p className="mt-4 text-[13px] leading-6 text-slate-400">
              Pre-execution transaction security for Solana. Decode, enrich, and enforce
              deterministic verdicts before a wallet signs.
            </p>
            <div className="mt-5 inline-flex items-center gap-2 rounded-full border border-white/10 bg-white/5 px-3 py-1.5 text-[11px] font-medium text-slate-300">
              <span className="h-1.5 w-1.5 rounded-full bg-emerald-400" aria-hidden="true" />
              Zero-custody · Non-custodial by design
            </div>
          </div>

          <div className="grid grid-cols-2 gap-8 sm:grid-cols-3">
            {FOOTER_GROUPS.map((group) => (
              <div key={group.heading}>
                <h2 className="text-[11px] font-semibold uppercase tracking-[0.16em] text-slate-500">
                  {group.heading}
                </h2>
                <ul className="mt-4 flex flex-col gap-2.5">
                  {group.links.map((link) => (
                    <li key={link.href}>
                      <a
                        href={link.href}
                        className="text-[13px] text-slate-400 transition-colors hover:text-white"
                      >
                        {link.label}
                      </a>
                    </li>
                  ))}
                </ul>
              </div>
            ))}
          </div>
        </div>

        <div className="mt-12 flex flex-col gap-3 border-t border-white/10 pt-6 text-[12px] text-slate-500 sm:flex-row sm:items-center sm:justify-between">
          <p>© {new Date().getFullYear()} SolGuard. All rights reserved.</p>
          <div className="flex flex-wrap items-center gap-x-5 gap-y-2">
            <a href="/terms" className="transition-colors hover:text-slate-300">
              Terms
            </a>
            <a href="/privacy" className="transition-colors hover:text-slate-300">
              Privacy
            </a>
            <a href="/refunds" className="transition-colors hover:text-slate-300">
              Refunds
            </a>
            <a href="/contact" className="transition-colors hover:text-slate-300">
              Contact
            </a>
          </div>
        </div>
      </div>
    </footer>
  );
}

export default Footer;
