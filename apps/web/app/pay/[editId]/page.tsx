import { notFound } from 'next/navigation';
import { formatINR } from '@ht/shared';
import { adapterModes } from '@/lib/adapters';
import { getDb } from '@/lib/db';
import { env } from '@/lib/env';
import { editView, loadEdit } from '@/lib/services/editFlow';
import { Checkout } from './Checkout';

export const dynamic = 'force-dynamic';

/** Hosted Razorpay Checkout (test mode) for an edit that is awaiting payment. */
export default async function PayPage({ params }: { params: Promise<{ editId: string }> }) {
  const db = await getDb();
  const edit = await loadEdit(db, (await params).editId).catch(() => null);
  if (!edit) notFound();
  const { edit: v } = await editView(db, edit);
  const ready =
    edit.status === 'awaiting_payment' && adapterModes().payments === 'razorpay' && !!edit.paymentRef;
  return (
    <main className="mx-auto max-w-md p-6">
      <p className="text-sm font-medium uppercase tracking-wide text-avni-ink">Holiday Tribe</p>
      <h1 className="mt-1 text-2xl font-semibold text-primary">{v.item}</h1>
      <p className="mt-2 text-lg">
        Pay <strong>{formatINR(Math.max(0, edit.diffPaise ?? 0))}</strong>
      </p>
      <p className="text-sm text-ink-muted">Prices include taxes.</p>
      {ready ? (
        <Checkout
          editId={edit.id}
          orderId={edit.paymentRef!}
          amountPaise={edit.diffPaise!}
          keyId={env().RAZORPAY_KEY_ID!}
          item={v.item}
        />
      ) : (
        <p className="mt-6 rounded-md bg-warning-soft p-3 text-sm">
          {edit.status === 'awaiting_payment'
            ? 'Online payment is not set up here. Use the payment sheet in the app.'
            : `This change is ${edit.status.replace(/_/g, ' ')}. You can go back to the app.`}
        </p>
      )}
    </main>
  );
}
