import { describe, expect, it } from 'vitest';
import { otpVerifySchema, phoneSchema } from '../src/schemas';

describe('schemas', () => {
  it('normalises phone numbers', () => {
    expect(phoneSchema.parse('+91 98100-00001')).toBe('+919810000001');
  });
  it('rejects phones without country code', () => {
    expect(phoneSchema.safeParse('9810000001').success).toBe(false);
  });
  it('requires 6-digit OTP', () => {
    expect(otpVerifySchema.safeParse({ phone: '+919810000001', code: '12345' }).success).toBe(false);
    expect(otpVerifySchema.safeParse({ phone: '+919810000001', code: '123456' }).success).toBe(true);
  });
});
