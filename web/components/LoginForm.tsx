'use client';

import * as React from 'react';

export function LoginForm() {
  return (
    <form onSubmit={(e) => e.preventDefault()} className="sg-space-y-4">
      <div>
        <label className="sg-label" htmlFor="email">
          Email address
        </label>
        <input
          id="email"
          type="email"
          placeholder="you@example.com"
          className="sg-input"
          required
        />
      </div>
      <div>
        <label className="sg-label" htmlFor="password">
          Password
        </label>
        <input id="password" type="password" placeholder="••••••••" className="sg-input" required />
      </div>
      <button type="submit" className="sg-btn sg-btn-primary sg-w-full">
        Sign in
      </button>
      <p className="sg-text-center sg-text-sm text-[#52525b] mt-4">
        Don't have an account?{' '}
        <a href="/register" className="text-[#111111] font-medium hover:underline">
          Create account
        </a>
      </p>
    </form>
  );
}
