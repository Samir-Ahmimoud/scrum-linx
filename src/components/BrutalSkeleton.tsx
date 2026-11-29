interface BrutalSkeletonProps {
  variant?: 'line' | 'block' | 'card';
  lines?: number;
  className?: string;
}

export function BrutalSkeleton({
  variant = 'line',
  lines = 3,
  className = '',
}: BrutalSkeletonProps) {
  if (variant === 'card') {
    return (
      <div
        aria-hidden="true"
        className={`brutal-card brutal-skeleton space-y-3 p-4 ${className}`}
      >
        <div className="brutal-skeleton-bar h-4 w-2/3" />
        <div className="brutal-skeleton-bar h-8 w-1/3" />
        <div className="brutal-skeleton-bar h-3 w-full" />
      </div>
    );
  }

  if (variant === 'block') {
    return (
      <div
        aria-hidden="true"
        className={`brutal-skeleton-bar h-24 w-full ${className}`}
      />
    );
  }

  return (
    <div aria-hidden="true" className={`space-y-2 ${className}`}>
      {Array.from({ length: lines }, (_, index) => (
        <div
          key={index}
          className="brutal-skeleton-bar h-3"
          style={{ width: index === lines - 1 ? '60%' : '100%' }}
        />
      ))}
    </div>
  );
}
