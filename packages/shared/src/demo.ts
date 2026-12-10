import { addDaysToDateString, zonedToUtc } from './time';

export const DEMO_PRESETS = ['day-14', 'day-1', 'arrival', 'day3-1400', 'after-return'] as const;
export type DemoPreset = (typeof DEMO_PRESETS)[number];

/** Demo clock presets (BUILD_SPEC §8.2 Settings → Demo panel), in trip-local time. */
export function demoPresetInstant(
  trip: { startDate: string; endDate: string; timezone: string },
  preset: DemoPreset,
): Date {
  const at = (date: string, hhmm: string) => zonedToUtc(`${date}T${hhmm}`, trip.timezone);
  switch (preset) {
    case 'day-14':
      return at(addDaysToDateString(trip.startDate, -14), '10:00');
    case 'day-1':
      return at(addDaysToDateString(trip.startDate, -1), '18:00');
    case 'arrival':
      return at(trip.startDate, '01:30');
    case 'day3-1400':
      return at(addDaysToDateString(trip.startDate, 2), '14:00');
    case 'after-return':
      return at(addDaysToDateString(trip.endDate, 1), '10:00');
  }
}
