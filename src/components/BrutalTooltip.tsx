'use client';

import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from 'react';

const WARMUP_MS = 300;

let lastTooltipClosedAt = 0;

type TooltipSide = 'top' | 'bottom' | 'left' | 'right';

interface BrutalTooltipProps {
  label: string;
  children: ReactNode;
  side?: TooltipSide;
  className?: string;
}

const SIDE_CLASS: Record<TooltipSide, string> = {
  top: 'bottom-full left-1/2 -translate-x-1/2 mb-2 origin-bottom',
  bottom: 'top-full left-1/2 -translate-x-1/2 mt-2 origin-top',
  left: 'right-full top-1/2 -translate-y-1/2 mr-2 origin-right',
  right: 'left-full top-1/2 -translate-y-1/2 ml-2 origin-left',
};

export function BrutalTooltip({
  label,
  children,
  side = 'top',
  className = '',
}: BrutalTooltipProps) {
  const [open, setOpen] = useState(false);
  const [instant, setInstant] = useState(false);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const clearTimer = useCallback(() => {
    if (timerRef.current) {
      clearTimeout(timerRef.current);
      timerRef.current = null;
    }
  }, []);

  const handleOpen = useCallback(() => {
    clearTimer();
    const warm = Date.now() - lastTooltipClosedAt < WARMUP_MS;
    setInstant(warm);
    if (warm) {
      setOpen(true);
      return;
    }
    timerRef.current = setTimeout(() => setOpen(true), WARMUP_MS);
  }, [clearTimer]);

  const handleClose = useCallback(() => {
    clearTimer();
    setOpen((wasOpen) => {
      if (wasOpen) lastTooltipClosedAt = Date.now();
      return false;
    });
  }, [clearTimer]);

  useEffect(() => clearTimer, [clearTimer]);

  return (
    <span
      className={`relative inline-flex ${className}`}
      onPointerEnter={handleOpen}
      onPointerLeave={handleClose}
      onFocus={handleOpen}
      onBlur={handleClose}
    >
      {children}
      {open ? (
        <span
          role="tooltip"
          className={`pointer-events-none absolute z-50 whitespace-nowrap border-2 border-[var(--border-color)] bg-[var(--bg-surface)] px-2 py-1 font-mono text-[11px] font-bold uppercase text-[var(--text-primary)] shadow-[3px_3px_0_0_var(--shadow-color)] ${
            instant ? 'brutal-tooltip-instant' : 'brutal-tooltip-enter'
          } ${SIDE_CLASS[side]}`}
        >
          {label}
        </span>
      ) : null}
    </span>
  );
}
