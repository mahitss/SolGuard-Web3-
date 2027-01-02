import type { Metadata } from 'next';

export const metadata: Metadata = {
  title: 'Pricing — SolGuard',
  description: 'SolGuard pricing plans for teams and enterprises.',
};

export default function PricingPage() {
  return (
    <main className="min-h-screen bg-[#fafafa] text-[#111111]">
      <section className="sg-section">
        <div className="sg-container">
          <div className="sg-text-center mb-10">
            <h2 className="sg-text-3xl sg-font-bold mb-3">Simple, transparent pricing</h2>
            <p className="sg-text-lg text-[#52525b]">Choose the plan that fits your needs.</p>
          </div>
          <div className="sg-grid sg-grid-cols-1 md:sg-grid-cols-3" style={{ gap: '1.5rem' }}>
            {[
              {
                name: 'Free',
                price: '$0',
                desc: 'For individual developers',
                features: [
                  'Offline transaction decoding',
                  '8 deterministic risk rules',
                  'Local rate limits',
                  'Community support',
                ],
                popular: false,
              },
              {
                name: 'Pro',
                price: '$49',
                desc: 'For growing teams',
                features: [
                  'Everything in Free',
                  'RPC SOL & SPL balance diffs',
                  'Priority rate limits',
                  'API key SLA',
                  'Email support',
                ],
                popular: true,
              },
              {
                name: 'Enterprise',
                price: '$499',
                desc: 'For production teams',
                features: [
                  'Everything in Pro',
                  'Custom rate limits',
                  'Dedicated support',
                  'SLA guarantees',
                  'Custom integrations',
                ],
                popular: false,
              },
            ].map((plan) => (
              <div
                key={plan.name}
                className={`sg-card sg-relative ${plan.popular ? 'sg-shadow-xl sg-ring-1 sg-ring-[#111111]/10' : ''}`}
              >
                {plan.popular && (
                  <div className="sg-absolute sg-top-0 sg-left-1/2 sg--sg-translate-x-[-50%] sg-py-1 sg-px-3 sg-rounded-full sg-bg-[#111111] sg-text-white sg-text-xs sg-font-semibold">
                    Most Popular
                  </div>
                )}
                <h3 className="sg-text-xl sg-font-semibold mb-1">{plan.name}</h3>
                <div className="sg-flex sg-items-baseline sg-gap-1 mb-3">
                  <span className="sg-text-2xl sg-font-bold text-[#111111]">{plan.price}</span>
                  <span className="sg-text-sm text-[#52525b]">/mo</span>
                </div>
                <p className="sg-text-sm text-[#52525b] mb-6">{plan.desc}</p>
                <ul className="sg-space-y-3 mb-6">
                  {plan.features.map((f, i) => (
                    <li key={i} className="sg-flex sg-items-start sg-gap-2">
                      <span style={{ color: '#0ea5e9' }}>&checkmark;</span>
                      <span className="sg-text-sm text-[#334155]">{f}</span>
                    </li>
                  ))}
                </ul>
                <button
                  className={`sg-btn ${plan.popular ? 'sg-btn-primary' : 'sg-btn-outline'} sg-w-full`}
                >
                  {plan.popular ? 'Get Started' : 'Choose Plan'}
                </button>
              </div>
            ))}
          </div>
        </div>
      </section>
    </main>
  );
}
