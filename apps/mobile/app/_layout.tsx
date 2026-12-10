import '../src/i18n';
import NetInfo from '@react-native-community/netinfo';
import { QueryClient, QueryClientProvider, onlineManager } from '@tanstack/react-query';
import { Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useEffect } from 'react';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { useTranslation } from 'react-i18next';
import { ToastHost } from '../src/components/Toast';
import { GuardianWatcher } from '../src/features/guardian';
import { useBackgroundServices } from '../src/features/background';
import { useAuth } from '../src/stores/auth';
import { useApp } from '../src/stores/app';
import { colors } from '../src/theme/tokens';

const queryClient = new QueryClient({
  defaultOptions: { queries: { networkMode: 'offlineFirst', staleTime: 10_000, retry: 1 } },
});

// TanStack Query follows real connectivity AND the demo "force offline" toggle.
onlineManager.setEventListener((setOnline) =>
  NetInfo.addEventListener((s) => setOnline(s.isConnected !== false && !useApp.getState().forceOffline)),
);
useApp.subscribe((s) => onlineManager.setOnline(!s.forceOffline));

function Services() {
  useBackgroundServices();
  return null;
}

export default function RootLayout() {
  const hydrate = useAuth((s) => s.hydrate);
  const language = useApp((s) => s.language);
  const { i18n } = useTranslation();
  useEffect(() => {
    void hydrate();
  }, [hydrate]);
  useEffect(() => {
    if (language && i18n.language !== language) void i18n.changeLanguage(language);
  }, [language, i18n]);

  return (
    <GestureHandlerRootView style={{ flex: 1 }}>
      <SafeAreaProvider>
        <QueryClientProvider client={queryClient}>
          <StatusBar style="dark" />
          <Stack
            screenOptions={{
              headerTintColor: colors.primary,
              headerStyle: { backgroundColor: colors.bg },
              headerShadowVisible: false,
              contentStyle: { backgroundColor: colors.bg },
              headerBackButtonDisplayMode: 'minimal',
            }}
          >
            <Stack.Screen name="index" options={{ headerShown: false }} />
            <Stack.Screen name="(auth)" options={{ headerShown: false }} />
            <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
            <Stack.Screen name="welcome" options={{ headerShown: false }} />
            <Stack.Screen name="onboarding" options={{ headerShown: false }} />
            <Stack.Screen name="sos" options={{ title: 'SOS', presentation: 'modal' }} />
            <Stack.Screen
              name="driver/[bookingId]"
              options={{ headerShown: false, presentation: 'fullScreenModal' }}
            />
          </Stack>
          <Services />
          <GuardianWatcher />
          <ToastHost />
        </QueryClientProvider>
      </SafeAreaProvider>
    </GestureHandlerRootView>
  );
}
