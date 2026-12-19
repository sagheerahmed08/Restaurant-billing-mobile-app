const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export const validateEmail = (email) => {
  const trimmed = String(email || '').trim();
  if (!trimmed) return 'Enter your email address.';
  if (!EMAIL_REGEX.test(trimmed)) return 'Enter a valid email address.';
  return '';
};

export const getPasswordStrength = (password) => {
  const value = String(password || '');
  let score = 0;
  if (value.length >= 8) score += 1;
  if (value.length >= 12) score += 1;
  if (/[a-z]/.test(value) && /[A-Z]/.test(value)) score += 1;
  if (/\d/.test(value)) score += 1;
  if (/[^A-Za-z0-9]/.test(value)) score += 1;

  if (!value) return { score: 0, label: '' };
  if (value.length < 8 || score <= 2) return { score: 1, label: 'Weak' };
  if (score === 3) return { score: 2, label: 'Fair' };
  if (score === 4) return { score: 3, label: 'Good' };
  return { score: 4, label: 'Strong' };
};

export const parseRateLimitSeconds = (error) => {
  const msg = String(error?.message || '');
  const match = msg.match(/after\s+(\d+)\s*seconds?/i) || msg.match(/(\d+)\s*s\b/i);
  if (match) {
    const secs = Number(match[1]);
    if (Number.isFinite(secs) && secs > 0) return secs;
  }
  if (error?.status === 429 || /rate limit|too many/i.test(msg)) {
    return 60;
  }
  return 0;
};

export const mapAuthError = (error, context = {}) => {
  if (!error) return '';
  const code = String(error.code || error.error_code || '').toLowerCase();
  const msg = String(error.message || '').toLowerCase();
  const status = Number(error.status || 0);
  const email = context.email ? String(context.email).trim() : '';

  if (status === 429 || code === 'over_request_rate_limit' || /rate limit|too many requests|for security purposes/i.test(msg)) {
    const secs = parseRateLimitSeconds(error);
    return secs > 0
      ? `Too many attempts, try again in ${secs}s.`
      : 'Too many attempts. Please wait a moment and try again.';
  }

  if (code === 'invalid_credentials' || /invalid login credentials|invalid_credentials/i.test(msg)) {
    return 'That email and password combination is not recognised.';
  }

  if (code === 'email_not_confirmed' || /email not confirmed|not confirmed/i.test(msg)) {
    return email
      ? `This account isn’t confirmed yet. Open the confirmation email sent to ${email}, or ask the owner to confirm it.`
      : 'This account isn’t confirmed yet. Check your inbox or ask the owner.';
  }

  if (code === 'user_banned' || /banned|disabled/i.test(msg)) {
    return 'This account has been disabled. Contact the restaurant owner.';
  }

  // GoTrue returns code "otp_expired" with "Token has expired or is invalid" for
  // wrong 6-digit codes too; check invalid-token phrasing before expired.
  if (/token has expired or is invalid|invalid token|invalid otp/i.test(msg)) {
    return 'That code isn’t right. Double-check the digits or send a new one.';
  }

  if (code === 'otp_expired' || /expired/i.test(msg)) {
    return 'That code expired. Send a new one.';
  }

  if (code === 'otp_disabled' || /signups not allowed|user not found|signup_disabled/i.test(msg)) {
    return 'No active staff account matches that email.';
  }

  if (code === 'same_password' || /different from the old password/i.test(msg)) {
    return 'Choose a new password that is different from your current one.';
  }

  if (code === 'weak_password' || /password.*at least/i.test(msg)) {
    return 'Use a stronger password with at least 8 characters.';
  }

  if (
    status >= 500
    || code === 'unexpected_failure'
    || /error sending .*email|smtp|mail/i.test(msg)
  ) {
    return 'Could not send email right now. Check Supabase SMTP settings or sign in with your password.';
  }

  if (/failed to fetch|network|timeout|offline|load failed/i.test(msg)) {
    return 'Can’t reach the server right now. Check your internet connection and try again.';
  }

  return 'Could not complete sign-in right now. Please try again.';
};
