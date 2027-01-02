'use client';

import * as React from 'react';

export function RegisterForm() {
  return (
    <form onSubmit={(e) => e.preventDefault()} className="space-y-4">
      <div>
        <label className="sg-label" htmlFor="name">
          Full name
        </label>
        <input
          id="name"
          name="name"
          type="text"
          placeholder="Jane Doe"
          className="sg-input"
          autoComplete="name"
          required
        />
      </div>
      <div>
        <label className="sg-label" htmlFor="email">
          Email address
        </label>
        <input
          id="email"
          name="email"
          type="email"
          placeholder="you@example.com"
          className="sg-input"
          autoComplete="email"
          required
        />
      </div>
      <div>
        <label className="sg-label" htmlFor="password">
          Password
        </label>
        <input
          id="password"
          name="password"
          type="password"
          placeholder="••••••••"
          className="sg-input"
          autoComplete="new-password"
          required
        />
      </div>
      <button type="submit" className="sg-btn sg-btn-primary sg-btn-block">
        Create account
        <svg viewBox="0 0 20 20" fill="none" className="h-3.5 w-3.5" aria-hidden="true">
          <path
            d="M4.5 10h11m-4-4l4 4-4 4"
            stroke="currentColor"
            strokeWidth="1.7"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>
      </button>
      <p className="pt-1 text-center text-[12.5px] text-slate-500">
        Already have an account?{' '}
        <a
          href="/login"
          className="font-semibold text-[#0b1220] underline decoration-slate-300 underline-offset-4 hover:text-sky-700"
        >
          Sign in
        </a>
      </p>
    </form>
  );
}
