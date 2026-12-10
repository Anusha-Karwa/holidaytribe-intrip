import AsyncStorage from '@react-native-async-storage/async-storage';
import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';

interface AppState {
  /** Demo "force offline" toggle (also set by real NetInfo through useOnline). */
  forceOffline: boolean;
  language: 'en' | 'hi' | null;
  activeTripId: string | null;
  /** Server "now" minus device now, so the app never trusts the phone clock in demo mode. */
  clockOffsetMs: number;
  forexPlanned: Record<string, boolean>;
  packingDone: Record<string, boolean>;
  lastGuardianSeen: Record<string, string>;
  setForceOffline(v: boolean): void;
  setLanguage(l: 'en' | 'hi'): void;
  setActiveTrip(id: string | null): void;
  setServerNow(iso: string): void;
  markForex(tripId: string): void;
  togglePacking(tripId: string): void;
  markGuardianSeen(tripId: string, eventId: string): void;
}

export const useApp = create<AppState>()(
  persist(
    (set) => ({
      forceOffline: false,
      language: null,
      activeTripId: null,
      clockOffsetMs: 0,
      forexPlanned: {},
      packingDone: {},
      lastGuardianSeen: {},
      setForceOffline: (forceOffline) => set({ forceOffline }),
      setLanguage: (language) => set({ language }),
      setActiveTrip: (activeTripId) => set({ activeTripId }),
      setServerNow: (iso) => set({ clockOffsetMs: new Date(iso).getTime() - Date.now() }),
      markForex: (id) => set((s) => ({ forexPlanned: { ...s.forexPlanned, [id]: true } })),
      togglePacking: (id) => set((s) => ({ packingDone: { ...s.packingDone, [id]: !s.packingDone[id] } })),
      markGuardianSeen: (id, ev) => set((s) => ({ lastGuardianSeen: { ...s.lastGuardianSeen, [id]: ev } })),
    }),
    { name: 'ht.app', storage: createJSONStorage(() => AsyncStorage) },
  ),
);

/** Effective trip "now" on the device (server clock + demo clock aware). */
export const deviceNow = () => new Date(Date.now() + useApp.getState().clockOffsetMs);
