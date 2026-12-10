import { formatInTimeZone } from 'date-fns-tz';
import { formatINR } from '@ht/shared';

export const fmtTime = (iso: string | Date, tz: string) => formatInTimeZone(new Date(iso), tz, 'HH:mm');
export const fmtIST = (iso: string | Date) => formatInTimeZone(new Date(iso), 'Asia/Kolkata', 'HH:mm');
export const fmtDay = (iso: string | Date, tz: string) => formatInTimeZone(new Date(iso), tz, 'EEE d MMM');
export const fmtDayTime = (iso: string | Date, tz: string) =>
  formatInTimeZone(new Date(iso), tz, 'EEE d MMM, HH:mm');
export const fmtDateStr = (date: string) =>
  formatInTimeZone(new Date(`${date}T12:00:00Z`), 'UTC', 'EEE d MMM');
export const inr = formatINR;
export const mapsUrl = (lat: number, lng: number) =>
  `https://www.google.com/maps/search/?api=1&query=${lat},${lng}`;
export const mapsQuery = (q: string) =>
  `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(q)}`;
export const newId = () => `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
