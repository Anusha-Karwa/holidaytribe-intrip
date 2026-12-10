/**
 * Adapter registry. Each service is mock when its MOCK_* flag is on OR its key is missing.
 * Real implementations land in the phase that needs them:
 *   weather (Open-Meteo, no key) — Phase 1 · LLM (Gemini) — Phase 4 · SMS (Twilio) — Phase 5 ·
 *   payments (Razorpay test) — Phase 6 · flights (AviationStack) — Phase 7 · push (Expo) ·
 *   storage (Vercel Blob) — Phase 10.
 */
import { env } from '../env';
import { getDb } from '../db';
import {
  mockFlights,
  mockLLM,
  mockPayments,
  mockPush,
  mockSms,
  mockStorage,
  mockSuppliers,
  mockWeather,
} from './mock';
import { geminiLLM } from './gemini';
import { razorpayPayments } from './razorpay';
import { expoPush } from './expoPush';
import { withQuietHours } from './quietHours';
import { twilioSms } from './twilio';
import { openMeteoWeather } from './openMeteo';
import type {
  FlightAdapter,
  LLMAdapter,
  PaymentAdapter,
  PushAdapter,
  SmsAdapter,
  StorageAdapter,
  SupplierAdapter,
  WeatherAdapter,
} from './types';

export * from './types';

export interface Adapters {
  llm: LLMAdapter;
  flights: FlightAdapter;
  weather: WeatherAdapter;
  sms: SmsAdapter;
  payments: PaymentAdapter;
  suppliers: SupplierAdapter;
  storage: StorageAdapter;
  push: PushAdapter;
}

export interface AdapterModes {
  llm: 'mock' | 'gemini';
  flights: 'mock' | 'aviationstack';
  weather: 'open-meteo' | 'mock';
  sms: 'mock' | 'twilio';
  payments: 'mock' | 'razorpay';
  suppliers: 'mock';
  storage: 'mock' | 'vercel-blob';
  push: 'mock' | 'expo';
}

/** Which implementation each adapter uses right now (shown by /api/health). */
export function adapterModes(): AdapterModes {
  return {
    llm: !env().MOCK_LLM && env().GEMINI_API_KEY ? 'gemini' : 'mock',
    flights: 'mock', // AviationStack: Phase 7
    weather: ['true', 'rainy'].includes(process.env.MOCK_WEATHER ?? '') ? 'mock' : 'open-meteo',
    sms:
      !env().MOCK_SMS && env().TWILIO_ACCOUNT_SID && env().TWILIO_AUTH_TOKEN && env().TWILIO_FROM_NUMBER
        ? 'twilio'
        : 'mock',
    payments:
      !env().MOCK_PAYMENTS && env().RAZORPAY_KEY_ID && env().RAZORPAY_KEY_SECRET ? 'razorpay' : 'mock',
    suppliers: 'mock',
    storage: 'mock', // files live in Postgres (file_blobs); Vercel Blob adapter not built yet
    push: env().MOCK_PUSH ? 'mock' : 'expo',
  };
}

let cached: Adapters | undefined;
let overrides: Partial<Adapters> = {};

export function adapters(): Adapters {
  if (!cached) {
    env();
    const modes = adapterModes();
    const fallbackWeather = mockWeather();
    cached = {
      llm:
        modes.llm === 'gemini'
          ? geminiLLM({
              apiKey: env().GEMINI_API_KEY!,
              smartModel: env().GEMINI_MODEL_SMART,
              fastModel: env().GEMINI_MODEL_FAST,
              embedModel: env().GEMINI_EMBED_MODEL,
            })
          : mockLLM(),
      flights: mockFlights(getDb),
      weather:
        modes.weather === 'open-meteo'
          ? openMeteoWeather(fallbackWeather)
          : mockWeather(process.env.MOCK_WEATHER === 'rainy' ? 'rainy' : 'clear'),
      sms:
        modes.sms === 'twilio'
          ? twilioSms(getDb, {
              accountSid: env().TWILIO_ACCOUNT_SID!,
              authToken: env().TWILIO_AUTH_TOKEN!,
              from: env().TWILIO_FROM_NUMBER!,
            })
          : mockSms(getDb),
      payments:
        modes.payments === 'razorpay'
          ? razorpayPayments({ keyId: env().RAZORPAY_KEY_ID!, keySecret: env().RAZORPAY_KEY_SECRET! })
          : mockPayments(),
      suppliers: mockSuppliers(getDb),
      storage: mockStorage(getDb),
      push: withQuietHours(
        modes.push === 'expo' ? expoPush(getDb, env().EXPO_ACCESS_TOKEN) : mockPush(getDb),
        getDb,
      ),
    };
  }
  return { ...cached, ...overrides };
}

/** Tests: swap individual adapters. */
export function setAdapterOverrides(o: Partial<Adapters>) {
  overrides = o;
}
