import { Ionicons } from '@expo/vector-icons';
import { Tabs, usePathname } from 'expo-router';
import { View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { HelpFab } from '../../src/components/HelpFab';
import { OfflineBanner } from '../../src/components/OfflineBanner';
import { useTrips } from '../../src/features/trip';
import { colors } from '../../src/theme/tokens';

export default function TabsLayout() {
  const { t } = useTranslation();
  useTrips();
  const path = usePathname();
  return (
    <View style={{ flex: 1 }}>
      {/* In the layout flow (not floating) so it never covers a screen's header; Avni shows its own offline note. */}
      {path === '/avni' ? null : <OfflineBanner insetTop />}
      <Tabs
        screenOptions={{
          headerShown: false,
          tabBarActiveTintColor: colors.primary,
          tabBarInactiveTintColor: colors.inkMuted,
          tabBarLabelStyle: { fontSize: 13, fontWeight: '600' },
          tabBarStyle: { backgroundColor: colors.surface, borderTopColor: colors.border, minHeight: 64 },
        }}
      >
        <Tabs.Screen
          name="trip"
          options={{
            title: t('tabs.trip'),
            tabBarIcon: ({ color, size }) => <Ionicons name="sunny" color={color as string} size={size} />,
            tabBarButtonTestID: 'tab-trip',
          }}
        />
        <Tabs.Screen
          name="plan"
          options={{
            title: t('tabs.plan'),
            tabBarIcon: ({ color, size }) => <Ionicons name="calendar" color={color as string} size={size} />,
            tabBarButtonTestID: 'tab-plan',
          }}
        />
        <Tabs.Screen
          name="avni"
          options={{
            title: t('tabs.avni'),
            tabBarIcon: ({ color, size }) => (
              <Ionicons name="chatbubble-ellipses" color={color as string} size={size} />
            ),
            tabBarButtonTestID: 'tab-avni',
          }}
        />
        <Tabs.Screen
          name="memories"
          options={{
            title: t('tabs.memories'),
            tabBarIcon: ({ color, size }) => <Ionicons name="images" color={color as string} size={size} />,
            tabBarButtonTestID: 'tab-memories',
          }}
        />
      </Tabs>
      {path === '/avni' ? null : <HelpFab />}
    </View>
  );
}
