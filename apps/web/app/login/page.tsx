import { env } from '@/lib/env';
import { LoginForm } from './LoginForm';

export const dynamic = 'force-dynamic';

export default function LoginPage() {
  return (
    <main className="flex min-h-screen items-center justify-center p-6">
      <div className="w-full max-w-sm">
        <p className="text-sm font-medium uppercase tracking-wide text-avni-ink">Holiday Tribe</p>
        <h1 className="mt-1 text-2xl font-semibold text-primary">Ops Console</h1>
        <p className="mt-1 text-sm text-ink-muted">Sign in to see the support queue.</p>
        <LoginForm demo={env().DEMO_MODE} />
      </div>
    </main>
  );
}
