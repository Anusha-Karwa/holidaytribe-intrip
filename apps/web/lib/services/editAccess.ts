import type { AuthClaims, MemberRole } from '@ht/shared';
import type { Db } from '@ht/db';
import { requireTripMember } from '../auth/access';
import { loadEdit } from './editFlow';
import type { EditRequester } from './edits';

/** Load an edit and check the caller may see it (any member) or act on it (`lead`; staff always). */
export async function editAccess(db: Db, claims: AuthClaims, editId: string, role?: MemberRole) {
  const edit = await loadEdit(db, editId);
  const access = await requireTripMember(db, claims, edit.tripId, role);
  const who: EditRequester = { profileId: claims.sub, member: access.member, staff: access.staff };
  return { edit, trip: access.trip, who };
}
