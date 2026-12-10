'use client';
import { Button } from '@/components/ui';

export function SignOut() {
  return (
    <Button
      variant="ghost"
      size="sm"
      onClick={async () => {
        await fetch('/api/auth/ops/logout', { method: 'POST' });
        window.location.href = '/login';
      }}
    >
      Sign out
    </Button>
  );
}
