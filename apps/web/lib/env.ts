import { randomBytes } from 'node:crypto';
import { z } from 'zod';

const bool = (def: boolean) =>
  z
    .string()
    .optional()
    .transform((v) =>
      v === undefined || v === '' ? def : ['1', 'true', 'yes', 'on'].includes(v.toLowerCase()),
    );
const str = z
  .string()
  .optional()
  .transform((v) => (v ? v : undefined));

const schema = z.object({
  NODE_ENV: z.string().optional().default('development'),
  DATABASE_URL: str,
  DATABASE_URL_UNPOOLED: str,
  PGLITE_DIR: str,
  JWT_SECRET: str,
  CRON_SECRET: str,
  GEMINI_API_KEY: str,
  GEMINI_MODEL_FAST: z.string().optional().default('gemini-3.5-flash-lite'),
  GEMINI_MODEL_SMART: z.string().optional().default('gemini-3.8-flash'),
  GEMINI_EMBED_MODEL: z.string().optional().default('gemini-embedding-001'),
  MOCK_LLM: bool(true),
  AVIATIONSTACK_API_KEY: str,
  MOCK_FLIGHTS: bool(true),
  TWILIO_ACCOUNT_SID: str,
  TWILIO_AUTH_TOKEN: str,
  TWILIO_FROM_NUMBER: str,
  MOCK_SMS: bool(true),
  RAZORPAY_KEY_ID: str,
  RAZORPAY_KEY_SECRET: str,
  MOCK_PAYMENTS: bool(true),
  MOCK_SUPPLIERS: bool(true),
  BLOB_READ_WRITE_TOKEN: str,
  MOCK_STORAGE: bool(true),
  EXPO_ACCESS_TOKEN: str,
  MOCK_PUSH: bool(true),
  OPS_ALERT_WEBHOOK_URL: str,
  DEMO_MODE: bool(false),
  /** KPI dashboard: LLM cost per trip = tokens × these prices (₹ per 1,000 tokens). */
  LLM_COST_INR_PER_1K_INPUT: z.coerce.number().optional().default(0.03),
  LLM_COST_INR_PER_1K_OUTPUT: z.coerce.number().optional().default(0.25),
  PUBLIC_WEB_URL: z.string().optional().default('http://localhost:3000'),
});

export type Env = z.infer<typeof schema> & { JWT_SECRET: string; CRON_SECRET: string };

let cached: Env | undefined;
const devSecrets = { jwt: randomBytes(32).toString('hex'), cron: randomBytes(16).toString('hex') };

/** Parsed env. Secrets are required in production; in development a per-process random secret is used. */
export function env(): Env {
  if (cached) return cached;
  const parsed = schema.parse(process.env);
  const prod = parsed.NODE_ENV === 'production';
  if (prod && (!parsed.JWT_SECRET || !parsed.CRON_SECRET)) {
    throw new Error('JWT_SECRET and CRON_SECRET must be set in production.');
  }
  // Serverless file systems are read-only and per-instance: PGlite would lose data. Use Neon there.
  if (process.env.VERCEL && !parsed.DATABASE_URL) {
    throw new Error('DATABASE_URL (Neon) must be set on Vercel; PGlite only works for local development.');
  }
  if (!parsed.JWT_SECRET)
    console.warn(
      '[env] JWT_SECRET not set: using a random dev secret (sessions reset on restart). Run `pnpm setup:env`.',
    );
  cached = {
    ...parsed,
    JWT_SECRET: parsed.JWT_SECRET ?? devSecrets.jwt,
    CRON_SECRET: parsed.CRON_SECRET ?? devSecrets.cron,
  };
  return cached;
}

/** For tests only. */
export function resetEnvCache() {
  cached = undefined;
}
