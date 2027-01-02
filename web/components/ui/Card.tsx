'use client';

import * as React from 'react';

type CardProps = React.HTMLAttributes<HTMLDivElement> & {
  header?: React.ReactNode;
  footer?: React.ReactNode;
  className?: string;
};

export function Card({ children, header, footer, className }: CardProps) {
  return (
    <div className={['sg-card', className].filter(Boolean).join(' ')}>
      {header && <div className="sg-card-header">{header}</div>}
      <div>{children}</div>
      {footer && <div className="sg-card-footer">{footer}</div>}
    </div>
  );
}

export default Card;
