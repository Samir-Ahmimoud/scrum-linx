'use client';

import type { LucideIcon } from 'lucide-react';

interface BlurIconSwapProps {
  active: boolean;
  on: LucideIcon;
  off: LucideIcon;
  size?: number;
  className?: string;
}

export function BlurIconSwap({
  active,
  on: OnIcon,
  off: OffIcon,
  size = 16,
  className = '',
}: BlurIconSwapProps) {
  return (
    <span
      className={`blur-icon-swap relative inline-grid place-items-center ${className}`}
      style={{ width: size, height: size }}
      aria-hidden="true"
    >
      <OnIcon
        width={size}
        height={size}
        strokeWidth={2.5}
        className={`blur-icon-swap-layer ${active ? 'is-visible' : ''}`}
      />
      <OffIcon
        width={size}
        height={size}
        strokeWidth={2.5}
        className={`blur-icon-swap-layer ${active ? '' : 'is-visible'}`}
      />
    </span>
  );
}
