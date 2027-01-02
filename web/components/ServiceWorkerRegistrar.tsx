'use client';

import { useEffect } from 'react';

/**
 * Registers the offline-capable service worker in production builds.
 * The worker only caches same-origin GET assets and navigation pages; it
 * never intercepts gateway, billing, contact API, or health requests.
 */
export function ServiceWorkerRegistrar() {
  useEffect(() => {
    if (process.env.NODE_ENV !== 'production') {
      return;
    }
    if (!('serviceWorker' in navigator)) {
      return;
    }

    let cancelled = false;
    const register = () => {
      if (cancelled) {
        return;
      }
      navigator.serviceWorker.register('/sw.js', { scope: '/' }).catch(() => {
        // Registration failure is non-fatal; the app keeps working online.
      });
    };

    if (document.readyState === 'complete') {
      register();
    } else {
      window.addEventListener('load', register, { once: true });
    }

    return () => {
      cancelled = true;
      window.removeEventListener('load', register);
    };
  }, []);

  return null;
}

export default ServiceWorkerRegistrar;
