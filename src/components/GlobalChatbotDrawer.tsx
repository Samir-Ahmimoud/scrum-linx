'use client';

import {
  ArrowUpRight,
  Bot,
  Loader2,
  Send,
  Sparkles,
  Trash2,
  X,
  Zap,
} from 'lucide-react';
import Link from 'next/link';
import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type FormEvent,
} from 'react';
import type {
  GlobalChatMessage,
  GlobalChatMode,
  GlobalChatResponse,
  ProjectWithCounts,
} from '@/types/scrum';
import { useToast } from './ToastProvider';

const QUICK_PROMPTS = [
  '¿Qué tareas tengo activas?',
  'Mis To-Dos pendientes',
  '¿Qué horario tengo hoy?',
  'Estado de mi WIP',
] as const;

interface GlobalChatbotDrawerProps {
  open: boolean;
  onClose: () => void;
}

export function GlobalChatbotDrawer({
  open,
  onClose,
}: GlobalChatbotDrawerProps) {
  const { showToast } = useToast();
  const scrollEndRef = useRef<HTMLDivElement | null>(null);

  const [projects, setProjects] = useState<ProjectWithCounts[]>([]);
  const [scopeProjectId, setScopeProjectId] = useState<string>('');
  const [mode, setMode] = useState<GlobalChatMode>('auto');
  const [messages, setMessages] = useState<GlobalChatMessage[]>([]);
  const [input, setInput] = useState('');
  const [loadingHistory, setLoadingHistory] = useState(false);
  const [sending, setSending] = useState(false);
  const [clearing, setClearing] = useState(false);

  const loadProjects = useCallback(async () => {
    try {
      const res = await fetch('/api/projects', { cache: 'no-store' });
      if (!res.ok) return;
      const data = (await res.json()) as { projects?: ProjectWithCounts[] };
      if (Array.isArray(data.projects)) {
        setProjects(data.projects);
      }
    } catch {
      // Non-blocking
    }
  }, []);

  const loadMessages = useCallback(async (projectScope: string) => {
    setLoadingHistory(true);
    try {
      const qs = new URLSearchParams();
      if (projectScope) qs.set('scopeProjectId', projectScope);
      const url = qs.toString() ? `/api/chat?${qs.toString()}` : '/api/chat';
      const res = await fetch(url, { cache: 'no-store' });
      if (!res.ok) return;
      const data = (await res.json()) as { messages?: GlobalChatMessage[] };
      setMessages(data.messages ?? []);
    } catch {
      // Non-blocking
    } finally {
      setLoadingHistory(false);
    }
  }, []);

  useEffect(() => {
    if (!open) return;
    void loadProjects();
    void loadMessages(scopeProjectId);
  }, [open, scopeProjectId, loadMessages, loadProjects]);

  useEffect(() => {
    if (!open) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [open, onClose]);

  useEffect(() => {
    if (open) {
      scrollEndRef.current?.scrollIntoView({ behavior: 'smooth' });
    }
  }, [messages, open]);

  const sendMessageText = async (rawText: string) => {
    const trimmed = rawText.trim();
    if (!trimmed || sending) return;

    setSending(true);
    setInput('');
    try {
      const res = await fetch('/api/chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          message: trimmed,
          scopeProjectId: scopeProjectId || null,
          mode,
        }),
      });
      const data = (await res.json()) as Partial<GlobalChatResponse> & {
        error?: string;
      };
      if (!res.ok || !data.userMessage || !data.assistantMessage) {
        showToast({
          type: 'error',
          title: 'Error en Chat PO/SM',
          message: data.error ?? 'No se pudo procesar tu consulta.',
        });
        setInput(trimmed);
        return;
      }

      setMessages((prev) => [
        ...prev,
        data.userMessage!,
        data.assistantMessage!,
      ]);
    } catch {
      showToast({
        type: 'error',
        title: 'Sin conexión local',
        message: 'Error de red al consultar /api/chat.',
      });
      setInput(trimmed);
    } finally {
      setSending(false);
    }
  };

  const handleSubmit = (event: FormEvent) => {
    event.preventDefault();
    void sendMessageText(input);
  };

  const handleClear = async () => {
    setClearing(true);
    try {
      const qs = new URLSearchParams();
      if (scopeProjectId) qs.set('scopeProjectId', scopeProjectId);
      const url = qs.toString() ? `/api/chat?${qs.toString()}` : '/api/chat';
      const res = await fetch(url, { method: 'DELETE' });
      if (!res.ok) {
        showToast({
          type: 'error',
          title: 'No se pudo limpiar el historial',
        });
        return;
      }
      setMessages([]);
      showToast({
        type: 'info',
        title: 'Conversación limpiada',
        message: scopeProjectId
          ? 'Se borró el historial de este proyecto.'
          : 'Se borró el historial global del chat.',
      });
    } catch {
      showToast({
        type: 'error',
        title: 'Error de red al limpiar el chat',
      });
    } finally {
      setClearing(false);
    }
  };

  if (!open) return null;

  return (
    <aside
      aria-label="Asistente Global PO/SM"
      className="fixed inset-y-0 right-0 z-50 flex w-full flex-col border-l-[3px] border-[var(--border-color)] bg-[var(--bg-surface)] shadow-[-6px_0px_0px_var(--shadow-color)] sm:w-[400px]"
    >
      {/* Header */}
      <div className="flex items-center justify-between gap-2 border-b-[3px] border-[var(--border-color)] bg-[var(--accent-yellow)] px-4 py-3 text-[#0D0D0D]">
        <div className="flex items-center gap-2">
          <Bot className="h-5 w-5 shrink-0" strokeWidth={2.5} />
          <div>
            <p className="font-mono text-sm font-extrabold uppercase">
              Chat PO / SM Global
            </p>
            <p className="font-mono text-[10px] font-bold">
              Fast ML &lt;5ms + SQLite + LLM Local
            </p>
          </div>
        </div>

        <div className="flex items-center gap-1.5">
          <button
            type="button"
            disabled={clearing || messages.length === 0}
            onClick={() => void handleClear()}
            title="Limpiar conversación"
            aria-label="Limpiar conversación"
            className="brutal-btn bg-[#FFFFFF] px-2 py-1.5 text-xs text-[#0D0D0D]"
          >
            <Trash2 className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            onClick={onClose}
            aria-label="Colapsar Chat PO/SM"
            className="brutal-btn bg-[#0D0D0D] px-2.5 py-1.5 text-xs text-[#FFE500]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      </div>

      {/* Scope + Mode */}
      <div className="grid gap-2 border-b-[3px] border-[var(--border-color)] bg-[var(--bg-surface-muted)] p-3">
        <div className="grid grid-cols-2 gap-2">
          <div>
            <label
              htmlFor="chat-scope-select"
              className="mb-1 block font-mono text-[10px] font-bold uppercase brutal-text-muted"
            >
              Alcance
            </label>
            <select
              id="chat-scope-select"
              value={scopeProjectId}
              onChange={(e) => setScopeProjectId(e.target.value)}
              className="brutal-input py-1.5 font-mono text-xs font-bold"
            >
              <option value="">Todos los proyectos</option>
              {projects.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label
              htmlFor="chat-mode-select"
              className="mb-1 block font-mono text-[10px] font-bold uppercase brutal-text-muted"
            >
              Modo Dual-Tier
            </label>
            <select
              id="chat-mode-select"
              value={mode}
              onChange={(e) => setMode(e.target.value as GlobalChatMode)}
              className="brutal-input py-1.5 font-mono text-xs font-bold"
            >
              <option value="auto">Auto Dual-Tier</option>
              <option value="fast">Rápido &lt;5ms</option>
              <option value="large">Modelo Grande</option>
            </select>
          </div>
        </div>

        {/* Quick Chips */}
        <div className="flex flex-wrap gap-1.5 pt-1">
          {QUICK_PROMPTS.map((prompt) => (
            <button
              key={prompt}
              type="button"
              disabled={sending}
              onClick={() => void sendMessageText(prompt)}
              className="brutal-btn brutal-btn-secondary px-2 py-1 text-[11px] font-bold"
            >
              {prompt}
            </button>
          ))}
        </div>
      </div>

      {/* Message list */}
      <div className="flex-1 space-y-3 overflow-y-auto p-3.5">
        {loadingHistory ? (
          <div className="flex items-center gap-2 font-mono text-xs font-bold brutal-text-muted">
            <Loader2 className="h-4 w-4 animate-spin" />
            <span>Cargando historial...</span>
          </div>
        ) : messages.length === 0 ? (
          <div className="brutal-card-muted p-4 text-xs leading-relaxed">
            <p className="font-mono font-bold uppercase">
              Pregunta cualquier cosa sobre tus sprints
            </p>
            <p className="mt-1 brutal-text-muted">
              Consulta tareas activas con su sub-columna exacta, To-Dos
              pendientes, estado WIP o bloques de horario de hoy en menos de 5
              milisegundos, o escala al Modelo Grande local.
            </p>
          </div>
        ) : (
          messages.map((msg) => {
            const isUser = msg.role === 'user';
            const tierBadge =
              msg.routeTier === 'fast_ml'
                ? {
                    label: `FAST ML · ${msg.metadata?.latencyMs ?? '<5'}ms`,
                    bg: 'bg-[var(--accent-lime)]',
                    icon: Zap,
                  }
                : msg.routeTier === 'large_llm'
                  ? {
                      label: 'LARGE LLM',
                      bg: 'bg-[var(--accent-violet)]',
                      icon: Sparkles,
                    }
                  : {
                      label: 'RESUMEN LOCAL',
                      bg: 'bg-[var(--accent-cyan)]',
                      icon: Bot,
                    };
            const TierIcon = tierBadge.icon;

            return (
              <div
                key={msg.id}
                className={`flex flex-col ${
                  isUser ? 'items-end' : 'items-start'
                }`}
              >
                <div
                  className={`max-w-[92%] border-2 border-[var(--border-color)] p-3 text-xs leading-relaxed ${
                    isUser
                      ? 'bg-[var(--accent-cyan)] text-[#0D0D0D] shadow-[3px_3px_0px_var(--shadow-color)]'
                      : 'bg-[var(--bg-surface-muted)] text-[var(--text-primary)] shadow-[3px_3px_0px_var(--shadow-color)]'
                  }`}
                >
                  {!isUser && (
                    <div className="mb-2 flex flex-wrap items-center gap-1.5">
                      <span
                        className={`brutal-badge text-[#0D0D0D] ${tierBadge.bg}`}
                      >
                        <TierIcon className="h-3 w-3" />
                        {tierBadge.label}
                      </span>
                      {msg.intent && (
                        <span className="brutal-badge bg-[var(--bg-surface)] text-[10px]">
                          {msg.intent}
                        </span>
                      )}
                    </div>
                  )}

                  <div className="whitespace-pre-wrap font-sans font-medium">
                    {msg.content}
                  </div>

                  {!isUser &&
                    msg.metadata?.links &&
                    msg.metadata.links.length > 0 && (
                      <div className="mt-2.5 flex flex-wrap gap-1.5 border-t-2 border-[var(--border-color)] pt-2">
                        {msg.metadata.links.map((link) => (
                          <Link
                            key={`${msg.id}-${link.href}-${link.label}`}
                            href={link.href}
                            className="brutal-btn bg-[var(--accent-yellow)] px-2 py-1 font-mono text-[10px] text-[#0D0D0D]"
                          >
                            <span>{link.label}</span>
                            <ArrowUpRight className="h-3 w-3" />
                          </Link>
                        ))}
                      </div>
                    )}
                </div>
              </div>
            );
          })
        )}
        <div ref={scrollEndRef} />
      </div>

      {/* Input form */}
      <form
        onSubmit={handleSubmit}
        className="border-t-[3px] border-[var(--border-color)] bg-[var(--bg-surface-muted)] p-3"
      >
        <div className="flex gap-2">
          <input
            type="text"
            value={input}
            onChange={(e) => setInput(e.target.value)}
            placeholder="Pregunta sobre WIP, tareas, horarios..."
            disabled={sending}
            className="brutal-input py-2 text-xs font-semibold"
          />
          <button
            type="submit"
            disabled={sending || !input.trim()}
            aria-label="Enviar consulta"
            className="brutal-btn brutal-btn-primary shrink-0 px-3 py-2 text-xs"
          >
            {sending ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <Send className="h-4 w-4" />
            )}
          </button>
        </div>
      </form>
    </aside>
  );
}
