import { api } from '../lib/api';
import { useApp } from '../stores/app';
import { getFile, outboxBump, outboxList, outboxRemove, packMeta, savePack, setFile } from './db';
import { downloadToTrip } from './files';
import type { TripPack } from './types';

export type SyncResult = { status: 'updated' | 'up_to_date'; version: number; files: number };

/** Download the pack if the server version changed, then cache vouchers + documents. */
export async function syncPack(tripId: string, opts: { force?: boolean } = {}): Promise<SyncResult> {
  const meta = await packMeta(tripId);
  const q = meta && !opts.force ? `?version=${meta.version}` : '';
  const res = await api<TripPack | { upToDate: true; version: number }>(`/api/trips/${tripId}/pack${q}`);
  if ('upToDate' in res) return { status: 'up_to_date', version: res.version, files: 0 };
  useApp.getState().setServerNow(res.trip.now);
  await savePack(res);
  let files = 0;
  const wanted = [
    ...res.bookings
      .filter((b) => b.voucherFileId && b.voucherUrl)
      .map((b) => ({ id: b.voucherFileId!, url: b.voucherUrl! })),
    ...res.documents.filter((d) => d.fileId && d.url).map((d) => ({ id: d.fileId!, url: d.url! })),
  ];
  for (const f of wanted) {
    try {
      if (!(await getFile(tripId, f.id))) {
        await setFile(tripId, f.id, await downloadToTrip(tripId, f.id, f.url));
        files++;
      }
    } catch (err) {
      console.warn('[sync] file download failed', f.id, err);
    }
  }
  try {
    await api('/api/analytics', {
      body: { name: 'offline_pack_downloaded', tripId, props: { version: res.version, files } },
    });
  } catch {
    /* analytics is best-effort */
  }
  return { status: 'updated', version: res.version, files };
}

/** Send queued writes (messages, feedback, …). The server de-duplicates by clientMessageId. */
export async function flushOutbox(): Promise<number> {
  let sent = 0;
  for (const item of await outboxList()) {
    try {
      await api(item.path, { body: item.body });
      await outboxRemove(item.clientId);
      sent++;
    } catch (err) {
      if ((err as Error).message === 'offline') break;
      await outboxBump(item.clientId);
      if (item.attempts >= 5) await outboxRemove(item.clientId);
    }
  }
  return sent;
}
