import { InstallAppButton } from './InstallAppButton';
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
      <div className="mx-auto w-full max-w-[1200px] px-5 pb-[max(3.5rem,calc(env(safe-area-inset-bottom)+2rem))] pt-14 sm:px-8 sm:pt-16">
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
            <div className="mt-5 flex flex-wrap items-center gap-2.5">
              <div className="inline-flex min-h-9 items-center gap-2 rounded-full border border-white/10 bg-white/5 px-3 py-1.5 text-[11px] font-medium text-slate-300">
                <span className="h-1.5 w-1.5 rounded-full bg-emerald-400" aria-hidden="true" />
                Zero-custody · Non-custodial by design
              </div>
              <InstallAppButton />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-x-6 gap-y-8 sm:grid-cols-3 sm:gap-8">
            {FOOTER_GROUPS.map((group) => (
              <div key={group.heading}>
                <h2 className="text-[11px] font-semibold uppercase tracking-[0.16em] text-slate-500">
                  {group.heading}
                </h2>
                <ul className="mt-3 flex flex-col gap-1 sm:mt-4 sm:gap-2.5">
                  {group.links.map((link) => (
                    <li key={link.href}>
                      <a
                        href={link.href}
                        className="inline-flex min-h-10 items-center text-[13px] text-slate-400 transition-colors hover:text-white sm:min-h-0"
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

        <div className="mt-10 flex flex-col gap-2 border-t border-white/10 pt-5 text-[12px] text-slate-500 sm:mt-12 sm:flex-row sm:items-center sm:justify-between sm:gap-3 sm:pt-6">
          <p>© {new Date().getFullYear()} SolGuard. All rights reserved.</p>
          <div className="flex flex-wrap items-center gap-x-5 gap-y-0">
            <a
              href="/terms"
              className="inline-flex min-h-10 items-center transition-colors hover:text-slate-300 sm:min-h-0"
            >
              Terms
            </a>
            <a
              href="/privacy"
              className="inline-flex min-h-10 items-center transition-colors hover:text-slate-300 sm:min-h-0"
            >
              Privacy
            </a>
            <a
              href="/refunds"
              className="inline-flex min-h-10 items-center transition-colors hover:text-slate-300 sm:min-h-0"
            >
              Refunds
            </a>
            <a
              href="/contact"
              className="inline-flex min-h-10 items-center transition-colors hover:text-slate-300 sm:min-h-0"
            >
              Contact
            </a>
          </div>
        </div>
      </div>
    </footer>
  );
}

export default Footer;
