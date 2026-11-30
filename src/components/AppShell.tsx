'use client';

import {
  Bot,
  CalendarClock,
  Cpu,
  Flag,
  FolderPlus,
  Kanban,
  LayoutDashboard,
  Menu,
  MessageSquare,
  Moon,
  Plug,
  Settings,
  Sun,
  Timer,
  Users,
  X,
} from 'lucide-react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useCallback, useEffect, useState, type ReactNode } from 'react';
import type { AppSettings, LocalModelsResponse } from '@/types/scrum';
import { BlurIconSwap } from './BlurIconSwap';
import { Breadcrumbs } from './Breadcrumbs';
import { GlobalChatbotDrawer } from './GlobalChatbotDrawer';
import { useTheme } from './ThemeProvider';

const SIDEBAR_COLLAPSED_KEY = 'scrum-linx-sidebar-collapsed';
const CHATBOT_OPEN_KEY = 'scrum-linx-chatbot-open';

interface NavItem {
  href: string;
  label: string;
  icon: typeof LayoutDashboard;
  match: (pathname: string) => boolean;
}

const NAV_ITEMS: NavItem[] = [
  {
    href: '/',
    label: 'Dashboard',
    icon: LayoutDashboard,
    match: (pathname) => pathname === '/',
  },
  {
    href: '/projects/new',
    label: 'Nuevo Proyecto',
    icon: FolderPlus,
    match: (pathname) => pathname.startsWith('/projects'),
  },
  {
    href: '/kanban',
    label: 'Kanban WIP',
    icon: Kanban,
    match: (pathname) => pathname.startsWith('/kanban'),
  },
  {
    href: '/schedule',
    label: 'Horarios y Vida',
    icon: CalendarClock,
    match: (pathname) => pathname.startsWith('/schedule'),
  },
  {
    href: '/daily',
    label: 'Daily SM',
    icon: Timer,
    match: (pathname) => pathname.startsWith('/daily'),
  },
  {
    href: '/sprints',
    label: 'Sprints',
    icon: Flag,
    match: (pathname) => pathname.startsWith('/sprints'),
  },
  {
    href: '/integrations',
    label: 'Conectores MCP',
    icon: Plug,
    match: (pathname) => pathname.startsWith('/integrations'),
  },
  {
    href: '/settings',
    label: 'Configuración IA',
    icon: Settings,
    match: (pathname) => pathname.startsWith('/settings'),
  },
  {
    href: '/about',
    label: 'Equipo Agéntico',
    icon: Users,
    match: (pathname) => pathname.startsWith('/about'),
  },
];

interface AiLiveStatus {
  loading: boolean;
  online: boolean;
  provider: string;
  largeModel: string;
  fastModel: string;
  fastModelEnabled: boolean;
}

export function AppShell({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const { theme, mounted, toggleTheme } = useTheme();
  const [mobileOpen, setMobileOpen] = useState(false);
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [chatOpen, setChatOpen] = useState(false);

  const [aiStatus, setAiStatus] = useState<AiLiveStatus>({
    loading: true,
    online: false,
    provider: 'ollama',
    largeModel: '...',
    fastModel: '',
    fastModelEnabled: false,
  });

  useEffect(() => {
    let active = true;
    void Promise.resolve().then(() => {
      if (!active || typeof window === 'undefined') return;
      try {
        if (window.localStorage.getItem(SIDEBAR_COLLAPSED_KEY) === 'true') {
          setSidebarCollapsed(true);
        }
        if (window.localStorage.getItem(CHATBOT_OPEN_KEY) === 'true') {
          setChatOpen(true);
        }
      } catch {
        // Ignore storage errors
      }
    });
    return () => {
      active = false;
    };
  }, []);

  const toggleDesktopSidebar = useCallback(() => {
    setSidebarCollapsed((prev) => {
      const next = !prev;
      if (typeof window !== 'undefined') {
        try {
          window.localStorage.setItem(SIDEBAR_COLLAPSED_KEY, String(next));
        } catch {
          // Ignore storage errors
        }
      }
      return next;
    });
  }, []);

  const setChatDrawerOpen = useCallback((next: boolean) => {
    setChatOpen(next);
    if (typeof window !== 'undefined') {
      try {
        window.localStorage.setItem(CHATBOT_OPEN_KEY, String(next));
      } catch {
        // Ignore storage errors
      }
    }
  }, []);

  const refreshAiStatus = useCallback(async () => {
    try {
      const [settingsRes, modelsRes] = await Promise.all([
        fetch('/api/settings', { cache: 'no-store' }),
        fetch('/api/ai/models', { cache: 'no-store' }),
      ]);
      const settingsData = settingsRes.ok
        ? ((await settingsRes.json()) as AppSettings)
        : null;
      const modelsData = modelsRes.ok
        ? ((await modelsRes.json()) as LocalModelsResponse)
        : null;

      setAiStatus({
        loading: false,
        online: Boolean(modelsData?.online),
        provider:
          settingsData?.aiConfig.provider ?? modelsData?.provider ?? 'ollama',
        largeModel: settingsData?.aiConfig.largeModel || 'sin modelo',
        fastModel: settingsData?.aiConfig.fastModel || '',
        fastModelEnabled: Boolean(settingsData?.aiConfig.fastModelEnabled),
      });
    } catch {
      setAiStatus((prev) => ({ ...prev, loading: false, online: false }));
    }
  }, []);

  useEffect(() => {
    void refreshAiStatus();

    const handleSettingsUpdated = () => {
      void refreshAiStatus();
    };
    window.addEventListener(
      'scrum-linx:settings-updated',
      handleSettingsUpdated
    );
    return () => {
      window.removeEventListener(
        'scrum-linx:settings-updated',
        handleSettingsUpdated
      );
    };
  }, [refreshAiStatus]);

  const fullWidth =
    pathname.startsWith('/kanban') || pathname.startsWith('/schedule');

  const activeNav = pathname.startsWith('/projects/') &&
    !pathname.startsWith('/projects/new')
    ? 'PO Grill-Me'
    : NAV_ITEMS.find((item) => item.match(pathname))?.label ?? 'Workspace';

  const renderDesktopSidebar = () => {
    if (sidebarCollapsed) {
      return (
        <div className="flex h-full flex-col items-center justify-between px-2 py-4">
          <div className="flex w-full flex-col items-center gap-3">
            <button
              type="button"
              onClick={toggleDesktopSidebar}
              aria-label="Colapsar o abrir menú"
              aria-expanded={!sidebarCollapsed}
              title="Expandir menú SCRUM-LINX"
              className="brutal-btn brutal-btn-primary flex h-11 w-11 items-center justify-center p-0"
            >
              <Menu className="h-5 w-5" strokeWidth={2.5} />
            </button>

            <Link
              href="/"
              title="SCRUM-LINX · Inicio"
              aria-label="SCRUM-LINX Inicio"
              className="brutal-badge bg-[#0D0D0D] px-2 py-1 text-[10px] text-[#FFE500]"
            >
              SL
            </Link>

            <nav
              aria-label="Navegación principal"
              className="mt-2 flex w-full flex-col items-center gap-2.5"
            >
              {NAV_ITEMS.map((item) => {
                const Icon = item.icon;
                const active = item.match(pathname);
                return (
                  <Link
                    key={item.href}
                    href={item.href}
                    title={item.label}
                    aria-label={item.label}
                    className={`brutal-btn flex h-11 w-11 items-center justify-center p-0 ${
                      active
                        ? 'bg-[var(--accent-cyan)] text-[#0D0D0D]'
                        : 'bg-[var(--bg-surface)] text-[var(--text-primary)] hover:bg-[var(--bg-surface-muted)]'
                    }`}
                  >
                    <Icon className="h-5 w-5 shrink-0" strokeWidth={2.5} />
                  </Link>
                );
              })}
            </nav>
          </div>

          <div className="flex flex-col items-center gap-2">
            <Link
              href="/settings"
              title={`IA: ${aiStatus.largeModel}`}
              aria-label="Estado IA"
              className={`brutal-btn flex h-10 w-10 items-center justify-center p-0 ${
                aiStatus.online
                  ? 'bg-[var(--accent-lime)] text-[#0D0D0D]'
                  : 'bg-[var(--accent-coral)] text-[#0D0D0D]'
              }`}
            >
              <Cpu className="h-4 w-4" strokeWidth={2.5} />
            </Link>
          </div>
        </div>
      );
    }

    return (
      <div className="flex h-full flex-col justify-between p-4">
        <div>
          <div className="brutal-card mb-6 bg-[var(--accent-yellow)] p-3.5 text-[#0D0D0D]">
            <div className="flex items-center justify-between gap-2">
              <Link
                href="/"
                className="font-mono text-lg font-extrabold tracking-tight hover:underline"
              >
                SCRUM-LINX
              </Link>
              <button
                type="button"
                onClick={toggleDesktopSidebar}
                aria-label="Colapsar o abrir menú"
                aria-expanded={!sidebarCollapsed}
                title="Colapsar menú a barra de iconos"
                className="brutal-btn bg-[#FFFFFF] px-2 py-1.5 text-[#0D0D0D]"
              >
                <Menu className="h-4 w-4" strokeWidth={2.5} />
              </button>
            </div>
            <div className="mt-2 flex items-center justify-between gap-2">
              <span className="font-mono text-[11px] font-bold text-[#0D0D0D]/85">
                Agile OS · Dual-Tier IA
              </span>
              <span className="brutal-badge bg-[#0D0D0D] text-[#FFE500]">
                LOCAL-FIRST
              </span>
            </div>
          </div>

          <nav aria-label="Navegación principal" className="space-y-2.5">
            {NAV_ITEMS.map((item) => {
              const Icon = item.icon;
              const active = item.match(pathname);
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  className={`brutal-btn w-full justify-start px-3.5 py-2.5 text-sm ${
                    active
                      ? 'bg-[var(--accent-cyan)] text-[#0D0D0D]'
                      : 'bg-[var(--bg-surface)] text-[var(--text-primary)] hover:bg-[var(--bg-surface-muted)]'
                  }`}
                >
                  <Icon className="h-4 w-4 shrink-0" strokeWidth={2.5} />
                  <span>{item.label}</span>
                </Link>
              );
            })}
          </nav>
        </div>

        <div className="mt-6 space-y-3">
          <div className="brutal-card-muted p-3 text-xs">
            <div className="flex items-center gap-2 font-mono font-bold uppercase">
              <Cpu className="h-4 w-4 shrink-0" />
              <span>Motor IA Dual-Tier</span>
            </div>
            <p className="mt-1.5 break-all font-mono text-[11px] brutal-text-muted">
              Large:{' '}
              <strong className="text-[var(--text-primary)]">
                {aiStatus.largeModel}
              </strong>
            </p>
            <p className="mt-0.5 break-all font-mono text-[11px] brutal-text-muted">
              Fast:{' '}
              <strong className="text-[var(--text-primary)]">
                {aiStatus.fastModelEnabled && aiStatus.fastModel
                  ? aiStatus.fastModel
                  : 'Fast ML <5ms'}
              </strong>
            </p>
          </div>

          <p className="px-1 font-mono text-[11px] brutal-text-muted">
            SQLite local · Podman rootless ready
          </p>
        </div>
      </div>
    );
  };

  return (
    <div className="min-h-screen lg:flex">
      {/* Desktop fixed collapsible sidebar */}
      <aside
        className={`hidden lg:fixed lg:inset-y-0 lg:left-0 lg:z-30 lg:block lg:border-r-[3px] lg:border-[var(--border-color)] lg:bg-[var(--bg-surface-muted)] ${
          sidebarCollapsed ? 'lg:w-20' : 'lg:w-72'
        }`}
      >
        {renderDesktopSidebar()}
      </aside>

      {/* Mobile drawer */}
      {mobileOpen && (
        <div className="fixed inset-0 z-50 lg:hidden">
          <div
            className="fixed inset-0 bg-black/60"
            onClick={() => setMobileOpen(false)}
            aria-hidden="true"
          />
          <aside
            id="app-shell-mobile-nav"
            className="relative z-10 flex h-full w-72 max-w-[85vw] flex-col justify-between overflow-y-auto border-r-[3px] border-[var(--border-color)] bg-[var(--bg-surface-muted)] p-4"
          >
            <div>
              <div className="brutal-card mb-5 bg-[var(--accent-yellow)] p-3.5 text-[#0D0D0D]">
                <div className="flex items-center justify-between gap-2">
                  <Link
                    href="/"
                    onClick={() => setMobileOpen(false)}
                    className="font-mono text-lg font-extrabold tracking-tight"
                  >
                    SCRUM-LINX
                  </Link>
                  <button
                    type="button"
                    onClick={() => setMobileOpen(false)}
                    className="brutal-btn bg-[#FFFFFF] px-2 py-1.5 text-xs text-[#0D0D0D]"
                    aria-label="Cerrar menú"
                  >
                    <X className="h-4 w-4" />
                  </button>
                </div>
                <p className="mt-1 font-mono text-[11px] font-bold">
                  Agile OS · Dual-Tier IA · MCP
                </p>
              </div>

              <nav aria-label="Navegación móvil" className="space-y-2">
                {NAV_ITEMS.map((item) => {
                  const Icon = item.icon;
                  const active = item.match(pathname);
                  return (
                    <Link
                      key={item.href}
                      href={item.href}
                      onClick={() => setMobileOpen(false)}
                      className={`brutal-btn w-full justify-start px-3.5 py-2.5 text-sm ${
                        active
                          ? 'bg-[var(--accent-cyan)] text-[#0D0D0D]'
                          : 'bg-[var(--bg-surface)] text-[var(--text-primary)]'
                      }`}
                    >
                      <Icon className="h-4 w-4 shrink-0" strokeWidth={2.5} />
                      <span>{item.label}</span>
                    </Link>
                  );
                })}
              </nav>
            </div>

            <div className="mt-5 brutal-card-muted p-3 text-xs">
              <p className="font-mono font-bold uppercase">Motor IA</p>
              <p className="mt-1 break-all font-mono text-[11px] brutal-text-muted">
                {aiStatus.largeModel}
              </p>
            </div>
          </aside>
        </div>
      )}

      {/* Main area */}
      <div
        className={`flex min-h-screen flex-1 flex-col ${
          sidebarCollapsed ? 'lg:pl-20' : 'lg:pl-72'
        } ${chatOpen ? 'xl:pr-[400px]' : ''}`}
      >
        <header className="sticky top-0 z-20 border-b-[3px] border-[var(--border-color)] bg-[var(--bg-surface)] px-4 py-3 sm:px-6">
          <div
            className={`mx-auto flex flex-wrap items-center justify-between gap-3 ${
              fullWidth ? 'max-w-none' : 'max-w-7xl'
            }`}
          >
            <div className="flex items-center gap-2.5 sm:gap-3">
              {/* Mobile 3-lines menu button + brand */}
              <button
                type="button"
                onClick={() => setMobileOpen((v) => !v)}
                className="brutal-btn brutal-btn-primary px-2.5 py-2 lg:hidden"
                aria-label="Colapsar o abrir menú"
                aria-expanded={mobileOpen}
                aria-controls="app-shell-mobile-nav"
              >
                <Menu className="h-5 w-5" strokeWidth={2.5} />
              </button>

              <div>
                <p className="font-mono text-[11px] font-bold uppercase tracking-wider brutal-text-muted">
                  SCRUM-LINX / {activeNav}
                </p>
                <h2 className="text-base font-extrabold leading-tight sm:text-lg">
                  {activeNav}
                </h2>
                <Breadcrumbs
                  className="mt-1"
                  items={[
                    { label: 'SCRUM-LINX', href: '/' },
                    { label: activeNav },
                  ]}
                />
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <Link
                href="/settings"
                title="Ir a configuración de IA local"
                className={`brutal-badge px-2.5 py-1.5 transition-transform hover:-translate-y-0.5 ${
                  aiStatus.loading
                    ? 'bg-[var(--accent-yellow)] text-[#0D0D0D]'
                    : aiStatus.online
                      ? 'bg-[var(--accent-lime)] text-[#0D0D0D]'
                      : 'bg-[var(--accent-coral)] text-[#0D0D0D]'
                }`}
              >
                <span
                  className={`inline-block h-2.5 w-2.5 border border-[#0D0D0D] ${
                    aiStatus.online ? 'bg-[#0D0D0D]' : 'bg-white'
                  }`}
                />
                {aiStatus.loading ? (
                  <span>IA COMPROBANDO...</span>
                ) : aiStatus.online ? (
                  <span className="max-w-[140px] truncate sm:max-w-none">
                    IA ONLINE · {aiStatus.largeModel}
                  </span>
                ) : (
                  <span>IA OFFLINE · {aiStatus.provider.toUpperCase()}</span>
                )}
              </Link>

              <button
                type="button"
                onClick={() => setChatDrawerOpen(!chatOpen)}
                aria-label="Abrir o colapsar Chat PO/SM"
                className={`hidden md:inline-flex brutal-btn px-3 py-1.5 font-mono text-xs uppercase ${
                  chatOpen
                    ? 'bg-[var(--accent-yellow)] text-[#0D0D0D]'
                    : 'brutal-btn-cyan'
                }`}
              >
                <MessageSquare className="h-4 w-4" strokeWidth={2.5} />
                <span>Chat PO/SM</span>
              </button>

              <button
                type="button"
                onClick={toggleTheme}
                aria-label="Cambiar entre tema claro y oscuro"
                className="brutal-btn brutal-btn-secondary px-3 py-1.5 font-mono text-xs uppercase"
              >
                <BlurIconSwap
                  active={mounted && theme === 'dark'}
                  on={Moon}
                  off={Sun}
                  size={16}
                />
                <span className="hidden sm:inline">
                  {mounted && theme === 'dark' ? 'Oscuro' : 'Claro'}
                </span>
              </button>
            </div>
          </div>
        </header>

        <main
          className={`mx-auto w-full flex-1 px-4 py-6 pb-20 sm:px-6 ${
            fullWidth ? 'max-w-none lg:px-5' : 'max-w-7xl lg:px-8'
          }`}
        >
          {children}
        </main>
      </div>

      {/* Floating Chatbot Open Button when collapsed */}
      {!chatOpen && (
        <button
          type="button"
          onClick={() => setChatDrawerOpen(true)}
          aria-label="Abrir Chat PO/SM"
          className="md:hidden brutal-btn brutal-btn-primary fixed bottom-4 right-4 z-40 px-4 py-3 font-mono text-xs uppercase"
        >
          <Bot className="h-5 w-5" strokeWidth={2.5} />
          <span>Chat PO/SM</span>
        </button>
      )}

      <GlobalChatbotDrawer
        open={chatOpen}
        onClose={() => setChatDrawerOpen(false)}
      />
    </div>
  );
}
