import { requireTripMember } from '@/lib/auth/access';
import { requireAuth } from '@/lib/auth/session';
import { getDb } from '@/lib/db';
import { json, parseJson, route, type Params } from '@/lib/http';
import { z } from 'zod';
import { tripMembers } from '@ht/db';
import { AGE_GROUPS, phoneSchema } from '@ht/shared';
import { findOrLinkInvitee } from '@/lib/services/members';

const inviteSchema = z.object({
  name: z.string().min(1).max(80),
  phone: phoneSchema,
  relation: z.string().max(40).optional(),
  ageGroup: z.enum(AGE_GROUPS).optional(),
});

/** Invite a co-traveller (view-only) by phone. Lead only. */
export const POST = route<Params<{ id: string }>>(async (req, { params }) => {
  const { id } = await params;
  const db = await getDb();
  await requireTripMember(db, await requireAuth(req), id, 'lead');
  const body = await parseJson(req, inviteSchema);
  const [m] = await db
    .insert(tripMembers)
    .values({
      tripId: id,
      name: body.name,
      phone: body.phone,
      relation: body.relation ?? null,
      ageGroup: body.ageGroup ?? 'adult',
      role: 'co_traveller',
    })
    .returning();
  await findOrLinkInvitee(db, m!.id, body.phone);
  return json({ member: { id: m!.id, name: m!.name, role: m!.role } }, { status: 201 });
});
