'use client';

import * as React from 'react';

type AvatarProps = React.HTMLAttributes<HTMLDivElement> & {
  src?: string;
  alt?: string;
  size?: 'sm' | 'md' | 'lg';
  children?: React.ReactNode;
};

export function Avatar({ src, alt, size = 'md', children, className, ...props }: AvatarProps) {
  const sizes = {
    sm: 'sg-avatar-sm',
    md: 'sg-avatar-md',
    lg: 'sg-avatar-lg',
  };
  return (
    <div className={['sg-avatar', sizes[size], className].filter(Boolean).join(' ')} {...props}>
      {src ? (
        // eslint-disable-next-line @next/next/no-img-element -- avatar renders caller-supplied remote URLs
        <img src={src} alt={alt ?? 'Avatar'} />
      ) : (
        <span aria-hidden>{children ?? '?'}</span>
      )}
    </div>
  );
}

export default Avatar;
