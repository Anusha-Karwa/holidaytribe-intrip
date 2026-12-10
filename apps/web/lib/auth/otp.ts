import { createHash, randomInt } from 'node:crypto';
import { and, desc, eq, gt, isNull } from 'drizzle-orm';
import { otpCodes, type Db } from '@ht/db';
import { adapterModes, adapters } from '../adapters';
import { env } from '../env';
import { HttpError, badRequest } from '../http';

export const OTP_TTL_MS = 5 * 60 * 1000;
export const OTP_MAX_ATTEMPTS = 5;
export const OTP_MAX_PER_WINDOW = 5;
const WINDOW_MS = 15 * 60 * 1000;
export const MOCK_OTP = '123456';

const hash = (phone: string, code: string) =>
  createHash('sha256').update(`${phone}:${code}:${env().JWT_SECRET}`).digest('hex');

/** Mock OTP `123456` whenever SMS is mocked (demo / no Twilio keys). */
export function usesMockOtp(): boolean {
  return adapterModes().sms === 'mock';
}

export async function requestOtp(
  db: Db,
  phone: string,
  now = new Date(),
): Promise<{ sent: true; mock: boolean }> {
  const recent = await db
    .select({ id: otpCodes.id })
    .from(otpCodes)
    .where(and(eq(otpCodes.phone, phone), gt(otpCodes.createdAt, new Date(now.getTime() - WINDOW_MS))));
  if (recent.length >= OTP_MAX_PER_WINDOW)
    throw new HttpError(429, 'too_many_requests', 'Too many codes requested. Please wait 15 minutes.');

  const mock = usesMockOtp();
  const code = mock ? MOCK_OTP : String(randomInt(0, 1_000_000)).padStart(6, '0');
  await db
    .insert(otpCodes)
    .values({ phone, codeHash: hash(phone, code), expiresAt: new Date(now.getTime() + OTP_TTL_MS) });
  if (!mock) await adapters().sms.send(phone, `Your Holiday Tribe code is ${code}. It expires in 5 minutes.`);
  return { sent: true, mock };
}

export async function verifyOtp(db: Db, phone: string, code: string, now = new Date()): Promise<void> {
  const [row] = await db
    .select()
    .from(otpCodes)
    .where(and(eq(otpCodes.phone, phone), isNull(otpCodes.consumedAt), gt(otpCodes.expiresAt, now)))
    .orderBy(desc(otpCodes.createdAt))
    .limit(1);
  if (!row) throw badRequest('That code has expired. Please request a new one.', 'otp_expired');
  if (row.attempts >= OTP_MAX_ATTEMPTS)
    throw new HttpError(429, 'too_many_attempts', 'Too many tries. Please request a new code.');
  if (row.codeHash !== hash(phone, code)) {
    await db
      .update(otpCodes)
      .set({ attempts: row.attempts + 1 })
      .where(eq(otpCodes.id, row.id));
    throw badRequest('That code doesn’t match. Please check and try again.', 'otp_invalid');
  }
  await db.update(otpCodes).set({ consumedAt: now }).where(eq(otpCodes.id, row.id));
}
