export const API_URL = (process.env.EXPO_PUBLIC_API_URL ?? 'http://localhost:3000').replace(/\/$/, '');
export const SUPPORT_SMS_NUMBER = process.env.EXPO_PUBLIC_SUPPORT_SMS_NUMBER ?? '+10000000000';
export const SUPPORT_CALL_NUMBER = process.env.EXPO_PUBLIC_SUPPORT_CALL_NUMBER ?? '+910000000000';
export const DEMO_MODE = (process.env.EXPO_PUBLIC_DEMO_MODE ?? 'true') === 'true';
export const WEB_URL = API_URL;
