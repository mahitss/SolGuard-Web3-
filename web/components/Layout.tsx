'use client';

import * as React from 'react';
import { Navbar } from './Navbar';
import { Footer } from './Footer';

type LayoutProps = {
  children: React.ReactNode;
  title?: string;
  showNavbar?: boolean;
  showFooter?: boolean;
};

export function Layout({ children, title, showNavbar = true, showFooter = true }: LayoutProps) {
  return (
    <div className="sg-layout">
      <span className="sg-skip-link">Skip to content</span>
      {showNavbar && <Navbar />}
      <main className="sg-main" id="main-content">
        {title && (
          <header className="sg-page-header">
            <div className="sg-container">
              <h1 className="sg-page-title">{title}</h1>
            </div>
          </header>
        )}
        <div className="sg-container">{children}</div>
      </main>
      {showFooter && <Footer />}
    </div>
  );
}

export default Layout;
