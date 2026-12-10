import { create } from 'zustand';
import { secureStore } from '../lib/secureStore';

export interface Profile {
  id: string;
  fullName: string;
  phone: string | null;
  role: 'traveller' | 'ops' | 'admin';
  preferredLanguage: 'en' | 'hi';
  foodPref: string | null;
  pace: string | null;
  emergencyContactName: string | null;
  emergencyContactPhone: string | null;
  referralCode: string | null;
  travelCreditPaise: number;
  locationConsent: boolean;
  onboardedAt: string | null;
}

interface Tokens {
  accessToken: string;
  refreshToken: string;
}

interface AuthState {
  hydrated: boolean;
  accessToken: string | null;
  refreshToken: string | null;
  profile: Profile | null;
  hydrate(): Promise<void>;
  setTokens(t: Tokens): Promise<void>;
  signIn(t: Tokens & { profile: Profile }): Promise<void>;
  setProfile(p: Profile): Promise<void>;
  signOut(): Promise<void>;
}

const K = { access: 'ht.access', refresh: 'ht.refresh', profile: 'ht.profile' };

export const useAuth = create<AuthState>((set) => ({
  hydrated: false,
  accessToken: null,
  refreshToken: null,
  profile: null,
  async hydrate() {
    const [a, r, p] = await Promise.all([
      secureStore.get(K.access),
      secureStore.get(K.refresh),
      secureStore.get(K.profile),
    ]);
    set({ hydrated: true, accessToken: a, refreshToken: r, profile: p ? (JSON.parse(p) as Profile) : null });
  },
  async setTokens(t) {
    await Promise.all([secureStore.set(K.access, t.accessToken), secureStore.set(K.refresh, t.refreshToken)]);
    set({ accessToken: t.accessToken, refreshToken: t.refreshToken });
  },
  async signIn(t) {
    await Promise.all([
      secureStore.set(K.access, t.accessToken),
      secureStore.set(K.refresh, t.refreshToken),
      secureStore.set(K.profile, JSON.stringify(t.profile)),
    ]);
    set({ accessToken: t.accessToken, refreshToken: t.refreshToken, profile: t.profile });
  },
  async setProfile(p) {
    await secureStore.set(K.profile, JSON.stringify(p));
    set({ profile: p });
  },
  async signOut() {
    await Promise.all([secureStore.del(K.access), secureStore.del(K.refresh), secureStore.del(K.profile)]);
    set({ accessToken: null, refreshToken: null, profile: null });
  },
}));
