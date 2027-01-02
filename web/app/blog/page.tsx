import type { Metadata } from 'next';

export const metadata: Metadata = {
  title: 'Blog — SolGuard',
  description: 'SolGuard blog and security announcements.',
};

export default function BlogPage() {
  return (
    <main className="min-h-screen bg-[#fafafa] text-[#111111]">
      <section className="sg-section">
        <div className="sg-container">
          <h2 className="sg-text-3xl sg-font-bold mb-8">Blog & Announcements</h2>
          <div className="sg-grid sg-grid-cols-1 md:sg-grid-cols-3" style={{ gap: '1.5rem' }}>
            {[
              {
                title: 'Announcing SolGuard v0.2.0',
                date: 'Dec 31, 2026',
                desc: 'New decoder, LUT resolution, and RPC balance diffs.',
              },
              {
                title: '8 Deterministic Risk Rules Explained',
                date: 'Dec 30, 2026',
                desc: 'How our risk engine detects threats before you sign.',
              },
              {
                title: 'Dodo Payments Integration',
                date: 'Dec 29, 2026',
                desc: 'Test-mode checkout and billing webhook support.',
              },
            ].map((post, i) => (
              <div key={i} className="sg-card">
                <div style={{ padding: '1.5rem' }}>
                  <h3 className="sg-text-lg sg-font-semibold mb-2">{post.title}</h3>
                  <p className="sg-text-sm text-[#52525b] mb-3">{post.desc}</p>
                  <span className="sg-text-xs text-[#64748b]">{post.date}</span>
                </div>
              </div>
            ))}
          </div>
        </div>
      </section>
    </main>
  );
}
