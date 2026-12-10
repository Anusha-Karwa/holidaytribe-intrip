/**
 * Device storage for the offline trip pack (BUILD_SPEC §15): SQLite tables mirror the pack,
 * plus pack_meta(version, downloaded_at), an outbox and a local file index.
 */
import * as SQLite from 'expo-sqlite';
import type { OutboxItem, PackMeta, TripPack } from './types';

let dbp: Promise<SQLite.SQLiteDatabase> | null = null;

function db() {
  dbp ??= (async () => {
    const d = await SQLite.openDatabaseAsync('holidaytribe.db');
    await d.execAsync(`
      PRAGMA journal_mode = WAL;
      CREATE TABLE IF NOT EXISTS pack_meta (trip_id TEXT PRIMARY KEY NOT NULL, version INTEGER NOT NULL, downloaded_at TEXT NOT NULL);
      CREATE TABLE IF NOT EXISTS pack_entities (trip_id TEXT NOT NULL, kind TEXT NOT NULL, id TEXT NOT NULL, json TEXT NOT NULL, PRIMARY KEY (trip_id, kind, id));
      CREATE TABLE IF NOT EXISTS outbox (client_id TEXT PRIMARY KEY NOT NULL, path TEXT NOT NULL, body TEXT NOT NULL, created_at TEXT NOT NULL, attempts INTEGER NOT NULL DEFAULT 0);
      CREATE TABLE IF NOT EXISTS files (trip_id TEXT NOT NULL, file_id TEXT NOT NULL, uri TEXT NOT NULL, PRIMARY KEY (trip_id, file_id));
      CREATE TABLE IF NOT EXISTS kv (k TEXT PRIMARY KEY NOT NULL, v TEXT NOT NULL);
    `);
    return d;
  })();
  return dbp;
}

const LIST_KINDS = ['member', 'booking', 'document', 'kit', 'addon', 'faq'] as const;
const KEY_OF: Record<(typeof LIST_KINDS)[number], keyof TripPack> = {
  member: 'members',
  booking: 'bookings',
  document: 'documents',
  kit: 'kit',
  addon: 'addons',
  faq: 'faq',
};

export async function savePack(pack: TripPack): Promise<void> {
  const d = await db();
  const tripId = pack.trip.id;
  await d.withTransactionAsync(async () => {
    await d.runAsync('DELETE FROM pack_entities WHERE trip_id = ?', tripId);
    const ins = 'INSERT INTO pack_entities (trip_id, kind, id, json) VALUES (?, ?, ?, ?)';
    await d.runAsync(ins, tripId, 'trip', tripId, JSON.stringify(pack.trip));
    await d.runAsync(ins, tripId, 'emergency', tripId, JSON.stringify(pack.emergency));
    for (const kind of LIST_KINDS) {
      for (const item of pack[KEY_OF[kind]] as { id: string }[])
        await d.runAsync(ins, tripId, kind, item.id, JSON.stringify(item));
    }
    await d.runAsync(
      'INSERT OR REPLACE INTO pack_meta (trip_id, version, downloaded_at) VALUES (?, ?, ?)',
      tripId,
      pack.version,
      new Date().toISOString(),
    );
  });
}

export async function loadPack(tripId: string): Promise<TripPack | null> {
  const d = await db();
  const meta = await d.getFirstAsync<{ version: number; downloaded_at: string }>(
    'SELECT version, downloaded_at FROM pack_meta WHERE trip_id = ?',
    tripId,
  );
  if (!meta) return null;
  const rows = await d.getAllAsync<{ kind: string; json: string }>(
    'SELECT kind, json FROM pack_entities WHERE trip_id = ?',
    tripId,
  );
  const pack: Record<string, unknown> = { version: meta.version, generatedAt: meta.downloaded_at };
  for (const k of LIST_KINDS) pack[KEY_OF[k]] = [];
  for (const r of rows) {
    const v = JSON.parse(r.json);
    if (r.kind === 'trip') pack.trip = v;
    else if (r.kind === 'emergency') pack.emergency = v;
    else (pack[KEY_OF[r.kind as (typeof LIST_KINDS)[number]]] as unknown[]).push(v);
  }
  const p = pack as unknown as TripPack;
  p.bookings.sort((a, b) => a.startAt.localeCompare(b.startAt));
  return p.trip ? p : null;
}

export async function packMeta(tripId: string): Promise<PackMeta | null> {
  const d = await db();
  const m = await d.getFirstAsync<{ version: number; downloaded_at: string }>(
    'SELECT version, downloaded_at FROM pack_meta WHERE trip_id = ?',
    tripId,
  );
  return m ? { tripId, version: m.version, downloadedAt: m.downloaded_at } : null;
}

/** Any pack on the device (used by SOS when logged out). */
export async function anyPack(): Promise<TripPack | null> {
  const d = await db();
  const m = await d.getFirstAsync<{ trip_id: string }>(
    'SELECT trip_id FROM pack_meta ORDER BY downloaded_at DESC LIMIT 1',
  );
  return m ? loadPack(m.trip_id) : null;
}

export async function setFile(tripId: string, fileId: string, uri: string) {
  await (
    await db()
  ).runAsync('INSERT OR REPLACE INTO files (trip_id, file_id, uri) VALUES (?, ?, ?)', tripId, fileId, uri);
}
export async function getFile(tripId: string, fileId: string): Promise<string | null> {
  const r = await (
    await db()
  ).getFirstAsync<{ uri: string }>('SELECT uri FROM files WHERE trip_id = ? AND file_id = ?', tripId, fileId);
  return r?.uri ?? null;
}
export async function listFiles(tripId: string): Promise<string[]> {
  const r = await (
    await db()
  ).getAllAsync<{ file_id: string }>('SELECT file_id FROM files WHERE trip_id = ?', tripId);
  return r.map((x) => x.file_id);
}

export async function outboxAdd(item: Omit<OutboxItem, 'attempts' | 'createdAt'>) {
  await (
    await db()
  ).runAsync(
    'INSERT OR IGNORE INTO outbox (client_id, path, body, created_at) VALUES (?, ?, ?, ?)',
    item.clientId,
    item.path,
    JSON.stringify(item.body),
    new Date().toISOString(),
  );
}
export async function outboxList(): Promise<OutboxItem[]> {
  const rows = await (
    await db()
  ).getAllAsync<{ client_id: string; path: string; body: string; created_at: string; attempts: number }>(
    'SELECT * FROM outbox ORDER BY created_at',
  );
  return rows.map((r) => ({
    clientId: r.client_id,
    path: r.path,
    body: JSON.parse(r.body),
    createdAt: r.created_at,
    attempts: r.attempts,
  }));
}
export async function outboxRemove(clientId: string) {
  await (await db()).runAsync('DELETE FROM outbox WHERE client_id = ?', clientId);
}
export async function outboxBump(clientId: string) {
  await (await db()).runAsync('UPDATE outbox SET attempts = attempts + 1 WHERE client_id = ?', clientId);
}
export async function clearAll() {
  await (
    await db()
  ).execAsync('DELETE FROM pack_meta; DELETE FROM pack_entities; DELETE FROM files; DELETE FROM outbox;');
}
