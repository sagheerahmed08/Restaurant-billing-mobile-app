import React, { useEffect, useRef } from 'react';
import { tapLight } from '@/lib/haptics';

const LENGTH = 6;

const OtpCodeInput = ({
  value = '',
  onChange,
  onComplete,
  disabled = false,
  hasError = false,
  describedBy,
  autoFocus = true,
}) => {
  const inputsRef = useRef([]);
  const digits = Array.from({ length: LENGTH }, (_, idx) => value[idx] || '');

  useEffect(() => {
    if (autoFocus && !disabled) {
      inputsRef.current[0]?.focus();
    }
  }, [autoFocus, disabled]);

  const updateAt = (nextDigits, focusIdx) => {
    const joined = nextDigits.join('').slice(0, LENGTH);
    onChange(joined);
    if (typeof focusIdx === 'number' && focusIdx >= 0 && focusIdx < LENGTH) {
      inputsRef.current[focusIdx]?.focus();
    }
    if (joined.length === LENGTH && /^\d{6}$/.test(joined)) {
      onComplete?.(joined);
    }
  };

  const handleChange = (idx, e) => {
    const raw = e.target.value.replace(/\D/g, '');
    if (!raw) {
      const next = [...digits];
      next[idx] = '';
      updateAt(next);
      return;
    }

    tapLight();
    if (raw.length > 1) {
      // Handle iOS/Android SMS/email autofill or multi-char paste
      const next = Array.from({ length: LENGTH }, (_, i) => raw[i] || digits[i] || '');
      updateAt(next, Math.min(raw.length, LENGTH - 1));
      return;
    }

    const next = [...digits];
    next[idx] = raw;
    updateAt(next, idx < LENGTH - 1 ? idx + 1 : idx);
  };

  const handleKeyDown = (idx, e) => {
    if (e.key === 'Backspace') {
      e.preventDefault();
      const next = [...digits];
      if (next[idx]) {
        next[idx] = '';
        updateAt(next, idx);
      } else if (idx > 0) {
        next[idx - 1] = '';
        updateAt(next, idx - 1);
      }
    } else if (e.key === 'ArrowLeft' && idx > 0) {
      e.preventDefault();
      inputsRef.current[idx - 1]?.focus();
    } else if (e.key === 'ArrowRight' && idx < LENGTH - 1) {
      e.preventDefault();
      inputsRef.current[idx + 1]?.focus();
    }
  };

  const handlePaste = (e) => {
    const pasted = e.clipboardData?.getData('text')?.replace(/\D/g, '') || '';
    if (!pasted) return;
    e.preventDefault();
    tapLight();
    const next = Array.from({ length: LENGTH }, (_, i) => pasted[i] || '');
    updateAt(next, Math.min(pasted.length, LENGTH - 1));
  };

  return (
    <div
      className="grid grid-cols-6 gap-2"
      role="group"
      aria-label="6-digit verification code"
      aria-describedby={describedBy}
    >
      {digits.map((digit, idx) => (
        <input
          key={idx}
          ref={(el) => { inputsRef.current[idx] = el; }}
          type="text"
          inputMode="numeric"
          autoComplete={idx === 0 ? 'one-time-code' : 'off'}
          pattern="[0-9]*"
          maxLength={LENGTH}
          value={digit}
          disabled={disabled}
          aria-label={`Digit ${idx + 1} of ${LENGTH}`}
          aria-invalid={hasError ? 'true' : 'false'}
          onChange={(e) => handleChange(idx, e)}
          onKeyDown={(e) => handleKeyDown(idx, e)}
          onPaste={handlePaste}
          onFocus={(e) => e.target.select()}
          className={`h-12 w-full rounded-xl border text-center font-mono text-lg font-bold text-[#F8F5F0] bg-[#0C101B]/30 backdrop-blur-sm transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#F5A65B] ${
            hasError ? 'border-red-400/80' : 'border-[#FFF4E5]/25 focus-visible:border-[#F5A65B]/70'
          } disabled:opacity-50`}
        />
      ))}
    </div>
  );
};

export default OtpCodeInput;
