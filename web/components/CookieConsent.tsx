'use client';

import * as React from 'react';

export function CookieConsent() {
  const [accepted, setAccepted] = React.useState(
    () => localStorage.getItem('sg-cookie-consent') === 'true'
  );

  if (accepted) return null;

  return (
    <div className="sg-cookie-consent">
      <div className="sg-cookie-consent-content">
        <h3 className="sg-cookie-title">We use cookies</h3>
        <p className="sg-cookie-desc">
          We use cookies to improve your experience, analyze traffic, and personalize content. By
          continuing, you agree to our use of cookies.
        </p>
        <div className="sg-cookie-actions">
          <button
            type="button"
            onClick={() => {
              setAccepted(true);
              if (typeof window !== 'undefined') {
                localStorage.setItem('sg-cookie-consent', 'true');
              }
            }}
            className="sg-btn sg-btn-primary"
          >
            Accept
          </button>
          <a href="/privacy" className="sg-btn sg-btn-ghost" rel="noopener noreferrer">
            Privacy Policy
          </a>
        </div>
      </div>
    </div>
  );
}

export default CookieConsent;
