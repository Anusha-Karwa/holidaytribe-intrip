import NetInfo from '@react-native-community/netinfo';
import * as Location from 'expo-location';
import { useEffect } from 'react';
import { AppState, Platform } from 'react-native';
import { api } from '../lib/api';
import { flushOutbox } from '../offline/sync';
import { useApp } from '../stores/app';
import { useAuth } from '../stores/auth';
import { loadPack } from '../offline/db';
import { getTripPhase } from '@ht/shared';

const HEARTBEAT_MS = 5 * 60 * 1000;

async function heartbeat() {
  const { activeTripId, forceOffline } = useApp.getState();
  const { accessToken, profile } = useAuth.getState();
  if (!activeTripId || !accessToken || forceOffline) return;
  const pack = await loadPack(activeTripId);
  if (!pack || getTripPhase(pack.trip, new Date(Date.now() + useApp.getState().clockOffsetMs)) !== 'in_trip')
    return;
  let lat: number | undefined;
  let lng: number | undefined;
  if (profile?.locationConsent && Platform.OS !== 'web') {
    try {
      const perm = await Location.getForegroundPermissionsAsync();
      if (perm.granted) {
        const p = await Location.getLastKnownPositionAsync();
        lat = p?.coords.latitude;
        lng = p?.coords.longitude;
      }
    } catch {
      /* location optional */
    }
  }
  await api('/api/heartbeat', { body: { tripId: activeTripId, lat, lng } }).catch(() => {});
}

/** Outbox flush on reconnect/foreground; heartbeat every 5 min while in-trip and foregrounded. */
export function useBackgroundServices() {
  const forceOffline = useApp((s) => s.forceOffline);
  const token = useAuth((s) => s.accessToken);
  useEffect(() => {
    if (!token) return;
    const flush = () => void flushOutbox().catch(() => {});
    const unsubNet = NetInfo.addEventListener((s) => s.isConnected && flush());
    const sub = AppState.addEventListener('change', (st) => {
      if (st === 'active') {
        flush();
        void heartbeat();
      }
    });
    flush();
    void heartbeat();
    const id = setInterval(() => AppState.currentState === 'active' && void heartbeat(), HEARTBEAT_MS);
    return () => {
      unsubNet();
      sub.remove();
      clearInterval(id);
    };
  }, [token]);
  useEffect(() => {
    if (!forceOffline && token) void flushOutbox().catch(() => {});
  }, [forceOffline, token]);
}
