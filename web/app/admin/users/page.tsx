import type { Metadata } from 'next';
import { Badge } from '@/components/ui/Badge';

export const metadata: Metadata = {
  title: 'User Management — SolGuard Admin',
};

export default function AdminUsersPage() {
  return (
    <main className="min-h-screen bg-[#f3f4f6] text-[#111111]">
      <div className="sg-container sg-py-6">
        <div className="sg-flex sg-items-center sg-justify-between mb-6">
          <div>
            <h1 className="sg-text-2xl sg-font-bold">User Management</h1>
            <p className="sg-text-sm text-[#52525b]">Manage users and entitlements</p>
          </div>
          <button className="sg-btn sg-btn-primary">Invite User</button>
        </div>

        <div className="sg-card sg-w-full">
          <div style={{ padding: '1.5rem' }}>
            <div className="sg-flex sg-items-center sg-justify-between mb-4">
              <label className="sg-label" htmlFor="user-search">
                Search users
              </label>
              <input
                id="user-search"
                type="text"
                placeholder="Search by name or email..."
                className="sg-input sg-w-64"
              />
            </div>
            <div className="sg-table sg-w-full">
              <thead>
                <tr>
                  <th>User</th>
                  <th>Email</th>
                  <th>Role</th>
                  <th>Status</th>
                  <th>Last Active</th>
                  <th>Actions</th>
                </tr>
              </thead>
              <tbody>
                {[
                  {
                    name: 'Alice Chen',
                    email: 'alice@example.com',
                    role: 'Admin',
                    status: 'Active',
                    lastActive: '2m ago',
                  },
                  {
                    name: 'Bob Wilson',
                    email: 'bob@example.com',
                    role: 'User',
                    status: 'Active',
                    lastActive: '15m ago',
                  },
                  {
                    name: 'Carol Davis',
                    email: 'carol@example.com',
                    role: 'User',
                    status: 'Inactive',
                    lastActive: '3d ago',
                  },
                  {
                    name: 'David Kim',
                    email: 'david@example.com',
                    role: 'User',
                    status: 'Active',
                    lastActive: '1h ago',
                  },
                  {
                    name: 'Eva Martinez',
                    email: 'eva@example.com',
                    role: 'User',
                    status: 'Suspended',
                    lastActive: '1w ago',
                  },
                ].map((user, i) => (
                  <tr key={i}>
                    <td className="sg-text-sm">{user.name}</td>
                    <td className="sg-text-sm">{user.email}</td>
                    <td>
                      <Badge variant={user.role === 'Admin' ? 'info' : 'neutral'}>
                        {user.role}
                      </Badge>
                    </td>
                    <td>
                      <Badge
                        variant={
                          user.status === 'Active'
                            ? 'success'
                            : user.status === 'Suspended'
                              ? 'error'
                              : 'neutral'
                        }
                      >
                        {user.status}
                      </Badge>
                    </td>
                    <td className="sg-text-sm text-[#52525b]">{user.lastActive}</td>
                    <td className="sg-text-sm">
                      <button className="sg-text-[#0ea5e9] hover:underline mr-2">Edit</button>
                      <button className="sg-text-[#dc2626] hover:underline">Delete</button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </div>
          </div>
        </div>
      </div>
    </main>
  );
}
