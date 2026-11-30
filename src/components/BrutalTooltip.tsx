'use client';

import {
  cloneElement,
  isValidElement,
  useCallback,
  useEffect,
  useId,
  useRef,
  useState,
  type KeyboardEvent as ReactKeyboardEvent,
  type ReactElement,
  type ReactNode,
} from 'react';

const WARMUP_MS = 300;

let lastTooltipClosedAt = 0;

type TooltipSide = 'top' | 'bottom' | 'left' | 'right';

interface BrutalTooltipProps {
  label: string;
  children: ReactNode;
  side?: TooltipSide;
  focusable?: boolean;
  className?: string;
}

const SIDE_CLASS: Record<TooltipSide, string> = {
  top: 'bottom-full left-1/2 -translate-x-1/2 mb-2',
  bottom: 'top-full left-1/2 -translate-x-1/2 mt-2',
  left: 'right-full top-1/2 -translate-y-1/2 mr-2',
  right: 'left-full top-1/2 -translate-y-1/2 ml-2',
};

const ORIGIN_CLASS: Record<TooltipSide, string> = {
  top: 'origin-bottom',
  bottom: 'origin-top',
  left: 'origin-right',
  right: 'origin-left',
};

export function BrutalTooltip({
  label,
  children,
  side = 'top',
  focusable = false,
  className = '',
}: BrutalTooltipProps) {
  const tooltipId = useId();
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

  const handleKeyDown = useCallback(
    (event: ReactKeyboardEvent<HTMLSpanElement>) => {
      if (event.key === 'Escape') handleClose();
    },
    [handleClose]
  );

  useEffect(() => clearTimer, [clearTimer]);

  const describedBy = open ? tooltipId : undefined;
  const content = isValidElement(children)
    ? cloneElement(children as ReactElement<{ 'aria-describedby'?: string }>, {
        'aria-describedby': describedBy,
      })
    : children;

  return (
    <span
      className={`brutal-tooltip-trigger relative inline-flex ${className}`}
      tabIndex={focusable ? 0 : undefined}
      aria-describedby={focusable ? describedBy : undefined}
      onPointerEnter={handleOpen}
      onPointerLeave={handleClose}
      onFocus={handleOpen}
      onBlur={handleClose}
      onKeyDown={handleKeyDown}
    >
      {content}
      {open ? (
        <span
          id={tooltipId}
          role="tooltip"
          className={`pointer-events-none absolute z-50 ${SIDE_CLASS[side]}`}
        >
          <span
            className={`block whitespace-nowrap border-2 border-[var(--border-color)] bg-[var(--bg-surface)] px-2 py-1 font-mono text-[11px] font-bold uppercase text-[var(--text-primary)] shadow-[3px_3px_0_0_var(--shadow-color)] ${
              ORIGIN_CLASS[side]
            } ${instant ? 'brutal-tooltip-instant' : 'brutal-tooltip-enter'}`}
          >
            {label}
          </span>
        </span>
      ) : null}
    </span>
  );
}
