import Constants from 'expo-constants';
import * as Notifications from 'expo-notifications';
import { Platform } from 'react-native';
import { addDaysToDateString, zonedToUtc } from '@ht/shared';
import { api } from '../lib/api';

if (Platform.OS !== 'web') {
  Notifications.setNotificationHandler({
    handleNotification: async () => ({
      shouldShowBanner: true,
      shouldShowList: true,
      shouldPlaySound: false,
      shouldSetBadge: true,
    }),
  });
}

/**
 * Ask for notification permission and register an Expo push token when possible.
 * Remote push needs a development build with an EAS projectId; without one we still
 * get local notifications and the in-app Inbox (mock push writes there).
 */
export async function registerForPush(): Promise<boolean> {
  if (Platform.OS === 'web') return false;
  try {
    const { granted } = await Notifications.requestPermissionsAsync();
    if (!granted) return false;
    const projectId = Constants.expoConfig?.extra?.eas?.projectId as string | undefined;
    if (projectId) {
      const token = await Notifications.getExpoPushTokenAsync({ projectId });
      await api('/api/me', { method: 'PATCH', body: { expoPushToken: token.data } });
    }
    return true;
  } catch (e) {
    console.warn('[push] registration failed', e);
    return false;
  }
}

/** Show a local notification (used for the day-before reminder and when inbox items arrive). */
export async function localNotify(title: string, body: string) {
  if (Platform.OS === 'web') return;
  try {
    await Notifications.scheduleNotificationAsync({ content: { title, body }, trigger: null });
  } catch {
    /* ignore */
  }
}

/**
 * Local reminders to refresh the offline pack 7 days and 24 hours before departure (BUILD_SPEC §15),
 * at 10:00 trip-local. Idempotent: re-scheduling replaces the previous reminder for the trip.
 */
export async function schedulePackReminders(
  trip: { id: string; startDate: string; timezone: string },
  title: string,
  body: string,
  now = new Date(),
) {
  if (Platform.OS === 'web') return;
  for (const days of [7, 1]) {
    const identifier = `pack-${days}d-${trip.id}`;
    try {
      await Notifications.cancelScheduledNotificationAsync(identifier);
      const at = zonedToUtc(`${addDaysToDateString(trip.startDate, -days)}T10:00:00`, trip.timezone);
      if (at.getTime() <= now.getTime()) continue;
      await Notifications.scheduleNotificationAsync({
        identifier,
        content: { title, body, data: { url: '/settings' } },
        trigger: { type: Notifications.SchedulableTriggerInputTypes.DATE, date: at },
      });
    } catch {
      /* permissions not granted, or unsupported */
    }
  }
}
