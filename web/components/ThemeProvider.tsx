'use client';

import * as React from 'react';

type ThemeContextType = {
  theme: 'light' | 'dark' | 'system';
  resolvedTheme: 'light' | 'dark';
  toggleTheme: () => void;
  setTheme: (theme: 'light' | 'dark' | 'system') => void;
};

const ThemeContext = React.createContext<ThemeContextType | null>(null);

export function ThemeProvider({
  children,
  defaultTheme = 'system',
}: {
  children: React.ReactNode;
  defaultTheme?: 'light' | 'dark' | 'system';
}) {
  const [storedTheme, setStoredTheme] = React.useState<'light' | 'dark' | 'system'>(defaultTheme);
  const [resolvedTheme, setResolvedTheme] = React.useState<'light' | 'dark'>('light');

  const updateResolvedTheme = React.useCallback(
    (theme: 'light' | 'dark' | 'system') => {
      if (typeof window === 'undefined') return;
      if (theme === 'system') {
        setResolvedTheme(
          window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light'
        );
      } else {
        setResolvedTheme(theme);
      }
      document.documentElement.classList.remove('light', 'dark');
      document.documentElement.classList.add(resolvedTheme === 'dark' ? 'dark' : 'light');
      localStorage.setItem('sg-theme', theme);
    },
    [resolvedTheme]
  );

  React.useEffect(() => {
    if (typeof window !== 'undefined') {
      const theme =
        (localStorage.getItem('sg-theme') as 'light' | 'dark' | 'system') || defaultTheme;
      setStoredTheme(theme);
      updateResolvedTheme(theme);
    }
  }, [defaultTheme, updateResolvedTheme]);

  React.useEffect(() => {
    if (typeof window !== 'undefined') {
      const observer = new MutationObserver(() => {
        updateResolvedTheme(storedTheme);
      });
      observer.observe(document.documentElement, {
        attributes: true,
        attributeFilter: ['class'],
      });
      return () => observer.disconnect();
    }
  }, [storedTheme, updateResolvedTheme]);

  const toggleTheme = () => {
    const next = storedTheme === 'light' ? 'dark' : storedTheme === 'dark' ? 'system' : 'light';
    setStoredTheme(next);
    updateResolvedTheme(next);
  };

  const setTheme = (theme: 'light' | 'dark' | 'system') => {
    setStoredTheme(theme);
    updateResolvedTheme(theme);
  };

  return (
    <ThemeContext.Provider value={{ theme: storedTheme, resolvedTheme, toggleTheme, setTheme }}>
      {children}
    </ThemeContext.Provider>
  );
}

export function useTheme() {
  const ctx = React.useContext(ThemeContext);
  if (!ctx) throw new Error('useTheme must be used within ThemeProvider');
  return ctx;
}
