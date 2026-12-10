import NetInfo from '@react-native-community/netinfo';
import { useEffect, useState } from 'react';
import { useApp } from '../stores/app';

/** Online = real connectivity AND not "force offline" (demo). */
export function useOnline(): boolean {
  const forceOffline = useApp((s) => s.forceOffline);
  const [connected, setConnected] = useState(true);
  useEffect(
    () =>
      NetInfo.addEventListener((s) =>
        setConnected(s.isConnected !== false && s.isInternetReachable !== false),
      ),
    [],
  );
  return connected && !forceOffline;
}
