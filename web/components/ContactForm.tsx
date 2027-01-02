'use client';

import { useState } from 'react';

export function ContactForm() {
  const [status, setStatus] = useState<'idle' | 'submitting' | 'success' | 'error'>('idle');
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [formData, setFormData] = useState({
    name: '',
    email: '',
    message: '',
  });

  async function handleSubmit(event: React.FormEvent) {
    event.preventDefault();
    setStatus('submitting');
    setErrorMessage(null);

    try {
      const res = await fetch('/api/contact', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(formData),
      });

      if (!res.ok) {
        const body = await res.json().catch(() => ({}));
        if (res.status === 429) {
          throw new Error(
            'Rate limit reached. Please wait a few minutes before sending another message.'
          );
        }
        throw new Error(body?.error?.message || 'Submission failed.');
      }

      setStatus('success');
      setFormData({ name: '', email: '', message: '' });
    } catch (err) {
      setStatus('error');
      setErrorMessage(err instanceof Error ? err.message : 'Submission failed. Try again.');
    }
  }

  if (status === 'success') {
    return (
      <section
        aria-live="polite"
        className="rounded-2xl border border-emerald-200 bg-emerald-50/70 p-6 sm:p-8"
      >
        <div className="flex h-10 w-10 items-center justify-center rounded-xl border border-emerald-200 bg-white text-emerald-600">
          <svg viewBox="0 0 20 20" fill="none" className="h-5 w-5" aria-hidden="true">
            <path
              d="M4.5 10.5l3.4 3.4 7.6-7.8"
              stroke="currentColor"
              strokeWidth="1.8"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          </svg>
        </div>
        <h2 className="mt-4 text-lg font-semibold tracking-[-0.02em] text-emerald-950">
          Message sent.
        </h2>
        <p className="mt-1.5 text-[13px] leading-6 text-emerald-800/80">
          Thanks for reaching out. We&rsquo;ll get back to you shortly.
        </p>
        <button
          type="button"
          onClick={() => setStatus('idle')}
          className="mt-5 inline-flex h-9 items-center justify-center rounded-lg border border-emerald-300 bg-white px-3.5 text-xs font-semibold text-emerald-900 transition-colors hover:bg-emerald-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500/30"
        >
          Send another message
        </button>
      </section>
    );
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-5" noValidate>
      <div className="grid gap-5 sm:grid-cols-2">
        <div>
          <label htmlFor="contact-name" className="sg-label">
            Name
          </label>
          <input
            id="contact-name"
            name="name"
            value={formData.name}
            onChange={(e) => setFormData({ ...formData, name: e.target.value })}
            placeholder="Your name"
            required
            minLength={2}
            autoComplete="name"
            className="sg-input"
            disabled={status === 'submitting'}
          />
        </div>

        <div>
          <label htmlFor="contact-email" className="sg-label">
            Email
          </label>
          <input
            id="contact-email"
            name="email"
            type="email"
            value={formData.email}
            onChange={(e) => setFormData({ ...formData, email: e.target.value })}
            placeholder="you@example.com"
            required
            autoComplete="email"
            className="sg-input"
            disabled={status === 'submitting'}
          />
        </div>
      </div>

      <div>
        <label htmlFor="contact-message" className="sg-label">
          Message
        </label>
        <textarea
          id="contact-message"
          name="message"
          value={formData.message}
          onChange={(e) => setFormData({ ...formData, message: e.target.value })}
          placeholder="How can we help?"
          required
          minLength={5}
          maxLength={5000}
          rows={5}
          className="sg-input resize-y"
          disabled={status === 'submitting'}
        />
      </div>

      {errorMessage ? (
        <p
          role="alert"
          className="rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-[13px] leading-6 text-rose-800"
        >
          {errorMessage}
        </p>
      ) : null}

      <div className="flex flex-col gap-3 border-t border-slate-100 pt-5 sm:flex-row sm:items-center sm:justify-between">
        <p className="text-[11.5px] leading-5 text-slate-500">
          We only use your details to reply to this message. Never send private keys or seed
          phrases.
        </p>
        <button
          type="submit"
          disabled={status === 'submitting'}
          className="sg-btn sg-btn-primary shrink-0 disabled:opacity-60"
        >
          {status === 'submitting' ? 'Sending…' : 'Send message'}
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
      </div>
    </form>
  );
}
