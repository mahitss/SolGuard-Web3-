import { SiteLogo } from './SiteLogo';

const NAV_LINKS = [
  { href: '/simulator', label: 'Simulator' },
  { href: '/docs', label: 'Docs' },
  { href: '/pricing', label: 'Pricing' },
  { href: '/about', label: 'About' },
];

export function Navbar() {
  return (
    <header className="sticky top-0 z-40 border-b border-white/10 bg-[#070b16]/85 backdrop-blur-xl">
      <div className="mx-auto flex h-16 w-full max-w-[1200px] items-center justify-between gap-4 px-5 sm:px-8">
        <a
          href="/"
          className="flex shrink-0 items-center gap-2.5 rounded-lg"
          aria-label="SolGuard home"
        >
          <SiteLogo />
          <span className="text-[15px] font-semibold tracking-[-0.025em] text-white">SolGuard</span>
        </a>

        <nav aria-label="Primary" className="hidden items-center gap-1 lg:flex">
          {NAV_LINKS.map((link) => (
            <a
              key={link.href}
              href={link.href}
              className="rounded-lg px-3 py-2 text-[13px] font-medium text-slate-300 transition-colors hover:bg-white/5 hover:text-white"
            >
              {link.label}
            </a>
          ))}
        </nav>

        <div className="flex min-w-0 items-center gap-2">
          <a
            href="/status"
            className="hidden items-center gap-1.5 rounded-lg px-2.5 py-2 text-xs font-medium text-slate-400 transition-colors hover:text-white md:inline-flex"
          >
            <span className="h-1.5 w-1.5 rounded-full bg-emerald-400" aria-hidden="true" />
            Status
          </a>
          <a
            href="/login"
            className="hidden rounded-lg px-3 py-2 text-xs font-medium text-slate-300 transition-colors hover:text-white sm:inline-flex"
          >
            Sign in
          </a>
          <a
            href="/simulator"
            className="inline-flex h-9 items-center justify-center gap-1.5 rounded-lg bg-white px-3.5 text-xs font-semibold text-[#0b1220] transition-colors hover:bg-slate-200"
          >
            Launch Console
            <svg viewBox="0 0 20 20" fill="none" className="h-3 w-3" aria-hidden="true">
              <path
                d="M4.5 10h11m-4-4l4 4-4 4"
                stroke="currentColor"
                strokeWidth="1.7"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            </svg>
          </a>
        </div>
      </div>
    </header>
  );
}

export default Navbar;
