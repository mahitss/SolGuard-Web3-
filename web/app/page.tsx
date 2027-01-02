import type { Metadata } from 'next';

export const metadata: Metadata = {
  title: 'SolGuard — Solana Transaction Simulator & Security Firewall',
  description:
    'Simulate every Solana transaction before you sign. Decode v0 and legacy wire transactions with LUT resolution, RPC SOL and SPL balance diffs, and 8 deterministic risk rules.',
};

export default function Home() {
  return (
    <main className="min-h-screen bg-[#fafafa] text-[#111111]">
      <section className="sg-section-xl relative overflow-hidden">
        <div className="sg-container sg-relative sg-z-10">
          <div
            className="sg-grid sg-grid-cols-1 lg:sg-grid-cols-2"
            style={{ gap: '3rem', alignItems: 'center' }}
          >
            <div className="sg-reveal">
              <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-[#0ea5e9]/10 text-[#0ea5e9] text-xs font-semibold mb-6">
                <span className="w-2 h-2 rounded-full bg-[#0ea5e9] animate-pulse"></span>
                v0.2.0 • Live on Mainnet
              </div>
              <h1 className="sg-text-6xl sg-font-bold mb-6 leading-[1.1]">
                Simulate every <span className="text-[#0ea5e9]">transaction</span> before you sign.
              </h1>
              <p className="sg-text-lg text-[#334155] mb-8 leading-7 max-w-lg">
                Decode v0 and legacy wire transactions with LUT resolution, RPC SOL and SPL balance
                diffs, and 8 deterministic risk rules. Pre-execution security for Solana wallets.
              </p>
              <div className="sg-flex sg-gap-3">
                <a href="/simulator" className="sg-btn sg-btn-primary sg-btn-lg">
                  Start Simulating
                </a>
                <a href="/docs" className="sg-btn sg-btn-outline sg-btn-lg">
                  Read Documentation
                </a>
              </div>
              <div className="mt-8 flex items-center gap-3">
                <span className="sg-text-sm text-[#64748b] flex items-center gap-2">
                  <span className="w-2 h-2 rounded-full bg-[#059669] animate-pulse"></span>
                  System operational
                </span>
              </div>
            </div>
            <div className="sg-flex sg-justify-center">
              <div
                className="sg-card sg-shadow-xl"
                style={{ padding: '2rem', width: '100%', maxWidth: '520px' }}
              >
                <div className="flex items-center gap-2 mb-4">
                  <div className="w-8 h-8 rounded-lg bg-[#f1f5f9] sg-flex sg-items-center sg-justify-center text-sm font-bold text-[#111111]">
                    S
                  </div>
                  <span className="sg-font-semibold text-[#111111]">SolGuard Console</span>
                </div>
                <div
                  style={{
                    background: '#f1f5f9',
                    borderRadius: '0.5rem',
                    padding: '1rem',
                    height: '280px',
                  }}
                >
                  <div className="flex gap-4 mb-4">
                    <div
                      style={{
                        height: '4px',
                        width: '70%',
                        background: '#cbd5e1',
                        borderRadius: '2px',
                      }}
                      className="animate-pulse"
                    />
                    <div
                      style={{
                        height: '4px',
                        width: '45%',
                        background: '#cbd5e1',
                        borderRadius: '2px',
                      }}
                    />
                  </div>
                  <div
                    style={{
                      height: '28px',
                      width: '100%',
                      background: '#e2e8f0',
                      borderRadius: '4px',
                      marginBottom: '1rem',
                    }}
                  />
                  <div
                    style={{
                      height: '28px',
                      width: '85%',
                      background: '#e2e8f0',
                      borderRadius: '4px',
                      marginBottom: '1rem',
                    }}
                  />
                  <div
                    style={{
                      height: '28px',
                      width: '95%',
                      background: '#e2e8f0',
                      borderRadius: '4px',
                    }}
                  />
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      <section className="sg-section">
        <div className="sg-container">
          <div className="sg-text-center mb-12">
            <h2 className="sg-text-3xl sg-font-bold mb-4">Built for transaction security</h2>
            <p className="sg-text-lg text-[#52525b] max-w-2xl mx-auto">
              Every feature is designed to help you catch malicious transactions before they drain
              your wallet.
            </p>
          </div>
          <div
            className="sg-grid sg-grid-cols-1 md:sg-grid-cols-3 lg:sg-grid-cols-4"
            style={{ gap: '1.5rem' }}
          >
            {[
              {
                icon: '🛡️',
                title: '8 Deterministic Rules',
                desc: 'SetAuthority, Approve, CloseAccount, and more.',
              },
              {
                icon: '📊',
                title: 'Balance Diffs',
                desc: 'RPC-derived SOL and SPL token balance changes.',
              },
              {
                icon: '🔗',
                title: 'LUT Resolution',
                desc: 'v0 Address Lookup Table parsing and validation.',
              },
              {
                icon: '⚡',
                title: 'Offline First',
                desc: 'Decode and evaluate without RPC when possible.',
              },
            ].map((feature, i) => (
              <div key={i} className="sg-card sg-hover-lg" style={{ padding: '1.5rem' }}>
                <div
                  className="w-10 h-10 sg-flex sg-items-center sg-justify-center sg-rounded-lg sg-bg-[#111111]/5 mx-auto mb-4"
                  style={{ color: '#111111' }}
                >
                  <span style={{ fontSize: '1.25rem' }}>{feature.icon}</span>
                </div>
                <h4 className="sg-text-lg sg-font-semibold mb-2">{feature.title}</h4>
                <p className="sg-text-sm text-[#52525b] leading-6">{feature.desc}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      <section className="sg-section bg-[#f1f5f9]">
        <div className="sg-container">
          <div
            className="sg-grid sg-grid-cols-1 lg:sg-grid-cols-2"
            style={{ gap: '3rem', alignItems: 'center' }}
          >
            <div className="sg-flex sg-justify-center">
              <div
                className="sg-card sg-shadow-xl"
                style={{ padding: '2rem', width: '100%', maxWidth: '560px' }}
              >
                <div
                  style={{
                    background: '#f1f5f9',
                    borderRadius: '0.5rem',
                    padding: '1rem',
                    height: '240px',
                  }}
                >
                  <div
                    style={{
                      height: '4px',
                      width: '60%',
                      background: '#cbd5e1',
                      borderRadius: '2px',
                      marginBottom: '1rem',
                    }}
                  />
                  <div
                    style={{
                      height: '4px',
                      width: '40%',
                      background: '#cbd5e1',
                      borderRadius: '2px',
                      marginBottom: '1.5rem',
                    }}
                  />
                  <div
                    style={{
                      height: '28px',
                      width: '100%',
                      background: '#e2e8f0',
                      borderRadius: '4px',
                      marginBottom: '0.75rem',
                    }}
                  />
                  <div
                    style={{
                      height: '28px',
                      width: '70%',
                      background: '#e2e8f0',
                      borderRadius: '4px',
                      marginBottom: '0.75rem',
                    }}
                  />
                  <div
                    style={{
                      height: '28px',
                      width: '90%',
                      background: '#e2e8f0',
                      borderRadius: '4px',
                    }}
                  />
                </div>
              </div>
            </div>
            <div>
              <h2 className="sg-text-3xl sg-font-bold mb-4">Zero-trust pre-execution</h2>
              <p className="sg-text-lg text-[#52525b] mb-6 leading-7">
                SolGuard never submits transactions on your behalf. We decode, enrich, and
                evaluate—leaving the signing decision entirely in your hands.
              </p>
              <ul className="sg-space-y-3 mb-8">
                <li className="sg-flex items-center gap-2">
                  <span className="w-2 h-2 rounded-full bg-[#059669]"></span>
                  <span className="sg-text-sm text-[#334155]">No custody of keys or funds</span>
                </li>
                <li className="sg-flex items-center gap-2">
                  <span className="w-2 h-2 rounded-full bg-[#059669]"></span>
                  <span className="sg-text-sm text-[#334155]">
                    Deterministic, auditable risk rules
                  </span>
                </li>
                <li className="sg-flex items-center gap-2">
                  <span className="w-2 h-2 rounded-full bg-[#059669]"></span>
                  <span className="sg-text-sm text-[#334155]">
                    Offline-first decoding available
                  </span>
                </li>
              </ul>
            </div>
          </div>
        </div>
      </section>
    </main>
  );
}
