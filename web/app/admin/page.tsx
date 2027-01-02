import type { Metadata } from 'next';
import { Badge } from '@/components/ui/Badge';

export const metadata: Metadata = {
  title: 'Admin Dashboard — SolGuard',
};

export default function AdminDashboard() {
  return (
    <main className="min-h-screen bg-[#f3f4f6] text-[#111111]">
      <div className="sg-container sg-py-6">
        <div className="sg-flex sg-items-center sg-justify-between mb-8">
          <div>
            <h1 className="sg-text-2xl sg-font-bold">Admin Dashboard</h1>
            <p className="sg-text-sm text-[#52525b]">System overview and management</p>
          </div>
          <button className="sg-btn sg-btn-primary">Export Report</button>
        </div>

        <div
          className="sg-grid sg-grid-cols-1 lg:sg-grid-cols-4"
          style={{ gap: '1rem', marginBottom: '2rem' }}
        >
          <div className="sg-card">
            <div className="sg-text-sm text-[#52525b]">Total Users</div>
            <div className="sg-text-2xl sg-font-bold mt-1">1,234</div>
          </div>
          <div className="sg-card">
            <div className="sg-text-sm text-[#52525b]">Transactions Simulated</div>
            <div className="sg-text-2xl sg-font-bold mt-1">45,678</div>
          </div>
          <div className="sg-card">
            <div className="sg-text-sm text-[#52525b]">Critical Threats</div>
            <div className="sg-text-2xl sg-font-bold mt-1" style={{ color: '#dc2626' }}>
              12
            </div>
          </div>
          <div className="sg-card">
            <div className="sg-text-sm text-[#52525b]">System Uptime</div>
            <div className="sg-text-2xl sg-font-bold mt-1" style={{ color: '#059669' }}>
              99.9%
            </div>
          </div>
        </div>

        <div className="sg-grid sg-grid-cols-1 lg:sg-grid-cols-3" style={{ gap: '1rem' }}>
          <div className="sg-card lg:sg-col-span-2">
            <div className="sg-flex sg-items-center sg-justify-between mb-4">
              <h3 className="sg-text-lg sg-font-semibold">Recent Activity</h3>
              <a href="#" className="sg-text-sm text-[#0ea5e9] hover:underline">
                View all
              </a>
            </div>
            <div className="sg-table sg-w-full">
              <thead>
                <tr>
                  <th>Time</th>
                  <th>User</th>
                  <th>Action</th>
                  <th>Status</th>
                </tr>
              </thead>
              <tbody>
                <tr>
                  <td className="sg-text-sm text-[#52525b]">2m ago</td>
                  <td className="sg-text-sm">alice@example.com</td>
                  <td className="sg-text-sm">Simulated transaction</td>
                  <td>
                    <Badge variant="success">Safe</Badge>
                  </td>
                </tr>
                <tr>
                  <td className="sg-text-sm text-[#52525b]">15m ago</td>
                  <td className="sg-text-sm">bob@example.com</td>
                  <td className="sg-text-sm">CriticalBlock detected</td>
                  <td>
                    <Badge variant="error">Blocked</Badge>
                  </td>
                </tr>
                <tr>
                  <td className="sg-text-sm text-[#52525b]">1h ago</td>
                  <td className="sg-text-sm">carol@example.com</td>
                  <td className="sg-text-sm">API key created</td>
                  <td>
                    <Badge variant="success">Success</Badge>
                  </td>
                </tr>
              </tbody>
            </div>
          </div>
          <div className="sg-card">
            <div className="sg-flex sg-items-center sg-justify-between mb-4">
              <h3 className="sg-text-lg sg-font-semibold">System Health</h3>
            </div>
            <div style={{ padding: '1rem' }}>
              <div className="sg-flex sg-items-center sg-justify-between mb-2">
                <span className="sg-text-sm text-[#52525b]">Gateway</span>
                <Badge variant="success">Healthy</Badge>
              </div>
              <div className="sg-flex sg-items-center sg-justify-between mb-2">
                <span className="sg-text-sm text-[#52525b]">Engine</span>
                <Badge variant="success">Healthy</Badge>
              </div>
              <div className="sg-flex sg-items-center sg-justify-between mb-2">
                <span className="sg-text-sm text-[#52525b]">Database</span>
                <Badge variant="success">Healthy</Badge>
              </div>
              <div className="sg-flex sg-items-center sg-justify-between">
                <span className="sg-text-sm text-[#52525b]">Webhooks</span>
                <Badge variant="success">Healthy</Badge>
              </div>
            </div>
          </div>
        </div>
      </div>
    </main>
  );
}
