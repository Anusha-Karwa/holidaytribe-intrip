import { eq } from 'drizzle-orm';
import { z } from 'zod';
import { trips } from '@ht/db';
import { getDb } from '@/lib/db';
import { json, parseJson, route, type Params } from '@/lib/http';
import { editView, loadEdit, pay, scheduleApply } from '@/lib/services/editFlow';

const schema = z.object({
  razorpay_order_id: z.string().min(5),
  razorpay_payment_id: z.string().min(5),
  razorpay_signature: z.string().min(10),
});

/**
 * Razorpay Checkout callback from the hosted /pay page. No user session: the Razorpay signature proves
 * the payment, and the order id must be the one stored on this edit.
 */
export const POST = route<Params<{ id: string }>>(async (req, { params }) => {
  const db = await getDb();
  const edit = await loadEdit(db, (await params).id);
  const payment = await parseJson(req, schema);
  const [trip] = await db.select().from(trips).where(eq(trips.id, edit.tripId)).limit(1);
  const e = await pay(db, trip!, edit, payment);
  if (e.status === 'pending_supplier') await scheduleApply(db, e.id);
  return json({ status: (await editView(db, await loadEdit(db, e.id))).edit.status });
});
