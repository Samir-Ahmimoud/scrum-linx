'use client';

import {
  AlertTriangle,
  CheckCircle2,
  Info,
  RotateCcw,
  X,
  XCircle,
} from 'lucide-react';
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';

export type ToastType = 'success' | 'info' | 'warning' | 'error';

export interface ToastAction {
  label: string;
  onClick: () => void | Promise<void>;
}

export interface ShowToastOptions {
  type: ToastType;
  title: string;
  message?: string;
  action?: ToastAction;
  durationMs?: number;
}

interface ToastItem extends ShowToastOptions {
  id: string;
  busy?: boolean;
}

interface ToastContextValue {
  showToast: (options: ShowToastOptions) => string;
  dismissToast: (id: string) => void;
}

const ToastContext = createContext<ToastContextValue | null>(null);

const TOAST_META: Record<
  ToastType,
  { bg: string; badge: string; icon: typeof Info }
> = {
  success: {
    bg: 'bg-[var(--accent-lime)]',
    badge: 'OK',
    icon: CheckCircle2,
  },
  info: {
    bg: 'bg-[var(--accent-cyan)]',
    badge: 'INFO',
    icon: Info,
  },
  warning: {
    bg: 'bg-[var(--accent-yellow)]',
    badge: 'AVISO',
    icon: AlertTriangle,
  },
  error: {
    bg: 'bg-[var(--accent-coral)]',
    badge: 'ERROR',
    icon: XCircle,
  },
};

export function ToastProvider({ children }: { children: ReactNode }) {
  const [toasts, setToasts] = useState<ToastItem[]>([]);
  const timersRef = useRef<Map<string, ReturnType<typeof setTimeout>>>(
    new Map()
  );

  const dismissToast = useCallback((id: string) => {
    const existingTimer = timersRef.current.get(id);
    if (existingTimer) {
      clearTimeout(existingTimer);
      timersRef.current.delete(id);
    }
    setToasts((prev) => prev.filter((item) => item.id !== id));
  }, []);

  const showToast = useCallback(
    (options: ShowToastOptions) => {
      const id = `toast-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
      const duration =
        options.durationMs ?? (options.action ? 8000 : 5000);

      setToasts((prev) => [...prev.slice(-4), { ...options, id }]);

      if (duration > 0) {
        const timer = setTimeout(() => {
          dismissToast(id);
        }, duration);
        timersRef.current.set(id, timer);
      }

      return id;
    },
    [dismissToast]
  );

  useEffect(() => {
    const timers = timersRef.current;
    return () => {
      timers.forEach((timer) => clearTimeout(timer));
      timers.clear();
    };
  }, []);

  const handleActionClick = async (toast: ToastItem) => {
    if (!toast.action || toast.busy) return;
    setToasts((prev) =>
      prev.map((item) => (item.id === toast.id ? { ...item, busy: true } : item))
    );
    try {
      await toast.action.onClick();
    } finally {
      dismissToast(toast.id);
    }
  };

  const value = useMemo<ToastContextValue>(
    () => ({ showToast, dismissToast }),
    [dismissToast, showToast]
  );

  return (
    <ToastContext.Provider value={value}>
      {children}
      <div
        aria-live="polite"
        aria-label="Notificaciones"
        className="pointer-events-none fixed bottom-4 left-4 right-4 z-[60] flex max-w-md flex-col gap-3 sm:right-auto sm:w-[400px]"
      >
        {toasts.map((toast) => {
          const meta = TOAST_META[toast.type];
          const Icon = meta.icon;
          return (
            <div
              key={toast.id}
              role={toast.type === 'error' ? 'alert' : 'status'}
              className={`pointer-events-auto brutal-card-lg ${meta.bg} p-3.5 text-[#0D0D0D]`}
            >
              <div className="flex items-start justify-between gap-2.5">
                <div className="flex min-w-0 items-start gap-2.5">
                  <Icon className="mt-0.5 h-5 w-5 shrink-0" strokeWidth={2.5} />
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="brutal-badge bg-[#0D0D0D] text-[#FFFDF5]">
                        {meta.badge}
                      </span>
                      <p className="text-sm font-extrabold leading-tight">
                        {toast.title}
                      </p>
                    </div>
                    {toast.message && (
                      <p className="mt-1 text-xs font-semibold leading-snug text-[#0D0D0D]/90">
                        {toast.message}
                      </p>
                    )}
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() => dismissToast(toast.id)}
                  aria-label="Cerrar notificación"
                  className="brutal-btn bg-[#FFFFFF] text-[#0D0D0D] shrink-0 px-1.5 py-1 text-xs"
                >
                  <X className="h-3.5 w-3.5" strokeWidth={2.5} />
                </button>
              </div>

              {toast.action && (
                <div className="mt-2.5 flex justify-end border-t-2 border-[#0D0D0D] pt-2">
                  <button
                    type="button"
                    disabled={toast.busy}
                    onClick={() => void handleActionClick(toast)}
                    className="brutal-btn bg-[#0D0D0D] px-3 py-1.5 font-mono text-xs uppercase text-[#FFE500]"
                  >
                    <RotateCcw className="h-3.5 w-3.5" />
                    <span>{toast.action.label}</span>
                  </button>
                </div>
              )}
            </div>
          );
        })}
      </div>
    </ToastContext.Provider>
  );
}

export function useToast(): ToastContextValue {
  const ctx = useContext(ToastContext);
  if (!ctx) {
    throw new Error('useToast debe usarse dentro de <ToastProvider>.');
  }
  return ctx;
}
