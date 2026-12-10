import { router } from 'expo-router';
import { api, ApiError } from '../lib/api';
import { useApp } from '../stores/app';

interface QuoteRes {
  decision: { mode: string; reasonText: string };
  edit: { id: string } | null;
}

/**
 * A card asked for a change (e.g. Guardian's rain swap): get the quote, then open the Price Card.
 * Nothing is applied here; only the traveller's confirm on the Price Card does that.
 */
export async function requestEdit(action: {
  kind: string;
  payload?: Record<string, unknown>;
}): Promise<string | null> {
  const tripId = useApp.getState().activeTripId;
  if (!tripId) return null;
  try {
    const r = await api<QuoteRes>('/api/edits/quote', {
      body: {
        tripId,
        bookingId: action.payload?.bookingId ?? null,
        kind: action.kind,
        payload: action.payload ?? {},
      },
    });
    if (r.edit) router.push(`/edit/quote/${r.edit.id}`);
    return r.decision.mode === 'self_serve' ? null : r.decision.reasonText;
  } catch (err) {
    return err instanceof ApiError ? err.message : 'Sorry, that did not work. Please try again.';
  }
}
