'use client';

import {
  AlertTriangle,
  ArrowRight,
  Box,
  CalendarClock,
  CheckCircle2,
  Flame,
  FolderKanban,
  Kanban,
  Layers,
  ListTodo,
  Plug,
  Plus,
  RefreshCw,
  Sparkles,
  Timer,
  Unplug,
} from 'lucide-react';
import Link from 'next/link';
import { useCallback, useEffect, useState } from 'react';
import {
  CONTEXT_TAG_META,
  PRIORITY_META,
  PROJECT_STATUS_META,
} from '@/lib/ui/labels';
import type {
  McpConnector,
  ProjectWithCounts,
  WipSummary,
} from '@/types/scrum';
import { RollingNumber } from './RollingNumber';
import { BlurIconSwap } from './BlurIconSwap';
import { BrutalTooltip } from './BrutalTooltip';
import { useToast } from './ToastProvider';

interface DashboardClientProps {
  initialProjects: ProjectWithCounts[];
  initialWipSummary: WipSummary;
  initialConnectors: McpConnector[];
}

export function DashboardClient({
  initialProjects,
  initialWipSummary,
  initialConnectors,
}: DashboardClientProps) {
  const { showToast } = useToast();
  const [projects, setProjects] = useState<ProjectWithCounts[]>(initialProjects);
  const [wipSummary, setWipSummary] = useState<WipSummary>(initialWipSummary);
  const [connectors, setConnectors] = useState<McpConnector[]>(initialConnectors);
  const [refreshing, setRefreshing] = useState(false);

  const reloadDashboard = useCallback(async (notify = false) => {
    setRefreshing(true);
    try {
      const [projRes, tasksRes, mcpRes] = await Promise.all([
        fetch('/api/projects', { cache: 'no-store' }),
        fetch('/api/tasks', { cache: 'no-store' }),
        fetch('/api/mcp/connectors', { cache: 'no-store' }),
      ]);

      if (projRes.ok) {
        const projData = (await projRes.json()) as {
          projects?: ProjectWithCounts[];
        };
        if (Array.isArray(projData.projects)) {
          setProjects(projData.projects);
        }
      }
      if (tasksRes.ok) {
        const tasksData = (await tasksRes.json()) as { wipSummary?: WipSummary };
        if (tasksData.wipSummary) {
          setWipSummary(tasksData.wipSummary);
        }
      }
      if (mcpRes.ok) {
        const mcpData = (await mcpRes.json()) as { connectors?: McpConnector[] };
        if (Array.isArray(mcpData.connectors)) {
          setConnectors(mcpData.connectors);
        }
      }
      if (notify) {
        showToast({
          type: 'info',
          title: 'Dashboard actualizado',
        });
      }
    } catch {
      if (notify) {
        showToast({
          type: 'error',
          title: 'Error al actualizar el Dashboard',
        });
      }
    } finally {
      setRefreshing(false);
    }
  }, [showToast]);

  useEffect(() => {
    void reloadDashboard(false);
  }, [reloadDashboard]);

  const totalTasks = projects.reduce((sum, p) => sum + p.taskCount, 0);
  const totalSp = projects.reduce((sum, p) => sum + p.totalStoryPoints, 0);
  const completedSp = projects.reduce(
    (sum, p) => sum + p.completedStoryPoints,
    0
  );
  const activeProjectsCount = projects.filter(
    (p) => p.status !== 'archived'
  ).length;
  const spPercent = totalSp > 0 ? Math.round((completedSp / totalSp) * 100) : 0;

  const mockConnector = connectors.find((c) => c.id === 'mock-local');

  return (
    <div className="space-y-6">
      {/* Hero Banner */}
      <section className="brutal-card-lg bg-[var(--accent-yellow)] p-5 text-[#0D0D0D] sm:p-6">
        <div className="flex flex-col gap-4 md:flex-row md:items-center md:justify-between">
          <div className="max-w-2xl">
            <div className="mb-2 flex flex-wrap items-center gap-2">
              <span className="brutal-badge bg-[#0D0D0D] text-[#FFE500]">
                SPRINT 2 · AGILE OS
              </span>
              <span className="brutal-badge bg-[#FFFFFF] text-[#0D0D0D]">
                SQLITE + FAST ML &lt;5MS + DUAL-TIER IA
              </span>
            </div>
            <h1 className="text-2xl font-extrabold tracking-tight sm:text-3xl">
              Centro de Mando de Scrum-Linx
            </h1>
            <p className="mt-1.5 text-sm font-medium text-[#0D0D0D]/85 sm:text-base">
              Convierte ideas y documentos en Backlogs estructurados mediante el
              Agente Product Owner (Grill-Me), controla tu límite WIP estricto
              multi-nivel, protege tus horarios vitales y haz Daily con el SM.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <button
              type="button"
              onClick={() => void reloadDashboard(true)}
              disabled={refreshing}
              className="brutal-btn bg-[#FFFFFF] text-sm text-[#0D0D0D]"
            >
              <RefreshCw
                className={`h-4 w-4 ${refreshing ? 'animate-spin' : ''}`}
              />
              <span>Actualizar</span>
            </button>
            <Link
              href="/schedule"
              className="brutal-btn bg-[#A3E635] text-sm text-[#0D0D0D]"
            >
              <CalendarClock className="h-4 w-4" />
              <span>Horarios</span>
            </Link>
            <Link
              href="/daily"
              className="brutal-btn bg-[#C084FC] text-sm text-[#0D0D0D]"
            >
              <Timer className="h-4 w-4" />
              <span>Daily SM</span>
            </Link>
            <Link
              href="/projects/new"
              className="brutal-btn bg-[#00E5FF] text-sm text-[#0D0D0D]"
            >
              <Plus className="h-4 w-4" strokeWidth={3} />
              <span>Nuevo Proyecto</span>
            </Link>
          </div>
        </div>
      </section>

      {/* Global WIP alert if exceeded */}
      {wipSummary.exceeded && (
        <div
          role="alert"
          className="brutal-card flex flex-col gap-3 bg-[var(--accent-coral)] p-4 text-[#0D0D0D] sm:flex-row sm:items-center sm:justify-between"
        >
          <div className="flex items-start gap-3">
            <AlertTriangle className="mt-0.5 h-6 w-6 shrink-0" strokeWidth={2.5} />
            <div>
              <p className="font-mono text-sm font-extrabold uppercase">
                Alerta WIP Global Superado
              </p>
              <p className="text-sm font-semibold">
                Tienes {wipSummary.inProgressCount} tareas en progreso frente a un
                límite global de {wipSummary.wipLimit}. Cierra o reprioriza
                trabajo antes de iniciar nuevas tareas.
              </p>
            </div>
          </div>
          <Link
            href="/kanban"
            className="brutal-btn shrink-0 bg-[#FFE500] text-xs text-[#0D0D0D]"
          >
            <span>Revisar Kanban</span>
            <ArrowRight className="h-4 w-4" />
          </Link>
        </div>
      )}

      {/* KPI Cards */}
      <section aria-label="Indicadores clave" className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <div className="brutal-card p-4">
          <div className="flex items-center justify-between">
            <span className="font-mono text-xs font-bold uppercase brutal-text-muted">
              Proyectos activos
            </span>
            <span className="brutal-badge bg-[var(--accent-cyan)] text-[#0D0D0D]">
              <FolderKanban className="h-3.5 w-3.5" />
            </span>
          </div>
          <p className="mt-3 font-mono text-3xl font-extrabold">
            <RollingNumber value={activeProjectsCount} />
          </p>
          <p className="mt-1 text-xs brutal-text-muted">
            {projects.length} proyectos totales registrados
          </p>
        </div>

        <div className="brutal-card p-4">
          <div className="flex items-center justify-between">
            <span className="font-mono text-xs font-bold uppercase brutal-text-muted">
              Tareas totales
            </span>
            <span className="brutal-badge bg-[var(--accent-violet)] text-[#0D0D0D]">
              <ListTodo className="h-3.5 w-3.5" />
            </span>
          </div>
          <p className="mt-3 font-mono text-3xl font-extrabold">
            <RollingNumber value={totalTasks} />
          </p>
          <p className="mt-1 text-xs brutal-text-muted">
            Distribuidas en backlog, en curso y hechas
          </p>
        </div>

        <div
          className={`brutal-card p-4 ${
            wipSummary.exceeded
              ? 'bg-[var(--accent-coral)] text-[#0D0D0D]'
              : ''
          }`}
        >
          <div className="flex items-center justify-between">
            <span
              className={`font-mono text-xs font-bold uppercase ${
                wipSummary.exceeded ? 'text-[#0D0D0D]' : 'brutal-text-muted'
              }`}
            >
              WIP En Progreso
            </span>
            <BrutalTooltip
              label="Límite WIP estricto: máximo de tareas en progreso a la vez"
              focusable
            >
              <span
                className={`brutal-badge ${
                  wipSummary.exceeded
                    ? 'bg-[#FFE500] text-[#0D0D0D]'
                    : 'bg-[var(--accent-yellow)] text-[#0D0D0D]'
                }`}
              >
                <Flame className="h-3.5 w-3.5" />
                {wipSummary.exceeded ? 'EXCEDIDO' : 'OK'}
              </span>
            </BrutalTooltip>
          </div>
          <p className="mt-3 font-mono text-3xl font-extrabold">
            <RollingNumber value={wipSummary.inProgressCount} /> /{' '}
            <RollingNumber value={wipSummary.wipLimit} />
          </p>
          <p
            className={`mt-1 text-xs ${
              wipSummary.exceeded ? 'font-semibold text-[#0D0D0D]' : 'brutal-text-muted'
            }`}
          >
            {wipSummary.exceeded
              ? 'Límite global superado · reduce foco activo'
              : 'Capacidad en progreso bajo control'}
          </p>
        </div>

        <div className="brutal-card p-4">
          <div className="flex items-center justify-between">
            <span className="font-mono text-xs font-bold uppercase brutal-text-muted">
              Story Points (Done)
            </span>
            <BrutalTooltip
              label="Story Points completados sobre el total del backlog"
              focusable
            >
              <span className="brutal-badge bg-[var(--accent-lime)] text-[#0D0D0D]">
                <CheckCircle2 className="h-3.5 w-3.5" />
                <RollingNumber value={spPercent} suffix="%" />
              </span>
            </BrutalTooltip>
          </div>
          <p className="mt-3 font-mono text-3xl font-extrabold">
            <RollingNumber value={completedSp} /> /{' '}
            <RollingNumber value={totalSp} />
          </p>
          <div className="mt-2 h-3 w-full border-2 border-[var(--border-color)] bg-[var(--bg-surface-muted)]">
            <div
              className="h-full bg-[var(--accent-lime)] transition-all"
              style={{ width: `${spPercent}%` }}
            />
          </div>
        </div>
      </section>

      {/* Projects list or empty state */}
      <section className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-xl font-extrabold tracking-tight">
              Tus Proyectos y Sprints
            </h2>
            <p className="text-sm brutal-text-muted">
              Lanza sesiones de PO Grill-Me para refinar requisitos o abre el
              tablero Kanban WIP multi-nivel de cada proyecto.
            </p>
          </div>
          {projects.length > 0 && (
            <Link
              href="/kanban"
              className="brutal-btn brutal-btn-secondary text-sm"
            >
              <Kanban className="h-4 w-4" />
              <span>Ver Kanban Global</span>
            </Link>
          )}
        </div>

        {projects.length === 0 ? (
          <div className="brutal-card-lg bg-[var(--bg-surface)] p-8 text-center sm:p-12">
            <div className="mx-auto max-w-lg space-y-4">
              <div className="mx-auto flex h-16 w-16 items-center justify-center border-[3px] border-[var(--border-color)] bg-[var(--accent-cyan)] text-[#0D0D0D] shadow-[4px_4px_0px_var(--shadow-color)]">
                <Sparkles className="h-8 w-8" strokeWidth={2.5} />
              </div>
              <h3 className="text-2xl font-extrabold">
                Todavía no tienes proyectos en scrum-linx
              </h3>
              <p className="text-sm brutal-text-muted sm:text-base">
                Describe tu primera idea o sube un documento{' '}
                <code className="font-mono font-bold">.md</code>,{' '}
                <code className="font-mono font-bold">.txt</code> o{' '}
                <code className="font-mono font-bold">.pdf</code>. El Agente PO
                te entrevistará para construir épicas, historias y tareas listas
                para tu Kanban.
              </p>
              <div className="pt-2">
                <Link
                  href="/projects/new"
                  className="brutal-btn brutal-btn-primary px-6 py-4 text-base sm:text-lg"
                >
                  <Plus className="h-5 w-5" strokeWidth={3} />
                  <span>+ Crear primer proyecto</span>
                </Link>
              </div>
            </div>
          </div>
        ) : (
          <div className="grid gap-5 lg:grid-cols-2">
            {projects.map((project) => {
              const contextMeta = CONTEXT_TAG_META[project.contextTag];
              const priorityMeta = PRIORITY_META[project.priority];
              const statusMeta = PROJECT_STATUS_META[project.status];
              const wipExceeded = project.inProgressCount > project.wipLimit;
              const projSpPercent =
                project.totalStoryPoints > 0
                  ? Math.round(
                      (project.completedStoryPoints / project.totalStoryPoints) *
                        100
                    )
                  : 0;

              return (
                <article
                  key={project.id}
                  className="brutal-card flex flex-col justify-between p-5"
                >
                  <div className="space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-2">
                        <span
                          className="brutal-badge text-[#0D0D0D]"
                          style={{ backgroundColor: contextMeta.color }}
                        >
                          {contextMeta.label}
                        </span>
                        <span
                          className="brutal-badge text-[#0D0D0D]"
                          style={{ backgroundColor: priorityMeta.color }}
                        >
                          Prioridad {priorityMeta.label}
                        </span>
                        <span
                          className="brutal-badge text-[#0D0D0D]"
                          style={{ backgroundColor: statusMeta.color }}
                        >
                          {statusMeta.label}
                        </span>
                      </div>

                      <span
                        className={`brutal-badge text-[#0D0D0D] ${
                          wipExceeded
                            ? 'bg-[var(--accent-coral)]'
                            : 'bg-[var(--bg-surface-muted)] !text-[var(--text-primary)]'
                        }`}
                      >
                        WIP {project.inProgressCount}/{project.wipLimit}
                      </span>
                    </div>

                    <div>
                      <h3 className="text-xl font-extrabold leading-snug">
                        {project.name}
                      </h3>
                      <p className="mt-1 line-clamp-2 text-sm brutal-text-muted">
                        {project.description}
                      </p>
                    </div>

                    {project.sprintGoal && (
                      <div className="border-2 border-[var(--border-color)] bg-[var(--bg-surface-muted)] p-3">
                        <p className="font-mono text-[11px] font-bold uppercase brutal-text-muted">
                          Sprint Goal
                        </p>
                        <p className="mt-0.5 text-sm font-semibold">
                          {project.sprintGoal}
                        </p>
                      </div>
                    )}

                    <div className="grid grid-cols-4 gap-2 text-center font-mono text-xs">
                      <div className="border-2 border-[var(--border-color)] bg-[var(--bg-surface-muted)] p-2">
                        <div className="font-bold">{project.documentCount}</div>
                        <div className="text-[10px] brutal-text-muted">DOCS</div>
                      </div>
                      <div className="border-2 border-[var(--border-color)] bg-[var(--bg-surface-muted)] p-2">
                        <div className="font-bold">{project.epicCount}</div>
                        <div className="text-[10px] brutal-text-muted">ÉPICAS</div>
                      </div>
                      <div className="border-2 border-[var(--border-color)] bg-[var(--bg-surface-muted)] p-2">
                        <div className="font-bold">{project.storyCount}</div>
                        <div className="text-[10px] brutal-text-muted">US</div>
                      </div>
                      <div className="border-2 border-[var(--border-color)] bg-[var(--bg-surface-muted)] p-2">
                        <div className="font-bold">{project.taskCount}</div>
                        <div className="text-[10px] brutal-text-muted">TASKS</div>
                      </div>
                    </div>

                    <div>
                      <div className="mb-1 flex items-center justify-between font-mono text-xs">
                        <span className="font-bold">
                          Progreso SP: {project.completedStoryPoints} /{' '}
                          {project.totalStoryPoints} SP
                        </span>
                        <span className="font-bold">{projSpPercent}%</span>
                      </div>
                      <div className="h-3.5 w-full border-2 border-[var(--border-color)] bg-[var(--bg-surface-muted)]">
                        <div
                          className="h-full bg-[var(--accent-lime)] transition-all"
                          style={{ width: `${projSpPercent}%` }}
                        />
                      </div>
                    </div>
                  </div>

                  <div className="mt-5 flex flex-wrap items-center gap-3 border-t-2 border-[var(--border-color)] pt-4">
                    <Link
                      href={`/projects/${project.id}/grill`}
                      className="brutal-btn brutal-btn-primary flex-1 text-sm"
                    >
                      <Layers className="h-4 w-4" />
                      <span>PO Grill-Me →</span>
                    </Link>
                    <Link
                      href={`/kanban?projectId=${project.id}`}
                      className="brutal-btn brutal-btn-cyan flex-1 text-sm"
                    >
                      <Kanban className="h-4 w-4" />
                      <span>Abrir Kanban</span>
                    </Link>
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </section>

      {/* Portability Podman + MCP Status */}
      <section className="grid gap-4 lg:grid-cols-2">
        <div className="brutal-card-muted p-5">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Box className="h-5 w-5" strokeWidth={2.5} />
              <h3 className="font-mono text-sm font-bold uppercase">
                Portabilidad Podman Rootless
              </h3>
            </div>
            <span className="brutal-badge bg-[var(--accent-lime)] text-[#0D0D0D]">
              KEEP-ID READY
            </span>
          </div>
          <p className="mt-2 text-sm brutal-text-muted">
            Empaquetado multi-stage sin compilación nativa (
            <code className="font-mono font-bold">node:sqlite</code>) con{' '}
            <code className="font-mono font-bold">userns_mode: keep-id</code> en{' '}
            <code className="font-mono font-bold">compose.yaml</code>.
          </p>
        </div>

        <div className="brutal-card-muted flex flex-col justify-between p-5">
          <div>
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Plug className="h-5 w-5" strokeWidth={2.5} />
                <h3 className="font-mono text-sm font-bold uppercase">
                  Estado MCP (Model Context Protocol)
                </h3>
              </div>
              <span
                className={`brutal-badge text-[#0D0D0D] ${
                  mockConnector?.enabled
                    ? 'bg-[var(--accent-lime)]'
                    : 'bg-[#E2E8F0]'
                }`}
              >
                <BlurIconSwap
                  active={Boolean(mockConnector?.enabled)}
                  on={Plug}
                  off={Unplug}
                  size={14}
                />
                mock-local:{' '}
                {mockConnector?.enabled ? 'ACTIVO' : 'DESACTIVADO'}
              </span>
            </div>
            <p className="mt-2 text-sm brutal-text-muted">
              Adaptador modular con{' '}
              <code className="font-mono font-bold">
                @modelcontextprotocol/sdk
              </code>
              . Prueba las 4 tools simuladas de{' '}
              <code className="font-mono font-bold">mock-local</code> e importa
              tareas directo al Kanban.
            </p>
          </div>
          <div className="mt-3">
            <Link
              href="/integrations"
              className="brutal-btn brutal-btn-secondary text-xs"
            >
              <span>Gestionar Conectores MCP</span>
              <ArrowRight className="h-3.5 w-3.5" />
            </Link>
          </div>
        </div>
      </section>
    </div>
  );
}
