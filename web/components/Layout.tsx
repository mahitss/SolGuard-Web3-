import type { ReactNode } from 'react';
import { Navbar } from './Navbar';
import { Footer } from './Footer';

type LayoutProps = {
  children: ReactNode;
  /** Accessible name for the main landmark (required for screen readers). */
  ariaLabel: string;
  showNavbar?: boolean;
  showFooter?: boolean;
};

export function Layout({ children, ariaLabel, showNavbar = true, showFooter = true }: LayoutProps) {
  return (
    <div className="flex min-h-screen flex-col bg-[#f8fafc] text-[#0b1220]">
      <a href="#main-content" className="sg-skip-link">
        Skip to content
      </a>
      {showNavbar && <Navbar />}
      <main id="main-content" aria-label={ariaLabel} className="flex-1">
        {children}
      </main>
      {showFooter && <Footer />}
    </div>
  );
}

export default Layout;
