import type { Metadata } from 'next';

export const metadata: Metadata = {
  title: 'Changelog — SolGuard',
  description: 'SolGuard release notes and changelog.',
};

export default function ChangelogPage() {
  return (
    <main className="min-h-screen bg-[#fafafa] text-[#111111]">
      <section className="sg-section">
        <div className="sg-container">
          <h2 className="sg-text-3xl sg-font-bold mb-8">Changelog</h2>
          <div className="sg-card sg-w-full">
            <div style={{ padding: '1.5rem' }}>
              <h3 className="sg-text-lg sg-font-semibold mb-3">v0.2.0 — December 31, 2026</h3>
              <ul className="sg-space-y-2 sg-text-sm text-[#52525b]">
                <li>• Added v0 transaction decoder with LUT resolution</li>
                <li>• Added RPC SOL and SPL balance diffs</li>
                <li>• Added 8 deterministic risk rules</li>
                <li>• Added Dodo Payments test-mode webhook</li>
                <li>• Added Prometheus metrics endpoint</li>
                <li>• Added PostgreSQL billing persistence</li>
              </ul>
            </div>
          </div>
        </div>
      </section>
    </main>
  );
}
