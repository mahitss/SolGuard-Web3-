import type { Metadata } from 'next';
import { Badge } from '@/components/ui/Badge';

export const metadata: Metadata = {
  title: 'System Status — SolGuard',
  description: 'SolGuard system status and uptime monitoring.',
};

export default function StatusPage() {
  return (
    <main className="min-h-screen bg-[#fafafa] text-[#111111]">
      <section className="sg-section">
        <div className="sg-container">
          <h2 className="sg-text-3xl sg-font-bold mb-8">System Status</h2>
          <div className="sg-grid sg-grid-cols-1 md:sg-grid-cols-3" style={{ gap: '1rem' }}>
            {[
              { name: 'Gateway', status: 'operational', color: '#059669' },
              { name: 'Engine', status: 'operational', color: '#059669' },
              { name: 'API', status: 'operational', color: '#059669' },
              { name: 'Webhook', status: 'operational', color: '#059669' },
              { name: 'Simulator', status: 'operational', color: '#059669' },
              { name: 'Billing', status: 'operational', color: '#059669' },
            ].map((svc, i) => (
              <div key={i} className="sg-card">
                <div
                  style={{ padding: '1rem', display: 'flex', alignItems: 'center', gap: '0.75rem' }}
                >
                  <div className="w-3 h-3 rounded-full" style={{ background: svc.color }} />
                  <span className="sg-font-medium text-[#111111]">{svc.name}</span>
                  <Badge variant="success" className="ml-auto">
                    Operational
                  </Badge>
                </div>
              </div>
            ))}
          </div>
        </div>
      </section>
    </main>
  );
}
