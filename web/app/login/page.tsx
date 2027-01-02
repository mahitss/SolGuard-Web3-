import type { Metadata } from 'next';
import { LoginForm } from '@/components/LoginForm';

export const metadata: Metadata = {
  title: 'Sign In — SolGuard',
};

export default function LoginPage() {
  return (
    <main className="min-h-screen bg-[#fafafa] text-[#111111] sg-flex sg-items-center sg-justify-center">
      <div className="sg-card sg-w-full sg-max-w-md sg-mx-auto sg-px-4 sg-py-8">
        <div className="sg-text-center mb-8">
          <h1 className="sg-text-2xl sg-font-bold mb-2">Sign in</h1>
          <p className="sg-text-sm text-[#52525b]">Welcome back to SolGuard</p>
        </div>
        <LoginForm />
      </div>
    </main>
  );
}
