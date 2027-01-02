import type { Metadata } from 'next';

export const metadata: Metadata = {
  title: 'Transaction Simulator — SolGuard',
  description: 'Decode and simulate Solana transactions before signing.',
};

export default function SimulatorPage() {
  return (
    <main className="min-h-screen bg-[#fafafa] text-[#111111]">
      <section className="sg-section">
        <div className="sg-container">
          <h1 className="sg-text-3xl sg-font-bold mb-8">Transaction Simulator</h1>
          <div className="sg-card sg-shadow-lg sg-w-full sg-max-w-4xl sg-mx-auto">
            <div className="sg-flex sg-items-center sg-gap-2 mb-6">
              <div className="w-8 h-8 rounded-full bg-[#111111] sg-flex sg-items-center sg-justify-center text-white text-xs font-bold">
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
