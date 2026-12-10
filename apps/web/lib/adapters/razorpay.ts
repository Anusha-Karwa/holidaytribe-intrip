import { createHmac, timingSafeEqual } from 'node:crypto';
import type { PaymentAdapter } from './types';

/**
 * Razorpay (test mode) over REST. Orders are created server-side; Checkout runs on the hosted
 * `/pay/[editId]` page; the signature HMAC-SHA256(order_id|payment_id, key_secret) is verified here.
 */
export function razorpayPayments(cfg: { keyId: string; keySecret: string }): PaymentAdapter {
  const auth = `Basic ${Buffer.from(`${cfg.keyId}:${cfg.keySecret}`).toString('base64')}`;
  const call = async <T>(path: string, body: unknown): Promise<T> => {
    const res = await fetch(`https://api.razorpay.com/v1${path}`, {
      method: 'POST',
      headers: { authorization: auth, 'content-type': 'application/json' },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(10_000),
    });
    if (!res.ok) throw new Error(`Razorpay ${path} failed (${res.status})`);
    return (await res.json()) as T;
  };
  return {
    async createOrder(amountPaise, ref) {
      const o = await call<{ id: string; amount: number }>('/orders', {
        amount: amountPaise,
        currency: 'INR',
        receipt: ref.slice(0, 40),
      });
      return { id: o.id, amountPaise: o.amount, ref, provider: 'razorpay', keyId: cfg.keyId };
    },
    async verify(p) {
      const v = (p ?? {}) as { orderId?: string; razorpay_payment_id?: string; razorpay_signature?: string };
      if (!v.orderId || !v.razorpay_payment_id || !v.razorpay_signature) return false;
      const expected = createHmac('sha256', cfg.keySecret)
        .update(`${v.orderId}|${v.razorpay_payment_id}`)
        .digest('hex');
      const a = Buffer.from(expected);
      const b = Buffer.from(v.razorpay_signature);
      return a.length === b.length && timingSafeEqual(a, b);
    },
    async refund(paymentId, amountPaise) {
      if (!paymentId.startsWith('pay_')) {
        // Not a Razorpay payment id (e.g. a refund on the original trip payment): log for finance.
        return { id: `rfnd_manual_${Date.now()}`, paymentId, amountPaise, status: 'pending' };
      }
      const r = await call<{ id: string; status: string }>(`/payments/${paymentId}/refund`, {
        amount: amountPaise,
      });
      return { id: r.id, paymentId, amountPaise, status: r.status === 'processed' ? 'processed' : 'pending' };
    },
  };
}
