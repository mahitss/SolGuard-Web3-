import type { Metadata } from 'next';

export const metadata: Metadata = {
  title: 'Documentation — SolGuard',
  description: 'SolGuard API and integration documentation.',
};

export default function DocsPage() {
  return (
    <main className="min-h-screen bg-[#fafafa] text-[#111111]">
      <section className="sg-section">
        <div className="sg-container">
          <h1 className="sg-text-3xl sg-font-bold mb-8">Documentation</h1>
          <div className="sg-grid sg-grid-cols-1 lg:sg-grid-cols-3" style={{ gap: '2rem' }}>
            <nav className="sg-card sg-sticky sg-top-4 sg-h-[calc(100vh-4rem)] sg-overflow-y-auto">
              <h3 className="sg-font-semibold text-[#111111] mb-4">Guides</h3>
              <ul>
                <li>
                  <a
                    href="#"
                    className="sg-block sg-py-2 sg-text-sm text-[#52525b] hover:text-[#111111]"
                  >
                    Getting Started
                  </a>
                </li>
                <li>
                  <a
                    href="#"
                    className="sg-block sg-py-2 sg-text-sm text-[#52525b] hover:text-[#111111]"
                  >
                    API Reference
                  </a>
                </li>
                <li>
                  <a
                    href="#"
                    className="sg-block sg-py-2 sg-text-sm text-[#52525b] hover:text-[#111111]"
                  >
                    SDK Installation
                  </a>
                </li>
                <li>
                  <a
                    href="#"
                    className="sg-block sg-py-2 sg-text-sm text-[#52525b] hover:text-[#111111]"
                  >
                    Webhook Integration
                  </a>
                </li>
                <li>
                  <a
                    href="#"
                    className="sg-block sg-py-2 sg-text-sm text-[#52525b] hover:text-[#111111]"
                  >
                    Error Handling
                  </a>
                </li>
              </ul>
            </nav>
            <div className="sg-card sg-shadow-lg">
              <div style={{ padding: '2rem' }}>
                <h2 className="sg-text-xl sg-font-semibold mb-4">Getting Started</h2>
                <p className="sg-text-sm text-[#52525b] mb-4">
                  SolGuard helps you simulate Solana transactions before signing. Install the SDK
                  and start simulating in minutes.
                </p>
                <pre className="sg-text-xs text-[#52525b] sg-bg-[#f1f5f9] sg-p-4 sg-rounded-md sg-overflow-x-auto mb-4">
                  `npm install @solguard/sdk`
                </pre>
                <pre className="sg-text-xs text-[#52525b] sg-bg-[#f1f5f9] sg-p-4 sg-rounded-md sg-overflow-x-auto">
                  {'import { SolGuardClient } from "@solguard/sdk";'}
                </pre>
              </div>
            </div>
          </div>
        </div>
      </section>
    </main>
  );
}
