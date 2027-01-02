'use client';

import * as React from 'react';

export function Footer() {
  return (
    <footer className="sg-footer">
      <div className="sg-container">
        <div className="sg-footer-top">
          <div className="sg-footer-brand">
            <a href="/" className="sg-navbar-brand-link">
              <svg width="32" height="32" viewBox="0 0 32 32" fill="none" aria-hidden="true">
                <rect width="32" height="32" rx="7" fill="#111111" />
                <path
                  d="M16 5.5l8.25 3.3v5.5c0 4.9-3.1 8.35-8.25 10.95-5.15-2.6-8.25-6.05-8.25-10.95v-5.5L16 5.5z"
                  fill="none"
                  stroke="#ffffff"
                  stroke-width="1.8"
                  stroke-linejoin="round"
                />
                <path
                  d="M12.2 16.1l2.5 2.5 5-5.1"
                  fill="none"
                  stroke="#ffffff"
                  stroke-width="1.8"
                  stroke-linecap="round"
                  stroke-linejoin="round"
                />
              </svg>
              <span className="sg-navbar-brand-text">SolGuard</span>
            </a>
            <p className="sg-footer-tagline">
              Pre-execution transaction security for Solana. Decode, enrich, and enforce
              deterministic verdicts before a wallet signs.
            </p>
          </div>

          <div className="sg-footer-links">
            <div className="sg-footer-link-group">
              <h3 className="sg-footer-heading">Product</h3>
              <ul>
                <li>
                  <a href="/">Dashboard</a>
                </li>
                <li>
                  <a href="/simulator">Transaction Simulator</a>
                </li>
                <li>
                  <a href="/docs">Documentation</a>
                </li>
                <li>
                  <a href="/pricing">Pricing</a>
                </li>
              </ul>
            </div>
            <div className="sg-footer-link-group">
              <h3 className="sg-footer-heading">Legal</h3>
              <ul>
                <li>
                  <a href="/terms">Terms of Service</a>
                </li>
                <li>
                  <a href="/privacy">Privacy Policy</a>
                </li>
                <li>
                  <a href="/refunds">Refund Policy</a>
                </li>
                <li>
                  <a href="/contact">Contact Us</a>
                </li>
              </ul>
            </div>
            <div className="sg-footer-link-group">
              <h3 className="sg-footer-heading">Company</h3>
              <ul>
                <li>
                  <a href="/about">About</a>
                </li>
                <li>
                  <a href="/blog">Blog</a>
                </li>
                <li>
                  <a href="/changelog">Changelog</a>
                </li>
                <li>
                  <a href="/status">System Status</a>
                </li>
              </ul>
            </div>
          </div>

          <div className="sg-footer-newsletter">
            <h3 className="sg-footer-heading">Stay Updated</h3>
            <p className="sg-footer-newsletter-desc">
              Subscribe to receive security updates and product announcements.
            </p>
            <form className="sg-newsletter-form" onSubmit={(e) => e.preventDefault()}>
              <input type="email" placeholder="Enter your email" className="sg-input" required />
              <button type="submit" className="sg-btn sg-btn-primary sg-btn-sm">
                Subscribe
              </button>
            </form>
          </div>
        </div>

        <div className="sg-footer-bottom">
          <div className="sg-footer-legal">
            <a href="/terms">Terms of Service</a>
            <a href="/privacy">Privacy Policy</a>
            <a href="/refunds">Refund Policy</a>
            <a href="/contact">Contact</a>
          </div>
          <div className="sg-footer-copyright">
            © {new Date().getFullYear()} SolGuard. All rights reserved.
          </div>
          <div className="sg-footer-social">
            <a
              href="#"
              aria-label="GitHub"
              className="sg-social-link"
              target="_blank"
              rel="noopener noreferrer"
            >
              <span aria-hidden>⌘</span>
            </a>
            <a
              href="#"
              aria-label="Twitter"
              className="sg-social-link"
              target="_blank"
              rel="noopener noreferrer"
            >
              <span aria-hidden>𝕏</span>
            </a>
            <a
              href="#"
              aria-label="LinkedIn"
              className="sg-social-link"
              target="_blank"
              rel="noopener noreferrer"
            >
              <span aria-hidden>in</span>
            </a>
          </div>
        </div>
      </div>
    </footer>
  );
}

export default Footer;
