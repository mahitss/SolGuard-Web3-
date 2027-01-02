'use client';

import * as React from 'react';

type AlertProps = React.HTMLAttributes<HTMLDivElement> & {
  variant?: 'info' | 'success' | 'warning' | 'error';
  title?: string;
};

export function Alert({ className, variant = 'info', title, ...props }: AlertProps) {
  const variants = {
    info: 'sg-alert-info',
    success: 'sg-alert-success',
    warning: 'sg-alert-warning',
    error: 'sg-alert-error',
  };
  return (
    <div
      className={['sg-alert', variants[variant], className].filter(Boolean).join(' ')}
      {...props}
    >
      {title && (
        <strong className="font-semibold" style={{ marginRight: '0.5rem' }}>
          {title}
        </strong>
      )}
      {props.children}
    </div>
  );
}

export default Alert;
