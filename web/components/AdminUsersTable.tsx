'use client';

import { useMemo, useState } from 'react';

interface AdminUser {
  name: string;
  email: string;
  role: 'Admin' | 'User';
  status: 'Active' | 'Inactive' | 'Suspended';
  lastActive: string;
}

const USERS: AdminUser[] = [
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
];

const STATUS_STYLES: Record<AdminUser['status'], string> = {
  Active: 'bg-emerald-50 text-emerald-700 ring-1 ring-emerald-200',
  Inactive: 'bg-slate-50 text-slate-600 ring-1 ring-slate-200',
  Suspended: 'bg-rose-50 text-rose-700 ring-1 ring-rose-200',
};

export function AdminUsersTable() {
  const [query, setQuery] = useState('');
  const normalizedQuery = query.trim().toLowerCase();

  const filteredUsers = useMemo(() => {
    if (!normalizedQuery) {
      return USERS;
    }
    return USERS.filter(
      (user) =>
        user.name.toLowerCase().includes(normalizedQuery) ||
        user.email.toLowerCase().includes(normalizedQuery)
    );
  }, [normalizedQuery]);

  return (
    <div className="min-w-0 rounded-2xl border border-slate-200 bg-white shadow-[0_1px_2px_rgba(15,23,42,0.04)]">
      <div className="flex flex-col gap-3 border-b border-slate-100 p-5 sm:flex-row sm:items-center sm:justify-between sm:px-6">
        <div className="min-w-0">
          <h2 className="text-[15px] font-semibold tracking-[-0.02em] text-[#0b1220]">Users</h2>
          <p className="mt-1 text-[12px] text-slate-500">
            Showing {filteredUsers.length} of {USERS.length} accounts
          </p>
        </div>
        <div className="w-full sm:w-64">
          <label htmlFor="user-search" className="sr-only">
            Search users
          </label>
          <input
            id="user-search"
            type="search"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="Search by name or email…"
            className="sg-input"
          />
        </div>
      </div>

      <div className="overflow-x-auto">
        <table className="w-full min-w-[720px] border-collapse text-left">
          <thead className="bg-[#f8fafc] text-[10.5px] uppercase tracking-[0.12em] text-slate-500">
            <tr>
              <th scope="col" className="px-6 py-3 font-semibold">
                User
              </th>
              <th scope="col" className="px-4 py-3 font-semibold">
                Email
              </th>
              <th scope="col" className="px-4 py-3 font-semibold">
                Role
              </th>
              <th scope="col" className="px-4 py-3 font-semibold">
                Status
              </th>
              <th scope="col" className="px-6 py-3 text-right font-semibold">
                Last Active
              </th>
            </tr>
          </thead>
          <tbody>
            {filteredUsers.map((user) => (
              <tr key={user.email} className="border-t border-slate-100">
                <td className="px-6 py-3.5">
                  <div className="flex items-center gap-2.5">
                    <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-[#070b16] text-[10px] font-semibold text-sky-300">
                      {user.name
                        .split(' ')
                        .map((part) => part[0])
                        .join('')}
                    </span>
                    <span className="text-[13px] font-medium text-[#0b1220]">{user.name}</span>
                  </div>
                </td>
                <td className="px-4 py-3.5 text-[12.5px] text-slate-600">{user.email}</td>
                <td className="px-4 py-3.5">
                  <span
                    className={`inline-flex rounded-full px-2.5 py-1 text-[10.5px] font-semibold ${
                      user.role === 'Admin'
                        ? 'bg-sky-50 text-sky-700 ring-1 ring-sky-200'
                        : 'bg-slate-50 text-slate-600 ring-1 ring-slate-200'
                    }`}
                  >
                    {user.role}
                  </span>
                </td>
                <td className="px-4 py-3.5">
                  <span
                    className={`inline-flex rounded-full px-2.5 py-1 text-[10.5px] font-semibold ${STATUS_STYLES[user.status]}`}
                  >
                    {user.status}
                  </span>
                </td>
                <td className="px-6 py-3.5 text-right text-[12px] text-slate-500">
                  {user.lastActive}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {filteredUsers.length === 0 ? (
        <div className="border-t border-slate-100 px-6 py-10 text-center">
          <p className="text-[13px] font-semibold text-[#0b1220]">No matching users</p>
          <p className="mt-1 text-[12px] text-slate-500">
            Try a different name or email address, or clear the search.
          </p>
        </div>
      ) : null}
    </div>
  );
}

export default AdminUsersTable;
