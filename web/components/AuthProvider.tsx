'use client';

import * as React from 'react';

type User = {
  id: string;
  name: string;
  email: string;
  role: 'admin' | 'user';
  avatar?: string;
};

type AuthContextType = {
  user: User | null;
  isLoading: boolean;
  login: (email: string, password: string) => Promise<void>;
  logout: () => Promise<void>;
  register: (name: string, email: string, password: string) => Promise<void>;
};

const AuthContext = React.createContext<AuthContextType | null>(null);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = React.useState<User | null>(null);
  const [isLoading, setIsLoading] = React.useState(true);

  React.useEffect(() => {
    if (typeof window !== 'undefined') {
      const stored = localStorage.getItem('sg-user');
      if (stored) {
        try {
          setUser(JSON.parse(stored));
        } catch {
          localStorage.removeItem('sg-user');
        }
      }
    }
    setIsLoading(false);
  }, []);

  const login = async (email: string, _password: string) => {
    setIsLoading(true);
    await new Promise((r) => setTimeout(r, 600));
    const newUser: User = {
      id: '1',
      name: email.split('@')[0],
      email,
      role: email.includes('admin') ? 'admin' : 'user',
    };
    setUser(newUser);
    if (typeof window !== 'undefined') {
      localStorage.setItem('sg-user', JSON.stringify(newUser));
    }
    setIsLoading(false);
  };

  const logout = async () => {
    setIsLoading(true);
    await new Promise((r) => setTimeout(r, 300));
    setUser(null);
    if (typeof window !== 'undefined') {
      localStorage.removeItem('sg-user');
    }
    setIsLoading(false);
  };

  const register = async (name: string, email: string, _password: string) => {
    setIsLoading(true);
    await new Promise((r) => setTimeout(r, 600));
    const newUser: User = {
      id: '2',
      name,
      email,
      role: email.includes('admin') ? 'admin' : 'user',
    };
    setUser(newUser);
    if (typeof window !== 'undefined') {
      localStorage.setItem('sg-user', JSON.stringify(newUser));
    }
    setIsLoading(false);
  };

  return (
    <AuthContext.Provider value={{ user, isLoading, login, logout, register }}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = React.useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used within AuthProvider');
  return ctx;
}
