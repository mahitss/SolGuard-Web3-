'use client';

import * as React from 'react';

type ButtonProps = React.ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: 'primary' | 'secondary' | 'outline' | 'ghost' | 'danger';
  size?: 'sm' | 'md' | 'lg';
  block?: boolean;
  asChild?: boolean;
};

const variants = {
  primary: 'sg-btn-primary',
  secondary: 'sg-btn-secondary',
  outline: 'sg-btn-outline',
  ghost: 'sg-btn-ghost',
  danger: 'sg-btn-danger',
};

const sizes = {
  sm: 'sg-btn-sm',
  md: 'sg-btn-md',
  lg: 'sg-btn-lg',
};

export function Button({
  className,
  variant = 'primary',
  size = 'md',
  block = false,
  asChild = false,
  ...props
}: ButtonProps) {
  const Component = asChild ? React.Fragment : 'button';
  const base = 'sg-btn';
  return (
    <Component
      {...(asChild ? {} : { type: 'button' })}
      className={[base, variants[variant], sizes[size], block ? 'sg-btn-block' : '', className]
        .filter(Boolean)
        .join(' ')}
      {...props}
    >
      {asChild ? props.children : React.createElement('span', null, props.children)}
    </Component>
  );
}

export default Button;
