import type { Metadata } from 'next';
import { Badge } from '@/components/ui/Badge';

export const metadata: Metadata = {
  title: 'Analytics — SolGuard Admin',
};

export default function AdminAnalyticsPage() {
  return (
    <main className="min-h-screen bg-[#f3f4f6] text-[#111111]">
      <div className="sg-container sg-py-6">
        <div className="sg-flex sg-items-center sg-justify-between mb-6">
          <div>
            <h1 className="sg-text-2xl sg-font-bold">Analytics</h1>
            <p className="sg-text-sm text-[#52525b]">System metrics and usage</p>
          </div>
          <select className="sg-input sg-w-48">
            <option>Last 30 days</option>
            <option>Last 7 days</option>
            <option>Last 24 hours</option>
          </select>
        </div>

        <div
          className="sg-grid sg-grid-cols-1 lg:sg-grid-cols-2"
          style={{ gap: '1rem', marginBottom: '2rem' }}
        >
          <div className="sg-card">
            <div className="sg-text-sm text-[#52525b] mb-3">Simulation Volume</div>
            <div style={{ height: '200px', background: '#f1f5f9', borderRadius: '0.5rem' }}>
              <div className="sg-flex sg-items-end sg-h-full" style={{ padding: '1rem' }}>
                <div className="w-full h-[60%] bg-[#111111] rounded-t-md" />
              </div>
            </div>
          </div>
          <div className="sg-card">
            <div className="sg-text-sm text-[#52525b] mb-3">Risk Distribution</div>
            <div style={{ height: '200px', background: '#f1f5f9', borderRadius: '0.5rem' }}>
              <div className="sg-flex sg-items-end sg-h-full" style={{ padding: '1rem' }}>
                <div className="w-full h-[40%] bg-[#dc2626] rounded-t-md" />
              </div>
            </div>
          </div>
        </div>

        <div className="sg-card sg-w-full">
          <div style={{ padding: '1.5rem' }}>
            <h3 className="sg-text-lg sg-font-semibold mb-4">Top Risk Findings</h3>
            <div className="sg-table sg-w-full">
              <thead>
                <tr>
                  <th>Rule</th>
                  <th>Count</th>
                  <th>Severity</th>
                </tr>
              </thead>
              <tbody>
                <tr>
                  <td className="sg-text-sm">SET_AUTHORITY_UNAUTHORIZED</td>
                  <td className="sg-text-sm">42</td>
                  <td>
                    <Badge variant="error">Critical</Badge>
                  </td>
                </tr>
                <tr>
                  <td className="sg-text-sm">FULL_SOL_DRAIN</td>
                  <td className="sg-text-sm">18</td>
                  <td>
                    <Badge variant="error">Critical</Badge>
                  </td>
                </tr>
                <tr>
                  <td className="sg-text-sm">UNLIMITED_TOKEN_APPROVE</td>
                  <td className="sg-text-sm">31</td>
                  <td>
                    <Badge variant="warning">High</Badge>
                  </td>
                </tr>
                <tr>
                  <td className="sg-text-sm">CLOSE_ACCOUNT_SWEEP</td>
                  <td className="sg-text-sm">7</td>
                  <td>
                    <Badge variant="warning">High</Badge>
                  </td>
                </tr>
              </tbody>
            </div>
          </div>
        </div>
      </div>
    </main>
  );
}
