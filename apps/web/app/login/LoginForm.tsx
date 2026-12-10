'use client';
import { useState } from 'react';
import { Button, Card, Input, Label } from '@/components/ui';

export function LoginForm({ demo }: { demo: boolean }) {
  const [email, setEmail] = useState(demo ? 'ops1@demo.holidaytribe' : '');
  const [password, setPassword] = useState(demo ? 'demo1234' : '');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    const res = await fetch('/api/auth/ops/login', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ email, password }),
    });
    setBusy(false);
    if (!res.ok) {
      const j = (await res.json().catch(() => ({}))) as { error?: { message?: string } };
      setError(j.error?.message ?? 'Could not sign in.');
      return;
    }
    window.location.href = '/queue';
  }

  return (
    <Card className="mt-6">
      <form onSubmit={submit} className="space-y-4">
        <div>
          <Label htmlFor="email">Email</Label>
          <Input
            id="email"
            type="email"
            autoComplete="username"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            required
          />
        </div>
        <div>
          <Label htmlFor="password">Password</Label>
          <Input
            id="password"
            type="password"
            autoComplete="current-password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            required
          />
        </div>
        {error && <p className="text-sm text-danger">{error}</p>}
        <Button type="submit" className="w-full" disabled={busy}>
          {busy ? 'Signing in…' : 'Sign in'}
        </Button>
        {demo && (
          <p className="text-xs text-ink-muted">
            Demo: ops1@demo.holidaytribe or admin@demo.holidaytribe, password demo1234.
          </p>
        )}
      </form>
    </Card>
  );
}
