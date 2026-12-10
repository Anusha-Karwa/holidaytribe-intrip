import { z } from 'zod';
import { FOOD_PREFS, LANGUAGES, PACES } from './enums';

/** E.164-ish phone: +, 8–15 digits. Normalised before validation. */
export const phoneSchema = z
  .string()
  .transform((s) => s.replace(/[\s\-()]/g, ''))
  .pipe(z.string().regex(/^\+[1-9]\d{7,14}$/, 'Enter the phone number with country code, e.g. +91…'));

export const otpRequestSchema = z.object({ phone: phoneSchema });
export const otpVerifySchema = z.object({ phone: phoneSchema, code: z.string().regex(/^\d{6}$/) });
export const refreshSchema = z.object({ refreshToken: z.string().min(10) });
export const opsLoginSchema = z.object({ email: z.email(), password: z.string().min(1) });
export const demoLoginSchema = z.object({
  persona: z.enum(['priya', 'rohit', 'arjun', 'meera', 'ops', 'admin']),
});

export const updateMeSchema = z
  .object({
    fullName: z.string().min(1).max(120),
    preferredLanguage: z.enum(LANGUAGES),
    foodPref: z.enum(FOOD_PREFS),
    pace: z.enum(PACES),
    emergencyContactName: z.string().max(120),
    emergencyContactPhone: phoneSchema,
    expoPushToken: z.string().max(200),
    locationConsent: z.boolean(),
    onboarded: z.boolean(),
  })
  .partial();

export const uuidSchema = z.guid();

export type OtpRequest = z.infer<typeof otpRequestSchema>;
export type OtpVerify = z.infer<typeof otpVerifySchema>;
export type OpsLogin = z.infer<typeof opsLoginSchema>;
export type DemoLogin = z.infer<typeof demoLoginSchema>;
export type UpdateMe = z.infer<typeof updateMeSchema>;
