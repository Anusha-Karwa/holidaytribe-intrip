'use client';
import { useState } from 'react';
import { Button, Card, Input, Label } from '@/components/ui';

export function SignupForm({ code }: { code: string }) {
  const [phone, setPhone] = useState('');
  const [name, setName] = useState('');
  const [state, setState] = useState<'idle' | 'busy' | 'done' | 'error'>('idle');
  const [err, setErr] = useState<string | null>(null);
  if (state === 'done')
    return (
      <Card className="grid gap-1" data-testid="signup-done">
        <div className="text-lg font-semibold">You’re in! 🎉</div>
        <p className="text-sm text-ink-muted">
          A Holiday Tribe expert will call you to plan your trip. Your ₹1,500 off is saved to this number.
        </p>
      </Card>
    );
  return (
    <Card>
      <form
        className="grid gap-3"
        onSubmit={async (e) => {
          e.preventDefault();
          setState('busy');
          setErr(null);
          const res = await fetch(`/api/r/${code}`, {
            method: 'POST',
            headers: { 'content-type': 'application/json' },
            body: JSON.stringify({ phone, name: name || null }),
          }).catch(() => null);
          if (res?.ok) return setState('done');
          const body = (await res?.json().catch(() => null)) as { error?: { message?: string } } | null;
          setErr(body?.error?.message ?? 'Something went wrong. Please try again.');
          setState('error');
        }}
      >
        <div className="grid gap-1">
          <Label htmlFor="name">Your name (optional)</Label>
          <Input id="name" value={name} onChange={(e) => setName(e.target.value)} autoComplete="given-name" />
        </div>
        <div className="grid gap-1">
          <Label htmlFor="phone">Mobile number</Label>
          <Input
            id="phone"
            inputMode="tel"
            placeholder="98xxxxxxxx"
            value={phone}
            onChange={(e) => setPhone(e.target.value)}
            autoComplete="tel"
            required
          />
        </div>
        {err ? <p className="text-sm text-danger">{err}</p> : null}
        <Button type="submit" size="lg" disabled={state === 'busy'}>
          Claim ₹1,500 off
        </Button>
      </form>
    </Card>
  );
}
