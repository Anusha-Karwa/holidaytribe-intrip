'use client';
import Script from 'next/script';
import { useState } from 'react';
import { Button } from '@/components/ui';

interface RazorpayResponse {
  razorpay_order_id: string;
  razorpay_payment_id: string;
  razorpay_signature: string;
}
declare global {
  interface Window {
    Razorpay?: new (opts: Record<string, unknown>) => { open: () => void };
  }
}

export function Checkout(props: {
  editId: string;
  orderId: string;
  amountPaise: number;
  keyId: string;
  item: string;
}) {
  const [state, setState] = useState<'idle' | 'paying' | 'done' | 'error'>('idle');
  const [msg, setMsg] = useState<string | null>(null);
  const back = `holidaytribe://edit/quote/${props.editId}`;

  function open() {
    if (!window.Razorpay) return setMsg('Payment page is still loading…');
    setState('paying');
    new window.Razorpay({
      key: props.keyId,
      order_id: props.orderId,
      amount: props.amountPaise,
      currency: 'INR',
      name: 'Holiday Tribe',
      description: props.item,
      handler: async (r: RazorpayResponse) => {
        const res = await fetch(`/api/edits/${props.editId}/pay-callback`, {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify(r),
        });
        if (res.ok) {
          setState('done');
          window.location.href = back;
        } else {
          setState('error');
          setMsg('We could not verify the payment. Nothing was changed. Please go back to the app.');
        }
      },
      modal: { ondismiss: () => setState('idle') },
    }).open();
  }

  return (
    <div className="mt-6 space-y-3">
      <Script src="https://checkout.razorpay.com/v1/checkout.js" strategy="afterInteractive" />
      {state === 'done' ? (
        <p className="rounded-md bg-success-soft p-3 text-success-ink">Paid. Returning you to the app…</p>
      ) : (
        <Button size="lg" className="w-full" onClick={open} disabled={state === 'paying'}>
          Pay securely (Razorpay test)
        </Button>
      )}
      {msg && <p className="text-sm text-danger">{msg}</p>}
      <a href={back} className="block text-center text-sm text-primary">
        Back to the app
      </a>
    </div>
  );
}
