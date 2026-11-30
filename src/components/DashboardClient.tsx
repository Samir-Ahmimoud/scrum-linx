'use client';

import {
  AlertTriangle,
  Archive,
  ArchiveRestore,
  ArrowRight,
  Box,
  CalendarClock,
  CheckCircle2,
  Flame,
  FolderKanban,
  Kanban,
  Layers,
  ListTodo,
  Pencil,
  Plug,
  Plus,
  RefreshCw,
  Save,
  ShieldAlert,
  Sparkles,
  Timer,
  Trash2,
  Unplug,
  X,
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
  Priority,
  ProjectContextTag,
  ProjectStatus,
  ProjectWithCounts,
  WipSummary,
} from '@/types/scrum';
import { RollingNumber } from './RollingNumber';
import { BlurIconSwap } from './BlurIconSwap';
import { BrutalTooltip } from './BrutalTooltip';
import { useToast } from './ToastProvider';

interface ProjectEditForm {
  name: string;
  description: string;
  contextTag: ProjectContextTag;
  priority: Priority;
  wipLimit: string;
  status: ProjectStatus;
  sprintGoal: string;
}

const CONTEXT_OPTIONS: ProjectContextTag[] = [
  'empresa',
  'personal',
  'fin_de_semana',
  'flexible',
];
const PRIORITY_OPTIONS: Priority[] = ['low', 'medium', 'high', 'critical'];
const STATUS_OPTIONS: ProjectStatus[] = ['draft', 'active', 'paused', 'archived'];

function toEditForm(project: ProjectWithCounts): ProjectEditForm {
  return {
    name: project.name,
    description: project.description,
    contextTag: project.contextTag,
    priority: project.priority,
    wipLimit: String(project.wipLimit),
    status: project.status,
    sprintGoal: project.sprintGoal ?? '',
  };
}

function buildProjectPatch(
  project: ProjectWithCounts,
  form: ProjectEditForm
): Record<string, unknown> | null {
  const patch: Record<string, unknown> = {};
  const name = form.name.trim();
  const description = form.description.trim();
  const sprintGoal = form.sprintGoal.trim();
  const wipLimit = Number.parseInt(form.wipLimit, 10);
  if (name !== project.name) patch.name = name;
  if (description !== project.description) patch.description = description;
  if (form.contextTag !== project.contextTag) patch.contextTag = form.contextTag;
  if (form.priority !== project.priority) patch.priority = form.priority;
  if (wipLimit !== project.wipLimit) patch.wipLimit = wipLimit;
  if (form.status !== project.status) patch.status = form.status;
  if (sprintGoal !== (project.sprintGoal ?? '')) {
    patch.sprintGoal = sprintGoal.length > 0 ? sprintGoal : null;
  }
  return Object.keys(patch).length > 0 ? patch : null;
}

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
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editForm, setEditForm] = useState<ProjectEditForm | null>(null);
  const [editError, setEditError] = useState<string | null>(null);
  const [savingId, setSavingId] = useState<string | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<ProjectWithCounts | null>(
    null
  );
  const [deleteConfirmName, setDeleteConfirmName] = useState('');
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);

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

  const mergeProject = useCallback((project: ProjectWithCounts) => {
    setProjects((prev) =>
      prev.map((item) => (item.id === project.id ? { ...item, ...project } : item))
    );
  }, []);

  const openEditor = (project: ProjectWithCounts) => {
    setEditingId(project.id);
    setEditForm(toEditForm(project));
    setEditError(null);
    setDeleteTarget(null);
  };

  const closeEditor = () => {
    setEditingId(null);
    setEditForm(null);
    setEditError(null);
  };

  const handleSaveProject = async (project: ProjectWithCounts) => {
    if (!editForm) return;
    const name = editForm.name.trim();
    const description = editForm.description.trim();
    const wipLimit = Number.parseInt(editForm.wipLimit, 10);
    if (name.length < 2) {
      setEditError('El nombre necesita al menos 2 caracteres.');
      return;
    }
    if (description.length === 0) {
      setEditError('La descripción no puede quedar vacía.');
      return;
    }
    if (!Number.isInteger(wipLimit) || wipLimit < 1 || wipLimit > 25) {
      setEditError('El límite WIP debe ser un entero entre 1 y 25.');
      return;
    }
    const patch = buildProjectPatch(project, {
      ...editForm,
      name,
      description,
      wipLimit: String(wipLimit),
    });
    if (!patch) {
      showToast({ type: 'info', title: 'Sin cambios que guardar' });
      return;
    }
    setSavingId(project.id);
    setEditError(null);
    try {
      const res = await fetch(`/api/projects/${project.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(patch),
      });
      const data = await res.json();
      if (!res.ok) {
        setEditError(data.error ?? 'No se pudo guardar el proyecto.');
        showToast({
          type: 'error',
          title: 'Cambios rechazados por la API',
          message: data.error,
        });
        return;
      }
      if (data.project) mergeProject(data.project as ProjectWithCounts);
      closeEditor();
      showToast({ type: 'success', title: `Proyecto "${name}" actualizado` });
      void reloadDashboard(false);
    } catch {
      setEditError('Error de red al guardar el proyecto.');
      showToast({ type: 'error', title: 'Error de red al guardar' });
    } finally {
      setSavingId(null);
    }
  };

  const handleStatusChange = async (
    project: ProjectWithCounts,
    status: ProjectStatus
  ) => {
    setSavingId(project.id);
    try {
      const res = await fetch(`/api/projects/${project.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ status }),
      });
      const data = await res.json();
      if (!res.ok) {
        showToast({
          type: 'error',
          title: 'No se pudo cambiar el estado',
          message: data.error,
        });
        return;
      }
      if (data.project) mergeProject(data.project as ProjectWithCounts);
      showToast({
        type: 'success',
        title:
          status === 'archived'
            ? `Proyecto "${project.name}" archivado`
            : `Proyecto "${project.name}" restaurado`,
      });
      void reloadDashboard(false);
    } catch {
      showToast({ type: 'error', title: 'Error de red al cambiar el estado' });
    } finally {
      setSavingId(null);
    }
  };

  const openDeletePanel = (project: ProjectWithCounts) => {
    setDeleteTarget(project);
    setDeleteConfirmName('');
    setDeleteError(null);
    setEditingId(null);
    setEditForm(null);
  };

  const closeDeletePanel = () => {
    setDeleteTarget(null);
    setDeleteConfirmName('');
    setDeleteError(null);
  };

  const handleDeleteConfirm = async (project: ProjectWithCounts) => {
    if (deleteConfirmName !== project.name) {
      setDeleteError(
        'El nombre tecleado no coincide exactamente con el del proyecto.'
      );
      return;
    }
    setDeletingId(project.id);
    setDeleteError(null);
    try {
      const res = await fetch(`/api/projects/${project.id}`, {
        method: 'DELETE',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          confirmed: true,
          confirmName: deleteConfirmName,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setDeleteError(data.error ?? 'No se pudo eliminar el proyecto.');
        showToast({
          type: 'error',
          title: 'Eliminación rechazada por la API',
          message: data.error,
        });
        return;
      }
      setProjects((prev) => prev.filter((item) => item.id !== project.id));
      closeDeletePanel();
      showToast({
        type: 'success',
        title: `Proyecto "${project.name}" eliminado`,
      });
      void reloadDashboard(false);
    } catch {
      setDeleteError('Error de red al eliminar el proyecto.');
      showToast({ type: 'error', title: 'Error de red al eliminar' });
    } finally {
      setDeletingId(null);
    }
  };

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

                  <div className="mt-3 flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      aria-expanded={editingId === project.id}
                      aria-controls={`project-edit-${project.id}`}
                      disabled={savingId === project.id}
                      onClick={() =>
                        editingId === project.id
                          ? closeEditor()
                          : openEditor(project)
                      }
                      className="brutal-btn brutal-btn-secondary brutal-tap-target px-2.5 py-1 text-xs"
                    >
                      <Pencil className="h-3.5 w-3.5" />
                      <span>
                        {editingId === project.id ? 'Cerrar editor' : 'Editar'}
                      </span>
                    </button>
                    <button
                      type="button"
                      disabled={savingId === project.id}
                      onClick={() =>
                        void handleStatusChange(
                          project,
                          project.status === 'archived' ? 'active' : 'archived'
                        )
                      }
                      className="brutal-btn brutal-btn-secondary brutal-tap-target px-2.5 py-1 text-xs"
                    >
                      {project.status === 'archived' ? (
                        <ArchiveRestore className="h-3.5 w-3.5" />
                      ) : (
                        <Archive className="h-3.5 w-3.5" />
                      )}
                      <span>
                        {savingId === project.id
                          ? 'Guardando...'
                          : project.status === 'archived'
                            ? 'Restaurar'
                            : 'Archivar'}
                      </span>
                    </button>
                    <button
                      type="button"
                      aria-expanded={deleteTarget?.id === project.id}
                      aria-controls={`project-delete-${project.id}`}
                      onClick={() =>
                        deleteTarget?.id === project.id
                          ? closeDeletePanel()
                          : openDeletePanel(project)
                      }
                      className="brutal-btn brutal-btn-danger brutal-tap-target px-2.5 py-1 text-xs"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                      <span>Eliminar</span>
                    </button>
                  </div>

                  {editingId === project.id && editForm && (
                    <form
                      id={`project-edit-${project.id}`}
                      onSubmit={(event) => {
                        event.preventDefault();
                        void handleSaveProject(project);
                      }}
                      aria-label={`Editar proyecto ${project.name}`}
                      className="mt-3 space-y-3 border-2 border-[var(--border-color)] bg-[var(--bg-surface-muted)] p-3"
                    >
                      <div className="grid gap-2 sm:grid-cols-2">
                        <div className="sm:col-span-2">
                          <label
                            htmlFor={`edit-name-${project.id}`}
                            className="mb-1 block font-mono text-[10px] font-bold uppercase brutal-text-muted"
                          >
                            Nombre
                          </label>
                          <input
                            id={`edit-name-${project.id}`}
                            type="text"
                            value={editForm.name}
                            onChange={(event) =>
                              setEditForm({ ...editForm, name: event.target.value })
                            }
                            className="brutal-input py-1.5 text-sm"
                          />
                        </div>
                        <div className="sm:col-span-2">
                          <label
                            htmlFor={`edit-description-${project.id}`}
                            className="mb-1 block font-mono text-[10px] font-bold uppercase brutal-text-muted"
                          >
                            Descripción
                          </label>
                          <textarea
                            id={`edit-description-${project.id}`}
                            rows={3}
                            value={editForm.description}
                            onChange={(event) =>
                              setEditForm({
                                ...editForm,
                                description: event.target.value,
                              })
                            }
                            className="brutal-input py-1.5 text-sm"
                          />
                        </div>
                        <div>
                          <label
                            htmlFor={`edit-context-${project.id}`}
                            className="mb-1 block font-mono text-[10px] font-bold uppercase brutal-text-muted"
                          >
                            Contexto
                          </label>
                          <select
                            id={`edit-context-${project.id}`}
                            value={editForm.contextTag}
                            onChange={(event) =>
                              setEditForm({
                                ...editForm,
                                contextTag: event.target.value as ProjectContextTag,
                              })
                            }
                            className="brutal-input py-1.5 font-mono text-sm"
                          >
                            {CONTEXT_OPTIONS.map((value) => (
                              <option key={value} value={value}>
                                {CONTEXT_TAG_META[value].label}
                              </option>
                            ))}
                          </select>
                        </div>
                        <div>
                          <label
                            htmlFor={`edit-priority-${project.id}`}
                            className="mb-1 block font-mono text-[10px] font-bold uppercase brutal-text-muted"
                          >
                            Prioridad
                          </label>
                          <select
                            id={`edit-priority-${project.id}`}
                            value={editForm.priority}
                            onChange={(event) =>
                              setEditForm({
                                ...editForm,
                                priority: event.target.value as Priority,
                              })
                            }
                            className="brutal-input py-1.5 font-mono text-sm"
                          >
                            {PRIORITY_OPTIONS.map((value) => (
                              <option key={value} value={value}>
                                {PRIORITY_META[value].label}
                              </option>
                            ))}
                          </select>
                        </div>
                        <div>
                          <label
                            htmlFor={`edit-wip-${project.id}`}
                            className="mb-1 block font-mono text-[10px] font-bold uppercase brutal-text-muted"
                          >
                            Límite WIP
                          </label>
                          <input
                            id={`edit-wip-${project.id}`}
                            type="number"
                            min={1}
                            max={25}
                            value={editForm.wipLimit}
                            onChange={(event) =>
                              setEditForm({
                                ...editForm,
                                wipLimit: event.target.value,
                              })
                            }
                            className="brutal-input py-1.5 font-mono text-sm"
                          />
                        </div>
                        <div>
                          <label
                            htmlFor={`edit-status-${project.id}`}
                            className="mb-1 block font-mono text-[10px] font-bold uppercase brutal-text-muted"
                          >
                            Estado
                          </label>
                          <select
                            id={`edit-status-${project.id}`}
                            value={editForm.status}
                            onChange={(event) =>
                              setEditForm({
                                ...editForm,
                                status: event.target.value as ProjectStatus,
                              })
                            }
                            className="brutal-input py-1.5 font-mono text-sm"
                          >
                            {STATUS_OPTIONS.map((value) => (
                              <option key={value} value={value}>
                                {PROJECT_STATUS_META[value].label}
                              </option>
                            ))}
                          </select>
                        </div>
                        <div className="sm:col-span-2">
                          <label
                            htmlFor={`edit-goal-${project.id}`}
                            className="mb-1 block font-mono text-[10px] font-bold uppercase brutal-text-muted"
                          >
                            Sprint Goal
                          </label>
                          <input
                            id={`edit-goal-${project.id}`}
                            type="text"
                            value={editForm.sprintGoal}
                            onChange={(event) =>
                              setEditForm({
                                ...editForm,
                                sprintGoal: event.target.value,
                              })
                            }
                            className="brutal-input py-1.5 text-sm"
                          />
                        </div>
                      </div>

                      {editError && (
                        <p
                          role="alert"
                          className="border-2 border-[var(--border-color)] bg-[var(--accent-coral)] p-2 text-xs font-bold text-[#0D0D0D]"
                        >
                          {editError}
                        </p>
                      )}

                      <div className="flex flex-wrap gap-2">
                        <button
                          type="submit"
                          disabled={savingId === project.id}
                          className="brutal-btn brutal-btn-lime px-2.5 py-1 text-xs"
                        >
                          <Save className="h-3.5 w-3.5" />
                          <span>
                            {savingId === project.id
                              ? 'Guardando...'
                              : 'Guardar cambios'}
                          </span>
                        </button>
                        <button
                          type="button"
                          onClick={closeEditor}
                          className="brutal-btn brutal-btn-secondary px-2.5 py-1 text-xs"
                        >
                          <span>Cancelar</span>
                        </button>
                      </div>
                    </form>
                  )}

                  {deleteTarget?.id === project.id && (
                    <div
                      id={`project-delete-${project.id}`}
                      role="group"
                      aria-label={`Eliminar proyecto ${project.name}`}
                      className="mt-3 space-y-3 border-2 border-[var(--border-color)] bg-[var(--accent-coral)] p-3 text-[#0D0D0D]"
                    >
                      <p className="flex items-start gap-2 text-xs font-bold">
                        <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0" />
                        <span>
                          Eliminar &quot;{project.name}&quot; borra
                          permanentemente el proyecto y todos sus datos
                          relacionados: documentos, épicas, historias, tareas,
                          columnas Kanban y sesiones Grill-Me. No se puede
                          deshacer.
                        </span>
                      </p>
                      <div>
                        <label
                          htmlFor={`delete-name-${project.id}`}
                          className="mb-1 block font-mono text-[10px] font-bold uppercase"
                        >
                          Escribe el nombre exacto del proyecto para confirmar
                        </label>
                        <input
                          id={`delete-name-${project.id}`}
                          type="text"
                          value={deleteConfirmName}
                          onChange={(event) => {
                            setDeleteConfirmName(event.target.value);
                            setDeleteError(null);
                          }}
                          aria-describedby={`delete-hint-${project.id}`}
                          placeholder={project.name}
                          className="brutal-input w-full py-1.5 font-mono text-sm"
                        />
                        <p
                          id={`delete-hint-${project.id}`}
                          className="mt-1 font-mono text-[10px] font-bold"
                        >
                          Debe coincidir carácter a carácter con &quot;
                          {project.name}&quot;.
                        </p>
                      </div>
                      {deleteError && (
                        <p
                          role="alert"
                          className="border-2 border-[#0D0D0D] bg-[#FFFFFF] p-2 text-xs font-bold"
                        >
                          {deleteError}
                        </p>
                      )}
                      <div className="flex flex-wrap gap-2">
                        <button
                          type="button"
                          disabled={
                            deleteConfirmName !== project.name ||
                            deletingId === project.id
                          }
                          onClick={() => handleDeleteConfirm(project)}
                          className="brutal-btn brutal-btn-danger px-2.5 py-1 text-xs disabled:opacity-50"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                          <span>
                            {deletingId === project.id
                              ? 'Eliminando...'
                              : 'Confirmar eliminación'}
                          </span>
                        </button>
                        <button
                          type="button"
                          onClick={closeDeletePanel}
                          className="brutal-btn bg-[#FFFFFF] px-2.5 py-1 text-xs text-[#0D0D0D]"
                        >
                          <X className="h-3.5 w-3.5" />
                          <span>Cancelar</span>
                        </button>
                      </div>
                    </div>
                  )}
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
