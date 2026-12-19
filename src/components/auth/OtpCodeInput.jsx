import React, { useEffect, useRef } from 'react';
import { tapLight } from '@/lib/haptics';

const MAX_LENGTH = 8;

/**
 * Responsive numeric OTP field supporting both 6-digit and 8-digit
 * verification codes from Supabase Auth without mobile crowding or
 * premature auto-submit on 8-digit tokens.
 */
const OtpCodeInput = ({
  value = '',
  onChange,
  onSubmit,
  disabled = false,
  hasError = false,
  describedBy,
  autoFocus = true,
}) => {
  const inputRef = useRef(null);

  useEffect(() => {
    if (autoFocus && !disabled) {
      inputRef.current?.focus();
    }
  }, [autoFocus, disabled]);

  const handleChange = (e) => {
    const cleaned = e.target.value.replace(/\D/g, '').slice(0, MAX_LENGTH);
    if (cleaned.length > value.length) {
      tapLight();
    }
    onChange(cleaned);
  };

  const handleKeyDown = (e) => {
    if (e.key === 'Enter' && value.length >= 6) {
      e.preventDefault();
      onSubmit?.(value);
    }
  };

  return (
    <div>
      <input
        ref={inputRef}
        type="text"
        inputMode="numeric"
        pattern="[0-9]*"
        autoComplete="one-time-code"
        enterKeyHint="done"
        maxLength={MAX_LENGTH}
        disabled={disabled}
        value={value}
        onChange={handleChange}
        onKeyDown={handleKeyDown}
        aria-label="Verification code"
        aria-invalid={hasError ? 'true' : 'false'}
        aria-describedby={describedBy}
        placeholder="Enter code"
        className={`h-14 w-full rounded-xl border text-center font-mono text-2xl tracking-[0.35em] tabular-nums bg-[#0C101B]/40 text-[#F8F5F0] placeholder:font-sans placeholder:text-sm placeholder:tracking-normal placeholder:text-[#F8F5F0]/55 px-4 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#F5A65B] transition-colors disabled:opacity-50 ${
          hasError ? 'border-red-400/70' : 'border-[#FFF4E5]/25'
        }`}
      />
      <p className="mt-1.5 text-[11px] text-center text-[#F8F5F0]/65">
        Enter the 6 or 8-digit code from your email
      </p>
    </div>
  );
};

export default OtpCodeInput;
