import { describe, expect, it } from 'vitest';
import {
  getPasswordStrength,
  mapAuthError,
  parseRateLimitSeconds,
  validateEmail,
} from './authErrors';

describe('validateEmail', () => {
  it('rejects empty and malformed emails', () => {
    expect(validateEmail('')).toBe('Enter your email address.');
    expect(validateEmail('not-an-email')).toBe('Enter a valid email address.');
  });

  it('accepts valid emails', () => {
    expect(validateEmail('cashier@digitize.in')).toBe('');
  });
});

describe('mapAuthError', () => {
  it('maps invalid credentials without leaking raw message', () => {
    expect(mapAuthError({ message: 'Invalid login credentials', code: 'invalid_credentials' }))
      .toBe('That email and password combination is not recognised.');
  });

  it('maps expired and invalid OTP errors cleanly', () => {
    expect(mapAuthError({ code: 'otp_expired', message: 'Token expired' }))
      .toBe('That code expired. Send a new one.');
    expect(mapAuthError({ code: 'otp_expired', message: 'Token has expired or is invalid' }))
      .toBe('That code isn’t right. Double-check the digits or send a new one.');
  });

  it('maps disabled OTP signups without exposing user existence', () => {
    expect(
      mapAuthError({ code: 'otp_disabled', message: 'Signups not allowed for otp' }),
    ).toBe('No active staff account matches that email.');
  });

  it('maps SMTP / HTTP 500 email delivery failures clearly', () => {
    expect(
      mapAuthError({ status: 500, code: 'unexpected_failure', message: 'Error sending magic link email' }),
    ).toBe('Could not send email right now. Check Supabase SMTP settings or sign in with your password.');
  });

  it('maps rate limits and parses retry seconds', () => {
    const err = { status: 429, message: 'For security purposes, you can only request this after 45 seconds.' };
    expect(parseRateLimitSeconds(err)).toBe(45);
    expect(mapAuthError(err)).toBe('Too many attempts, try again in 45s.');
  });

  it('returns a safe generic fallback for unknown errors', () => {
    expect(mapAuthError({ message: 'pq: internal stack trace xyz' }))
      .toBe('Could not complete sign-in right now. Please try again.');
  });
});

describe('getPasswordStrength', () => {
  it('scores weak vs strong passwords', () => {
    expect(getPasswordStrength('abc').label).toBe('Weak');
    expect(getPasswordStrength('StrongPass!2026').label).toBe('Strong');
  });
});
