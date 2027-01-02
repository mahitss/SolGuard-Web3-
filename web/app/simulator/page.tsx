import type { Metadata } from 'next';

export const metadata: Metadata = {
  title: 'Console — SolGuard',
  description: 'Simulate Solana transactions before signing.',
};

export default function Home() {
  return (
    <main className="min-h-screen bg-[#fafafa] text-[#111111]">
      <section className="sg-section-lg">
        <div className="sg-container">
          <div className="sg-card sg-shadow-xl sg-w-full sg-max-w-4xl sg-mx-auto">
            <div className="sg-flex sg-items-center sg-justify-between mb-6">
              <div className="w-10 h-10 rounded-lg bg-[#111111] sg-flex sg-items-center sg-justify-center text-white text-xs font-bold">
                S
              </div>
              <span className="sg-font-semibold text-[#111111]">Transaction Console</span>
            </div>
            <div
              style={{
                background: '#f1f5f9',
                borderRadius: '0.5rem',
                padding: '2rem',
                height: '400px',
              }}
            >
              <div className="sg-flex sg-items-center sg-justify-center sg-h-full sg-text-[#64748b] sg-text-lg">
                Simulator console placeholder — connect your gateway to start simulating
                transactions.
              </div>
            </div>
          </div>
        </div>
      </section>
    </main>
  );
}
