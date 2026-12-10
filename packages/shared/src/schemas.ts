import { z } from 'zod';
import { EDIT_KINDS, FEEDBACK_STAGES, FOOD_PREFS, LANGUAGES, PACES } from './enums';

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

/** Booking edits (BUILD_SPEC §9). */
export const editRequestSchema = z.object({
  tripId: z.guid(),
  bookingId: z.guid().nullish(),
  kind: z.enum(EDIT_KINDS),
  payload: z.record(z.string(), z.unknown()).default({}),
});
export type EditRequestBody = z.infer<typeof editRequestSchema>;
export const editPaySchema = z.object({ payment: z.record(z.string(), z.unknown()) });
export const opsEditQuoteSchema = z.object({
  diffPaise: z.number().int().min(-10_000_000).max(50_000_000),
  note: z.string().trim().max(500).optional(),
  expiresInMinutes: z
    .number()
    .int()
    .min(10)
    .max(7 * 24 * 60)
    .optional(),
});

/** Feedback (BUILD_SPEC §12): 5 faces → tags → optional comment. */
export const feedbackSchema = z.object({
  tripId: z.guid(),
  bookingId: z.guid().nullish(),
  stage: z.enum(FEEDBACK_STAGES),
  rating: z.number().int().min(1).max(5),
  tags: z.array(z.string().trim().min(1).max(40)).max(12).default([]),
  comment: z.string().trim().max(1000).nullish(),
  notReally: z.boolean().optional(),
  clientMessageId: z.string().min(8).max(80).nullish(),
});
export type FeedbackBody = z.infer<typeof feedbackSchema>;

export const referralShareSchema = z.object({
  triggerMoment: z.string().trim().max(40).default('card'),
  tripId: z.guid().nullish(),
});

/** `/r/[code]` landing: a friend leaves an Indian mobile number (demo). */
export const landingSignupSchema = z.object({
  phone: z
    .string()
    .transform((s) => s.replace(/[\s\-()]/g, ''))
    .pipe(z.string().regex(/^(\+91)?[6-9]\d{9}$/, 'Enter a 10-digit Indian mobile number.')),
  name: z.string().trim().max(60).nullish(),
});
