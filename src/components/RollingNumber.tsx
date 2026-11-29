'use client';

import { useMemo } from 'react';

const DIGITS = ['0', '1', '2', '3', '4', '5', '6', '7', '8', '9'];

interface RollingNumberProps {
  value: number;
  decimals?: number;
  minDigits?: number;
  prefix?: string;
  suffix?: string;
  durationMs?: number;
  className?: string;
}

export function RollingNumber({
  value,
  decimals = 0,
  minDigits = 1,
  prefix = '',
  suffix = '',
  durationMs = 320,
  className = '',
}: RollingNumberProps) {
  const safeValue = Number.isFinite(value) ? value : 0;
  const formatted = useMemo(() => {
    const [intPart, decPart] = Math.abs(safeValue).toFixed(decimals).split('.');
    const padded = intPart.padStart(Math.max(1, minDigits), '0');
    return decPart ? `${padded}.${decPart}` : padded;
  }, [safeValue, decimals, minDigits]);
  const chars = formatted.split('');

  return (
    <span
      className={`inline-flex items-baseline font-mono tabular-nums ${className}`}
      aria-label={`${prefix}${safeValue < 0 ? '-' : ''}${formatted}${suffix}`}
    >
      {prefix ? <span aria-hidden="true">{prefix}</span> : null}
      {safeValue < 0 ? <span aria-hidden="true">-</span> : null}
      <span className="inline-flex" aria-hidden="true">
        {chars.map((char, index) => {
          const digit = Number.parseInt(char, 10);
          if (Number.isNaN(digit)) {
            return (
              <span key={`sep-${index}`} className="inline-block">
                {char}
              </span>
            );
          }
          return (
            <span
              key={`digit-${index}`}
              className="rolling-digit-window inline-block overflow-hidden"
              style={{ height: '1em', lineHeight: '1em' }}
            >
              <span
                className="rolling-digit flex flex-col"
                style={{
                  transform: `translateY(-${digit * 10}%)`,
                  transitionDuration: `${durationMs}ms`,
                }}
              >
                {DIGITS.map((d) => (
                  <span
                    key={d}
                    className="block"
                    style={{ height: '1em', lineHeight: '1em' }}
                  >
                    {d}
                  </span>
                ))}
              </span>
            </span>
          );
        })}
      </span>
      {suffix ? <span aria-hidden="true">{suffix}</span> : null}
    </span>
  );
}
