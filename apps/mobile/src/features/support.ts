import * as Location from 'expo-location';
import * as SMS from 'expo-sms';
import { Platform } from 'react-native';
import { formatSupportSms, helpSeverity, type HelpIssue, type Severity } from '@ht/shared';
import { api, OfflineError } from '../lib/api';
import { SUPPORT_SMS_NUMBER } from '../lib/config';
import { newId } from '../lib/format';
import { outboxAdd } from '../offline/db';

export interface Coords {
  lat: number;
  lng: number;
}

/** Best-effort location for SOS/help: last known first (instant, works offline), then a quick fix. */
export async function getSosLocation(ask = true): Promise<Coords | null> {
  if (Platform.OS === 'web') {
    return new Promise((resolve) => {
      if (typeof navigator === 'undefined' || !navigator.geolocation) return resolve(null);
      navigator.geolocation.getCurrentPosition(
        (p) => resolve({ lat: p.coords.latitude, lng: p.coords.longitude }),
        () => resolve(null),
        { timeout: 8000, maximumAge: 300_000 },
      );
    });
  }
  try {
    let perm = await Location.getForegroundPermissionsAsync();
    if (!perm.granted && ask) perm = await Location.requestForegroundPermissionsAsync();
    if (!perm.granted) return null;
    const last = await Location.getLastKnownPositionAsync({ maxAge: 10 * 60_000 });
    if (last) return { lat: last.coords.latitude, lng: last.coords.longitude };
    const cur = await Promise.race([
      Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Balanced }),
      new Promise<null>((r) => setTimeout(() => r(null), 8000)),
    ]);
    return cur ? { lat: cur.coords.latitude, lng: cur.coords.longitude } : null;
  } catch {
    return null;
  }
}

export async function smsAvailable(): Promise<boolean> {
  if (Platform.OS === 'web') return false;
  try {
    return await SMS.isAvailableAsync();
  } catch {
    return false;
  }
}

/** Opens the SMS composer pre-filled. Returns false when SMS isn't available (show copy + call). */
export async function composeSms(to: string, body: string): Promise<boolean> {
  if (!(await smsAvailable())) return false;
  await SMS.sendSMSAsync([to], body);
  return true;
}

export interface HelpRequest {
  tripId: string;
  tripCode: string;
  issue: HelpIssue;
  text: string;
  bookingId?: string | null;
  coords?: Coords | null;
  phone?: string | null;
}

export type HelpOutcome =
  | { mode: 'ticket'; ticketId: string; severity: Severity }
  | { mode: 'sms'; body: string; severity: Severity; composerOpened: boolean };

/**
 * Online → ticket (idempotent clientMessageId). Offline → SMS composer with the spec format,
 * and the request is also queued in the outbox so the ticket exists once we're back online.
 */
export async function sendHelp(
  r: HelpRequest,
  opts: { inTrip?: boolean; localHour?: number } = {},
): Promise<HelpOutcome> {
  const clientMessageId = newId();
  const severity = helpSeverity(r.issue, r.text, opts);
  const body = {
    tripId: r.tripId,
    issue: r.issue,
    text: r.text,
    bookingId: r.bookingId ?? null,
    lat: r.coords?.lat ?? null,
    lng: r.coords?.lng ?? null,
    clientMessageId,
    channel: r.issue === 'sos' ? 'sos' : 'app',
  };
  try {
    const res = await api<{ ticket: { id: string; severity: Severity } }>('/api/tickets', { body });
    return { mode: 'ticket', ticketId: res.ticket.id, severity: res.ticket.severity };
  } catch (err) {
    if (!(err instanceof OfflineError)) throw err;
    const sms = formatSupportSms({
      tripCode: r.tripCode,
      issueType: r.issue,
      severity,
      lat: r.coords?.lat,
      lng: r.coords?.lng,
      text: r.text,
      phone: r.phone,
    });
    const composerOpened = await composeSms(SUPPORT_SMS_NUMBER, sms).catch(() => false);
    if (!composerOpened) await outboxAdd({ clientId: clientMessageId, path: '/api/tickets', body });
    return { mode: 'sms', body: sms, severity, composerOpened };
  }
}
