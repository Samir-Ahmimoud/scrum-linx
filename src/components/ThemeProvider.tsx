'use client';

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  useSyncExternalStore,
  type ReactNode,
} from 'react';
import type { AppSettings } from '@/types/scrum';

export type ThemeMode = 'light' | 'dark';

const THEME_STORAGE_KEY = 'scrum-linx-theme';

interface ThemeContextValue {
  theme: ThemeMode;
  mounted: boolean;
  setTheme: (theme: ThemeMode) => void;
  toggleTheme: () => void;
}

const ThemeContext = createContext<ThemeContextValue | null>(null);

const emptySubscribe = () => () => {};

function applyThemeToDocument(theme: ThemeMode): void {
  if (typeof document !== 'undefined') {
    document.documentElement.setAttribute('data-theme', theme);
  }
}

export function ThemeProvider({ children }: { children: ReactNode }) {
  const mounted = useSyncExternalStore(
    emptySubscribe,
    () => true,
    () => false
  );
  const [theme, setThemeState] = useState<ThemeMode>('light');

  useEffect(() => {
    let active = true;

    async function hydrateTheme(): Promise<void> {
      try {
        const stored =
          typeof window !== 'undefined'
            ? window.localStorage.getItem(THEME_STORAGE_KEY)
            : null;

        if (stored === 'light' || stored === 'dark') {
          await Promise.resolve();
          if (!active) return;
          applyThemeToDocument(stored);
          setThemeState(stored);
          return;
        }

        const res = await fetch('/api/settings', { cache: 'no-store' });
        if (!res.ok) return;
        const data = (await res.json()) as Partial<AppSettings>;
        const serverTheme = data.uiConfig?.theme;
        if (active && (serverTheme === 'light' || serverTheme === 'dark')) {
          applyThemeToDocument(serverTheme);
          window.localStorage.setItem(THEME_STORAGE_KEY, serverTheme);
          setThemeState(serverTheme);
        }
      } catch {
        // Fallback silently to default light theme
      }
    }

    void hydrateTheme();
    return () => {
      active = false;
    };
  }, []);

  const persistTheme = useCallback((next: ThemeMode) => {
    setThemeState(next);
    applyThemeToDocument(next);
    if (typeof window !== 'undefined') {
      try {
        window.localStorage.setItem(THEME_STORAGE_KEY, next);
      } catch {
        // Ignore storage errors in restricted environments
      }
    }
    void fetch('/api/settings', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ uiConfig: { theme: next } }),
    }).catch(() => {
      // Non-blocking background sync
    });
  }, []);

  const toggleTheme = useCallback(() => {
    persistTheme(theme === 'light' ? 'dark' : 'light');
  }, [persistTheme, theme]);

  const value = useMemo<ThemeContextValue>(
    () => ({
      theme,
      mounted,
      setTheme: persistTheme,
      toggleTheme,
    }),
    [mounted, persistTheme, theme, toggleTheme]
  );

  return (
    <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>
  );
}

export function useTheme(): ThemeContextValue {
  const ctx = useContext(ThemeContext);
  if (!ctx) {
    throw new Error('useTheme debe usarse dentro de <ThemeProvider>.');
  }
  return ctx;
}
