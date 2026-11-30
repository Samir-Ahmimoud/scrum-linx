'use client';

import {
  CheckCircle2,
  Cpu,
  Flame,
  History,
  Loader2,
  Pause,
  Play,
  RefreshCw,
  RotateCcw,
  Send,
  Timer,
  WifiOff,
  XCircle,
} from 'lucide-react';
import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type FormEvent,
} from 'react';
import { RollingNumber } from '@/components/RollingNumber';
import { BlurIconSwap } from '@/components/BlurIconSwap';
import { BrutalSkeleton } from '@/components/BrutalSkeleton';
import { BrutalTooltip } from '@/components/BrutalTooltip';
import { useToast } from '@/components/ToastProvider';
import {
  clampTimeboxSeconds,
  createTimeboxState,
  elapsedSecondsAt,
  pauseTimebox,
  resetTimebox,
  startTimebox,
  type TimeboxState,
} from '@/lib/ui/timebox-clock';
import type {
  DailyCheckin,
  DailyProposedAction,
  ProjectWithCounts,
  ScheduleCapacitySummary,
  WipSummary,
} from '@/types/scrum';

const TIMEBOX_LIMIT_SECONDS = 15 * 60; // 15:00

function formatTimerClock(elapsedSeconds: number): {
  text: string;
  mins: number;
  secs: number;
  overtime: boolean;
} {
  const diff = TIMEBOX_LIMIT_SECONDS - elapsedSeconds;
  const overtime = diff < 0;
  const abs = Math.abs(diff);
  const mins = Math.floor(abs / 60);
  const secs = abs % 60;
  const formatted = `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
  return {
    text: overtime ? `+${formatted}` : formatted,
    mins,
    secs,
    overtime,
  };
}

const ACTION_TYPE_LABEL: Record<DailyProposedAction['type'], string> = {
  move_task: 'MOVER TAREA',
  create_task: 'CREAR TAREA',
  reprioritize: 'REPRIORIZAR',
  split_task: 'DIVIDIR TAREA',
};

export default function DailyPage() {
  const { showToast } = useToast();

  const [loading, setLoading] = useState(true);
  const [projects, setProjects] = useState<ProjectWithCounts[]>([]);
  const [checkins, setCheckins] = useState<DailyCheckin[]>([]);
  const [wipSummary, setWipSummary] = useState<WipSummary | null>(null);
  const [capacitySummary, setCapacitySummary] =
    useState<ScheduleCapacitySummary | null>(null);

  // Timebox 15:00 Timer
  const [timebox, setTimebox] = useState<TimeboxState>(createTimeboxState);
  const [nowMs, setNowMs] = useState(() => Date.now());
  const timeboxRef = useRef<TimeboxState>(timebox);

  const commitTimebox = useCallback((next: TimeboxState) => {
    timeboxRef.current = next;
    setTimebox(next);
  }, []);

  // Check-in Form
  const [projectId, setProjectId] = useState<string>('');
  const [didYesterday, setDidYesterday] = useState('');
  const [doingToday, setDoingToday] = useState('');
  const [blockers, setBlockers] = useState('');
  const [energyLevel, setEnergyLevel] = useState<number>(4);

  const [submitting, setSubmitting] = useState(false);
  const [offlineRetryReady, setOfflineRetryReady] = useState(false);
  const [activeCheckinId, setActiveCheckinId] = useState<string | null>(null);
  const [applyingActionId, setApplyingActionId] = useState<string | null>(null);

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const [dailiesRes, projRes] = await Promise.all([
        fetch('/api/dailies', { cache: 'no-store' }),
        fetch('/api/projects', { cache: 'no-store' }),
      ]);
      if (dailiesRes.ok) {
        const data = (await dailiesRes.json()) as {
          checkins?: DailyCheckin[];
          wipSummary?: WipSummary;
          capacitySummary?: ScheduleCapacitySummary;
        };
        const list = data.checkins ?? [];
        setCheckins(list);
        if (list.length > 0) {
          setActiveCheckinId((prev) => prev ?? list[0].id);
        }
        if (data.wipSummary) setWipSummary(data.wipSummary);
        if (data.capacitySummary) setCapacitySummary(data.capacitySummary);
      }
      if (projRes.ok) {
        const projData = (await projRes.json()) as {
          projects?: ProjectWithCounts[];
        };
        setProjects(projData.projects ?? []);
      }
    } catch {
      showToast({
        type: 'error',
        title: 'Error de red al cargar Daily SM',
      });
    } finally {
      setLoading(false);
    }
  }, [showToast]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  useEffect(() => {
    if (!timebox.running) return;
    const interval = setInterval(() => {
      setNowMs(Date.now());
    }, 1000);
    return () => clearInterval(interval);
  }, [timebox.running]);

  const submitDaily = async (useFallback: boolean) => {
    if (!didYesterday.trim() && !doingToday.trim() && !blockers.trim()) {
      showToast({
        type: 'warning',
        title: 'Completa tu check-in',
        message: 'Escribe al menos qué hiciste ayer o qué harás hoy.',
      });
      return;
    }

    setSubmitting(true);
    setOfflineRetryReady(false);
    const submitNowMs = Date.now();
    const pausedTimebox = pauseTimebox(timeboxRef.current, submitNowMs);
    commitTimebox(pausedTimebox);
    setNowMs(submitNowMs);

    try {
      const res = await fetch('/api/dailies', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          projectId: projectId || null,
          didYesterday: didYesterday.trim(),
          doingToday: doingToday.trim(),
          blockers: blockers.trim(),
          energyLevel,
          timeboxSeconds: clampTimeboxSeconds(
            elapsedSecondsAt(pausedTimebox, submitNowMs)
          ),
          timeboxMeasured: pausedTimebox.started,
          useFallback,
        }),
      });
      const data = (await res.json()) as {
        checkin?: DailyCheckin;
        wipSummary?: WipSummary;
        capacitySummary?: ScheduleCapacitySummary;
        error?: string;
        code?: string;
      };

      if (res.status === 503 || data.code === 'AI_OFFLINE') {
        setOfflineRetryReady(true);
        showToast({
          type: 'warning',
          title: 'IA local offline (503)',
          message:
            data.error ??
            'Puedes usar el análisis SM offline para generar acciones al instante.',
        });
        return;
      }

      if (!res.ok || !data.checkin) {
        showToast({
          type: 'error',
          title: 'No se pudo enviar el Daily',
          message: data.error,
        });
        return;
      }

      setCheckins((prev) => [data.checkin!, ...prev]);
      setActiveCheckinId(data.checkin.id);
      if (data.wipSummary) setWipSummary(data.wipSummary);
      if (data.capacitySummary) setCapacitySummary(data.capacitySummary);
      setDidYesterday('');
      setDoingToday('');
      setBlockers('');
      commitTimebox(resetTimebox());
      setNowMs(Date.now());
      showToast({
        type: 'success',
        title: 'Daily procesado por el Scrum Master',
        message: `${data.checkin.proposedActions.length} acciones propuestas listas para revisar.`,
      });
    } catch {
      showToast({
        type: 'error',
        title: 'Error de red al enviar el Daily',
      });
    } finally {
      setSubmitting(false);
    }
  };

  const handleSubmitForm = (event: FormEvent) => {
    event.preventDefault();
    void submitDaily(false);
  };

  const handleActionDecision = async (
    checkinId: string,
    action: DailyProposedAction,
    decision: 'apply' | 'discard'
  ) => {
    setApplyingActionId(action.id);
    try {
      const res = await fetch(`/api/dailies/${checkinId}/apply`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          actionId: action.id,
          decision,
        }),
      });
      const data = (await res.json()) as {
        checkin?: DailyCheckin;
        wipSummary?: WipSummary;
        error?: string;
        code?: string;
      };

      if (!res.ok || !data.checkin) {
        showToast({
          type: 'error',
          title:
            res.status === 409 || data.code === 'WIP_LIMIT_REACHED'
              ? 'Acción bloqueada por WIP estricto'
              : 'No se pudo procesar la acción',
          message: data.error,
        });
        return;
      }

      setCheckins((prev) =>
        prev.map((c) => (c.id === checkinId ? data.checkin! : c))
      );
      if (data.wipSummary) {
        setWipSummary(data.wipSummary);
      }

      showToast({
        type: decision === 'apply' ? 'success' : 'info',
        title:
          decision === 'apply'
            ? `Acción aplicada: ${action.title}`
            : `Acción descartada: ${action.title}`,
      });
    } catch {
      showToast({
        type: 'error',
        title: 'Error de red al aplicar acción del Daily',
      });
    } finally {
      setApplyingActionId(null);
    }
  };

  const clock = formatTimerClock(elapsedSecondsAt(timebox, nowMs));
  const timerLabel = clock.overtime
    ? `Timebox excedido por ${clock.mins} minutos y ${clock.secs} segundos`
    : `Tiempo restante del timebox: ${clock.mins} minutos y ${clock.secs} segundos`;
  const activeCheckin =
    checkins.find((c) => c.id === activeCheckinId) ?? checkins[0] ?? null;

  if (loading) {
    return (
      <div role="status" className="space-y-6">
        <span className="sr-only">Cargando Daily Standup SM...</span>
        <div className="grid gap-4 lg:grid-cols-[1.4fr_1fr]">
          <BrutalSkeleton variant="card" className="min-h-[220px]" />
          <BrutalSkeleton variant="card" className="min-h-[220px]" />
        </div>
        <div className="grid gap-6 lg:grid-cols-2">
          <BrutalSkeleton variant="card" className="min-h-[420px]" />
          <BrutalSkeleton variant="card" className="min-h-[420px]" />
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Header + Timebox 15:00 */}
      <section className="grid gap-4 lg:grid-cols-[1.4fr_1fr]">
        <div className="brutal-card-lg bg-[var(--accent-cyan)] p-5 text-[#0D0D0D] sm:p-6">
          <span className="brutal-badge bg-[#0D0D0D] text-[#00E5FF]">
            US-09 · US-10 · US-11 · DAILY STANDUP SCRUM MASTER
          </span>
          <h1 className="mt-2 text-2xl font-extrabold sm:text-3xl">
            Daily Standup y Coaching SM
          </h1>
          <p className="mt-1 text-sm font-medium text-[#0D0D0D]/90">
            Check-in ágil en 15 minutos. El Scrum Master analiza tu energía,
            bloques vitales y límite WIP estricto para proponerte acciones
            aprobables en 1 clic.
          </p>

          <div className="mt-4 flex flex-wrap gap-2">
            {wipSummary && (
              <BrutalTooltip
                label="Límite WIP estricto: tareas en progreso frente al máximo permitido"
                focusable
              >
                <span
                  className={`brutal-badge text-[#0D0D0D] ${
                    wipSummary.exceeded
                      ? 'bg-[var(--accent-coral)]'
                      : 'bg-[var(--accent-lime)]'
                  }`}
                >
                  <Flame className="h-3.5 w-3.5" />
                  WIP: {wipSummary.inProgressCount}/{wipSummary.wipLimit}
                </span>
              </BrutalTooltip>
            )}
            {capacitySummary && (
              <span className="brutal-badge bg-[#FFFFFF] text-[#0D0D0D]">
                Capacidad semanal:{' '}
                {Math.round(capacitySummary.totalWeeklyAvailableHours * 10) /
                  10}
                h netas
              </span>
            )}
          </div>
        </div>

        {/* Timebox 15:00 Clock */}
        <div
          className={`brutal-card-lg flex flex-col justify-between p-5 ${
            clock.overtime
              ? 'bg-[var(--accent-coral)] text-[#0D0D0D]'
              : 'bg-[var(--accent-yellow)] text-[#0D0D0D]'
          }`}
        >
          <div className="flex items-center justify-between">
            <span className="inline-flex items-center gap-1.5 font-mono text-xs font-extrabold uppercase">
              <Timer className="h-4 w-4" />
              <span>Cronómetro Timebox 15:00</span>
            </span>
            <span className="brutal-badge bg-[#0D0D0D] text-[#FFE500]">
              {clock.overtime
                ? 'EXCEDIDO'
                : timebox.running
                  ? 'EN CURSO'
                  : 'PAUSADO'}
            </span>
          </div>

          <div
            role="timer"
            aria-label={timerLabel}
            className="my-3 flex items-baseline gap-1 font-mono text-4xl font-extrabold tracking-tight sm:text-5xl"
          >
            <span aria-hidden="true" className="inline-flex items-baseline gap-1">
              {clock.overtime ? <span>+</span> : null}
              <RollingNumber value={clock.mins} minDigits={2} />
              <span>:</span>
              <RollingNumber value={clock.secs} minDigits={2} />
            </span>
          </div>

          {clock.overtime && (
            <p className="mb-2 text-xs font-extrabold">
              Has superado el timebox recomendado de 15 minutos. Cierra el
              check-in y pasa a ejecución.
            </p>
          )}

          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => {
                const nextNowMs = Date.now();
                setNowMs(nextNowMs);
                commitTimebox(
                  timeboxRef.current.running
                    ? pauseTimebox(timeboxRef.current, nextNowMs)
                    : startTimebox(timeboxRef.current, nextNowMs)
                );
              }}
              aria-pressed={timebox.running}
              className="brutal-btn bg-[#FFFFFF] px-3.5 py-2 text-xs text-[#0D0D0D]"
            >
              <BlurIconSwap
                active={timebox.running}
                on={Pause}
                off={Play}
                size={16}
              />
              <span>{timebox.running ? 'Pausa' : 'Play'}</span>
            </button>
            <button
              type="button"
              onClick={() => {
                commitTimebox(resetTimebox());
                setNowMs(Date.now());
              }}
              className="brutal-btn bg-[#0D0D0D] px-3.5 py-2 text-xs text-[#FFE500]"
            >
              <RotateCcw className="h-4 w-4" />
              <span>Reset</span>
            </button>
          </div>
          <p className="mt-2 font-mono text-[10px] font-bold">
            {timebox.started
              ? 'Cronómetro iniciado: este daily registra timebox medido.'
              : 'Cronómetro sin iniciar: se registra 0 s sin medición.'}{' '}
            Los dailies anteriores a la migración muestran timebox desconocido.
          </p>
        </div>
      </section>

      {/* Check-in Form + Active SM Analysis */}
      <div className="grid gap-6 lg:grid-cols-2">
        {/* Guided Check-in Form */}
        <section className="brutal-card p-5 space-y-4">
          <h2 className="text-xl font-extrabold">1. Check-in Guiado</h2>

          {offlineRetryReady && (
            <div
              role="alert"
              className="border-[3px] border-[var(--border-color)] bg-[var(--accent-coral)] p-4 text-[#0D0D0D] space-y-3"
            >
              <div className="flex items-start gap-2.5">
                <WifiOff className="mt-0.5 h-5 w-5 shrink-0" />
                <div>
                  <p className="font-mono text-xs font-extrabold uppercase">
                    IA LOCAL OFFLINE (HTTP 503)
                  </p>
                  <p className="text-xs font-bold">
                    Ollama/LM Studio no respondió. Puedes generar el resumen y
                    acciones con el motor determinista SM offline.
                  </p>
                </div>
              </div>
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  disabled={submitting}
                  onClick={() => void submitDaily(false)}
                  className="brutal-btn bg-[#FFFFFF] px-3 py-1.5 text-xs text-[#0D0D0D]"
                >
                  <RefreshCw className="h-3.5 w-3.5" />
                  <span>Reintentar IA</span>
                </button>
                <button
                  type="button"
                  disabled={submitting}
                  onClick={() => void submitDaily(true)}
                  className="brutal-btn bg-[#FFE500] px-3 py-1.5 text-xs text-[#0D0D0D]"
                >
                  <Cpu className="h-3.5 w-3.5" />
                  <span>Usar análisis SM offline</span>
                </button>
              </div>
            </div>
          )}

          <form onSubmit={handleSubmitForm} className="space-y-4">
            <div>
              <label
                htmlFor="daily-project"
                className="mb-1 block font-mono text-xs font-bold uppercase"
              >
                Proyecto (opcional)
              </label>
              <select
                id="daily-project"
                value={projectId}
                onChange={(e) => setProjectId(e.target.value)}
                className="brutal-input py-2 text-sm font-semibold"
              >
                <option value="">Todos los proyectos activos</option>
                {projects.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name} (WIP {p.inProgressCount}/{p.wipLimit})
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label
                htmlFor="daily-yesterday"
                className="mb-1 block font-mono text-xs font-bold uppercase"
              >
                ¿Qué hiciste desde ayer?
              </label>
              <textarea
                id="daily-yesterday"
                rows={2}
                value={didYesterday}
                onChange={(e) => setDidYesterday(e.target.value)}
                placeholder="Ej. Cerré la migración SQLite y probé los endpoints de horarios..."
                className="brutal-input text-sm"
              />
            </div>

            <div>
              <label
                htmlFor="daily-today"
                className="mb-1 block font-mono text-xs font-bold uppercase"
              >
                ¿Qué harás hoy?
              </label>
              <textarea
                id="daily-today"
                rows={2}
                value={doingToday}
                onChange={(e) => setDoingToday(e.target.value)}
                placeholder="Ej. Terminar la vista Kanban multi-nivel y validar WIP..."
                className="brutal-input text-sm"
              />
            </div>

            <div>
              <label
                htmlFor="daily-blockers"
                className="mb-1 block font-mono text-xs font-bold uppercase"
              >
                ¿Bloqueos o impedimentos?
              </label>
              <textarea
                id="daily-blockers"
                rows={2}
                value={blockers}
                onChange={(e) => setBlockers(e.target.value)}
                placeholder="Ej. Sin bloqueos / Esperando revisión técnica / Poca energía hoy..."
                className="brutal-input text-sm"
              />
            </div>

            <div>
              <span className="mb-1.5 block font-mono text-xs font-bold uppercase">
                Nivel de energía hoy (1–5): {energyLevel}/5
              </span>
              <div className="grid grid-cols-5 gap-2">
                {[1, 2, 3, 4, 5].map((lvl) => (
                  <button
                    key={lvl}
                    type="button"
                    onClick={() => setEnergyLevel(lvl)}
                    aria-pressed={energyLevel === lvl}
                    aria-label={`Nivel de energía ${lvl} de 5`}
                    className={`brutal-btn py-2 font-mono text-sm ${
                      energyLevel === lvl
                        ? 'bg-[var(--accent-yellow)] text-[#0D0D0D]'
                        : 'brutal-btn-secondary'
                    }`}
                  >
                    {lvl}
                  </button>
                ))}
              </div>
            </div>

            <button
              type="submit"
              disabled={submitting}
              className="brutal-btn brutal-btn-primary w-full py-3 text-sm"
            >
              {submitting ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  <span>Consultando al Scrum Master...</span>
                </>
              ) : (
                <>
                  <Send className="h-4 w-4" />
                  <span>Enviar Daily al Scrum Master →</span>
                </>
              )}
            </button>
          </form>
        </section>

        {/* Active SM Summary & Proposed Actions */}
        <section className="brutal-card p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-xl font-extrabold">
              2. Resumen SM y Acciones Propuestas
            </h2>
            {activeCheckin && (
              <span
                className={`brutal-badge text-[#0D0D0D] ${
                  activeCheckin.source === 'ai'
                    ? 'bg-[var(--accent-lime)]'
                    : 'bg-[var(--accent-yellow)]'
                }`}
              >
                {activeCheckin.source === 'ai' ? 'IA LOCAL' : 'SM OFFLINE'} ·{' '}
                {activeCheckin.dateIso} ·{' '}
                {activeCheckin.timeboxMeasured === null
                  ? 'timebox desconocido'
                  : activeCheckin.timeboxMeasured
                    ? `timebox ${activeCheckin.timeboxSeconds}s medido`
                    : 'timebox 0s sin medición'}
              </span>
            )}
          </div>

          {!activeCheckin ? (
            <div className="border-2 border-dashed border-[var(--border-color)] bg-[var(--bg-surface-muted)] p-6 text-center text-sm brutal-text-muted">
              Envía tu primer check-in para recibir coaching del Scrum Master y
              acciones ejecutables sobre tu tablero.
            </div>
          ) : (
            <div className="space-y-4">
              <div className="border-[3px] border-[var(--border-color)] bg-[var(--bg-surface-muted)] p-4">
                <p className="font-mono text-[11px] font-bold uppercase brutal-text-muted">
                  Diagnóstico del Scrum Master · Energía{' '}
                  {activeCheckin.energyLevel}/5
                </p>
                <p className="mt-1.5 text-sm font-semibold leading-relaxed">
                  {activeCheckin.smSummary}
                </p>
              </div>

              <div className="space-y-3">
                <p className="font-mono text-xs font-extrabold uppercase">
                  Acciones Propuestas ({activeCheckin.proposedActions.length})
                </p>

                {activeCheckin.proposedActions.length === 0 ? (
                  <p className="text-xs brutal-text-muted">
                    El Scrum Master no propuso cambios adicionales en este
                    check-in.
                  </p>
                ) : (
                  activeCheckin.proposedActions.map((action) => {
                    const isPending = action.status === 'pending';
                    const isApplied = action.status === 'applied';
                    const busy = applyingActionId === action.id;

                    return (
                      <div
                        key={action.id}
                        className={`border-[3px] border-[var(--border-color)] p-3.5 space-y-2.5 ${
                          isApplied
                            ? 'bg-[var(--accent-lime)]/25'
                            : action.status === 'discarded'
                              ? 'bg-[var(--bg-surface-muted)] opacity-70'
                              : 'bg-[var(--bg-surface)]'
                        }`}
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span className="brutal-badge bg-[#0D0D0D] text-[#FFE500]">
                            {ACTION_TYPE_LABEL[action.type]}
                          </span>
                          <span
                            className={`brutal-badge text-[#0D0D0D] ${
                              isApplied
                                ? 'bg-[var(--accent-lime)]'
                                : action.status === 'discarded'
                                  ? 'bg-[#E2E8F0]'
                                  : 'bg-[var(--accent-yellow)]'
                            }`}
                          >
                            {isApplied
                              ? 'APLICADA'
                              : action.status === 'discarded'
                                ? 'DESCARTADA'
                                : 'PENDIENTE'}
                          </span>
                        </div>

                        <p className="text-sm font-extrabold">{action.title}</p>
                        <p className="text-xs brutal-text-muted">
                          {action.rationale}
                        </p>

                        {isPending && (
                          <div className="flex flex-wrap gap-2 pt-1">
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() =>
                                void handleActionDecision(
                                  activeCheckin.id,
                                  action,
                                  'apply'
                                )
                              }
                              className="brutal-btn brutal-btn-lime px-3 py-1.5 text-xs"
                            >
                              {busy ? (
                                <Loader2 className="h-3.5 w-3.5 animate-spin" />
                              ) : (
                                <CheckCircle2 className="h-3.5 w-3.5" />
                              )}
                              <span>Aprobar y aplicar</span>
                            </button>
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() =>
                                void handleActionDecision(
                                  activeCheckin.id,
                                  action,
                                  'discard'
                                )
                              }
                              className="brutal-btn brutal-btn-secondary px-3 py-1.5 text-xs"
                            >
                              <XCircle className="h-3.5 w-3.5" />
                              <span>Descartar</span>
                            </button>
                          </div>
                        )}
                      </div>
                    );
                  })
                )}
              </div>
            </div>
          )}
        </section>
      </div>

      {/* Recent History */}
      <section className="brutal-card p-5 space-y-3">
        <div className="flex items-center gap-2">
          <History className="h-5 w-5" />
          <h2 className="text-lg font-extrabold">
            Historial de Dailies Recientes ({checkins.length})
          </h2>
        </div>

        {checkins.length === 0 ? (
          <p className="text-xs brutal-text-muted">
            Todavía no hay check-ins registrados en SQLite.
          </p>
        ) : (
          <div className="grid gap-3 md:grid-cols-2 lg:grid-cols-3">
            {checkins.map((item) => {
              const selected = activeCheckin?.id === item.id;
              const pendingCount = item.proposedActions.filter(
                (a) => a.status === 'pending'
              ).length;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setActiveCheckinId(item.id)}
                  className={`brutal-card p-3.5 text-left transition-transform hover:-translate-y-0.5 ${
                    selected
                      ? 'bg-[var(--accent-yellow)] text-[#0D0D0D]'
                      : 'bg-[var(--bg-surface-muted)]'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="brutal-badge bg-[#0D0D0D] text-[#FFE500]">
                      {item.dateIso}
                    </span>
                    <span className="font-mono text-[11px] font-bold">
                      Energía {item.energyLevel}/5
                    </span>
                  </div>
                  <p className="mt-2 line-clamp-2 text-xs font-bold">
                    {item.smSummary}
                  </p>
                  <p className="mt-1.5 font-mono text-[10px] font-bold opacity-80">
                    {item.proposedActions.length} acciones ({pendingCount}{' '}
                    pendientes)
                  </p>
                  <p className="mt-1 font-mono text-[10px] font-bold opacity-80">
                    {item.timeboxMeasured === null
                      ? 'Timebox desconocido'
                      : item.timeboxMeasured
                        ? `Timebox ${item.timeboxSeconds}s medido`
                        : 'Timebox 0s sin medición'}
                  </p>
                </button>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
}
