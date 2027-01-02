'use client';

import * as React from 'react';

export function RegisterForm() {
  return (
    <form onSubmit={(e) => e.preventDefault()} className="sg-space-y-4">
      <div>
        <label className="sg-label" htmlFor="name">
          Full name
        </label>
        <input id="name" type="text" placeholder="Jane Doe" className="sg-input" required />
      </div>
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
        Create account
      </button>
      <p className="sg-text-center sg-text-sm text-[#52525b] mt-4">
        Already have an account?{' '}
        <a href="/login" className="text-[#111111] font-medium hover:underline">
          Sign in
        </a>
      </p>
    </form>
  );
}
