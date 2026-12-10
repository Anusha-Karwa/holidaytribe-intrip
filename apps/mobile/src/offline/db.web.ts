/** Web preview: same API as db.ts backed by AsyncStorage (expo-sqlite web needs special headers). */
import AsyncStorage from '@react-native-async-storage/async-storage';
import type { OutboxItem, PackMeta, TripPack } from './types';

const K = {
  pack: (id: string) => `ht.pack.${id}`,
  last: 'ht.pack.last',
  outbox: 'ht.outbox',
  files: (id: string) => `ht.files.${id}`,
};

export async function savePack(pack: TripPack) {
  await AsyncStorage.setItem(
    K.pack(pack.trip.id),
    JSON.stringify({ ...pack, generatedAt: new Date().toISOString() }),
  );
  await AsyncStorage.setItem(K.last, pack.trip.id);
}
export async function loadPack(tripId: string): Promise<TripPack | null> {
  const s = await AsyncStorage.getItem(K.pack(tripId));
  return s ? (JSON.parse(s) as TripPack) : null;
}
export async function packMeta(tripId: string): Promise<PackMeta | null> {
  const p = await loadPack(tripId);
  return p ? { tripId, version: p.version, downloadedAt: p.generatedAt } : null;
}
export async function anyPack() {
  const id = await AsyncStorage.getItem(K.last);
  return id ? loadPack(id) : null;
}
async function files(tripId: string): Promise<Record<string, string>> {
  return JSON.parse((await AsyncStorage.getItem(K.files(tripId))) ?? '{}');
}
export async function setFile(tripId: string, fileId: string, uri: string) {
  await AsyncStorage.setItem(K.files(tripId), JSON.stringify({ ...(await files(tripId)), [fileId]: uri }));
}
export async function getFile(tripId: string, fileId: string) {
  return (await files(tripId))[fileId] ?? null;
}
export async function listFiles(tripId: string) {
  return Object.keys(await files(tripId));
}
async function ob(): Promise<OutboxItem[]> {
  return JSON.parse((await AsyncStorage.getItem(K.outbox)) ?? '[]');
}
export async function outboxAdd(item: Omit<OutboxItem, 'attempts' | 'createdAt'>) {
  const list = await ob();
  if (list.some((x) => x.clientId === item.clientId)) return;
  await AsyncStorage.setItem(
    K.outbox,
    JSON.stringify([...list, { ...item, attempts: 0, createdAt: new Date().toISOString() }]),
  );
}
export const outboxList = ob;
export async function outboxRemove(clientId: string) {
  await AsyncStorage.setItem(K.outbox, JSON.stringify((await ob()).filter((x) => x.clientId !== clientId)));
}
export async function outboxBump(clientId: string) {
  await AsyncStorage.setItem(
    K.outbox,
    JSON.stringify(
      (await ob()).map((x) => (x.clientId === clientId ? { ...x, attempts: x.attempts + 1 } : x)),
    ),
  );
}
export async function clearAll() {
  const keys = (await AsyncStorage.getAllKeys()).filter(
    (k) => k.startsWith('ht.pack') || k.startsWith('ht.files') || k === K.outbox,
  );
  await AsyncStorage.multiRemove(keys);
}
