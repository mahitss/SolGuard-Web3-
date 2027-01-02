'use client';

import * as React from 'react';

type InputProps = React.InputHTMLAttributes<HTMLInputElement> & {
  label?: string;
  helper?: string;
  error?: string;
  required?: boolean;
  id?: string;
};

export function Input({ className, label, helper, error, required, id, ...props }: InputProps) {
  const inputId = id || `input-${Math.random().toString(36).slice(2)}`;
  return (
    <div
      className="sg-input-wrapper"
      style={{ display: 'flex', flexDirection: 'column', gap: '0.25rem' }}
    >
      {label && (
        <label htmlFor={inputId} className="sg-label">
          {label} {required && <span style={{ color: 'var(--sg-error)' }}>*</span>}
        </label>
      )}
      <input
        id={inputId}
        className={['sg-input', error ? 'sg-input-error' : '', className].filter(Boolean).join(' ')}
        {...props}
        required={required}
      />
      {error && <span className="sg-error-text">{error}</span>}
      {!error && helper && <span className="sg-helper-text">{helper}</span>}
    </div>
  );
}

export default Input;
