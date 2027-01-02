'use client';

import * as React from 'react';

type BadgeProps = React.HTMLAttributes<HTMLSpanElement> & {
  variant?: 'success' | 'warning' | 'error' | 'info' | 'neutral';
};

export function Badge({ className, variant = 'neutral', ...props }: BadgeProps) {
  const variants = {
    success: 'sg-badge-success',
    warning: 'sg-badge-warning',
    error: 'sg-badge-error',
    info: 'sg-badge-info',
    neutral: 'sg-badge-neutral',
  };
  return (
    <span
      className={['sg-badge', variants[variant], className].filter(Boolean).join(' ')}
      {...props}
    />
  );
}

export default Badge;
