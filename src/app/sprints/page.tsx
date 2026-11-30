'use client';

import {
  AlertTriangle,
  CalendarDays,
  CheckCircle2,
  CircleSlash,
  Flag,
  Loader2,
  Pencil,
  Play,
  Plus,
  RefreshCw,
  ShieldAlert,
  Target,
  XCircle,
} from 'lucide-react';
import {
  useCallback,
  useEffect,
  useMemo,
  useState,
  type FormEvent,
} from 'react';
import { BrutalSkeleton } from '@/components/BrutalSkeleton';
import { useToast } from '@/components/ToastProvider';
import { resolveDailyAssociationLabel } from '@/lib/ui/labels';
import type {
  ProjectContextTag,
  ProjectWithCounts,
  Sprint,
  SprintImprovementApplication,
  SprintImprovementResult,
  SprintReportMetric,
  Task,
} from '@/types/scrum';

const CONTEXT_LABEL: Record<ProjectContextTag, string> = {
  empresa: 'Empresa',
  personal: 'Personal',
  fin_de_semana: 'Fin de semana',
  flexible: 'Flexible',
};

const STATUS_LABEL: Record<Sprint['status'], string> = {
  draft: 'BORRADOR',
  active: 'ACTIVO',
  closed: 'CERRADO',
};

function formatHours(value: number | null): string {
  return value === null ? 'Desconocido' : `${value} h`;
}

function formatMetric(metric: SprintReportMetric): string {
  if (metric.state === 'unknown' || metric.value === null) return 'Desconocido';
  return String(metric.value);
}

function formatMetricHours(metric: SprintReportMetric): string {
  if (metric.state === 'unknown' || metric.value === null) return 'Desconocido';
  return `${metric.value} h`;
}

function formatBurndownMetric(metric: SprintReportMetric): string {
  if (metric.state === 'unknown' || metric.value === null) return 'Desconocido';
  return `${metric.value} SP pendientes`;
}

function formatTimeboxMetric(metric: SprintReportMetric): string {
  if (metric.state === 'unknown' || metric.value === null) return 'Desconocido';
  return `${metric.value}% (${metric.numerator ?? 0}/${metric.denominator ?? 0})`;
}

function formatMetricByLabel(
  label: string,
  metric: SprintReportMetric
): string {
  if (label === 'Burndown') return formatBurndownMetric(metric);
  if (label === 'Timebox') return formatTimeboxMetric(metric);
  return formatMetric(metric);
}

function formatDateTime(value: string | null): string {
  if (!value) return 'Sin registrar';
  return value.replace('T', ' ').slice(0, 16);
}

function errorMessage(status: number, error?: string, fallback = ''): string {
  const prefix =
    status === 409
      ? 'Conflicto (409)'
      : status === 400
        ? 'Datos inválidos (400)'
        : `Error (${status})`;
  return `${prefix} · ${error ?? fallback}`;
}

export default function SprintsPage() {
  const { showToast } = useToast();

  const [sprints, setSprints] = useState<Sprint[]>([]);
  const [projects, setProjects] = useState<ProjectWithCounts[]>([]);
  const [tasks, setTasks] = useState<Task[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  const [editingId, setEditingId] = useState<string | null>(null);
  const [name, setName] = useState('');
  const [goal, setGoal] = useState('');
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');
  const [taskIds, setTaskIds] = useState<string[]>([]);
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  const [activatingId, setActivatingId] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [closeTarget, setCloseTarget] = useState<string | null>(null);
  const [rollover, setRollover] = useState(true);
  const [closing, setClosing] = useState(false);
  const [closeError, setCloseError] = useState<string | null>(null);

  const [improvementProposalId, setImprovementProposalId] = useState<
    string | null
  >(null);
  const [improvementProjectId, setImprovementProjectId] = useState('');
  const [improvementTitle, setImprovementTitle] = useState('');
  const [improvementSaving, setImprovementSaving] = useState(false);
  const [improvementError, setImprovementError] = useState<string | null>(null);
  const [improvementResult, setImprovementResult] =
    useState<SprintImprovementResult | null>(null);
  const [improvements, setImprovements] = useState<
    SprintImprovementApplication[]
  >([]);

  const loadData = useCallback(async () => {
    setLoading(true);
    setLoadError(null);
    try {
      const [sprintsRes, projectsRes, tasksRes] = await Promise.all([
        fetch('/api/sprints', { cache: 'no-store' }),
        fetch('/api/projects', { cache: 'no-store' }),
        fetch('/api/tasks', { cache: 'no-store' }),
      ]);
      if (!sprintsRes.ok || !projectsRes.ok || !tasksRes.ok) {
        setLoadError(
          'No se pudieron cargar sprints, proyectos y tareas desde la API.'
        );
        return;
      }
      const sprintsData = (await sprintsRes.json()) as { sprints?: Sprint[] };
      const projectsData = (await projectsRes.json()) as {
        projects?: ProjectWithCounts[];
      };
      const tasksData = (await tasksRes.json()) as { tasks?: Task[] };
      const list = sprintsData.sprints ?? [];
      setSprints(list);
      setProjects(projectsData.projects ?? []);
      setTasks(tasksData.tasks ?? []);
      setSelectedId((prev) => prev ?? list[0]?.id ?? null);
    } catch {
      setLoadError('Error de red al cargar los sprints.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const selectedProjectIds = useMemo(() => {
    const ids = new Set<string>();
    for (const task of tasks) {
      if (taskIds.includes(task.id)) ids.add(task.projectId);
    }
    return ids;
  }, [tasks, taskIds]);

  const visibleProjects = useMemo(
    () =>
      projects.filter(
        (project) =>
          project.status !== 'archived' || selectedProjectIds.has(project.id)
      ),
    [projects, selectedProjectIds]
  );

  const selectableTasks = useMemo(
    () =>
      tasks.filter(
        (task) =>
          task.deletedAt === null &&
          visibleProjects.some((project) => project.id === task.projectId) &&
          (task.status !== 'done' || taskIds.includes(task.id))
      ),
    [tasks, visibleProjects, taskIds]
  );

  const taskGroups = useMemo(
    () =>
      visibleProjects
        .map((project) => ({
          project,
          tasks: selectableTasks.filter(
            (task) => task.projectId === project.id
          ),
        }))
        .filter((group) => group.tasks.length > 0),
    [visibleProjects, selectableTasks]
  );

  const selectedSprint =
    sprints.find((sprint) => sprint.id === selectedId) ?? null;
  const selectedSprintId = selectedSprint?.id ?? null;
  const selectedSprintClosed = selectedSprint?.status === 'closed';

  const improvementProjects = useMemo(
    () => projects.filter((project) => project.status !== 'archived'),
    [projects]
  );

  useEffect(() => {
    if (!selectedSprintId || !selectedSprintClosed) {
      setImprovements([]);
      return;
    }
    let active = true;
    void (async () => {
      try {
        const res = await fetch(
          `/api/sprints/${selectedSprintId}/improvements`,
          { cache: 'no-store' }
        );
        if (!res.ok) return;
        const data = (await res.json()) as {
          applications?: SprintImprovementApplication[];
        };
        if (active) setImprovements(data.applications ?? []);
      } catch {
        if (active) setImprovements([]);
      }
    })();
    return () => {
      active = false;
    };
  }, [selectedSprintId, selectedSprintClosed]);

  const resetForm = () => {
    setEditingId(null);
    setName('');
    setGoal('');
    setStartDate('');
    setEndDate('');
    setTaskIds([]);
    setFormError(null);
  };

  const startEdit = (sprint: Sprint) => {
    setEditingId(sprint.id);
    setName(sprint.name);
    setGoal(sprint.goal);
    setStartDate(sprint.startDate);
    setEndDate(sprint.endDate);
    setTaskIds(sprint.tasks.map((task) => task.taskId));
    setFormError(null);
  };

  const toggleTask = (taskId: string) => {
    setTaskIds((prev) =>
      prev.includes(taskId)
        ? prev.filter((id) => id !== taskId)
        : [...prev, taskId]
    );
  };

  const submitForm = async (event: FormEvent) => {
    event.preventDefault();
    setFormError(null);
    if (name.trim().length < 2 || goal.trim().length < 2) {
      setFormError(
        'El nombre y el Sprint Goal necesitan al menos 2 caracteres.'
      );
      return;
    }
    if (!startDate || !endDate) {
      setFormError('Indica la fecha de inicio y la fecha de fin.');
      return;
    }
    if (startDate > endDate) {
      setFormError('La fecha de inicio no puede ser posterior a la de fin.');
      return;
    }
    const wasEditing = editingId !== null;
    setSaving(true);
    try {
      const res = await fetch(
        wasEditing ? `/api/sprints/${editingId}` : '/api/sprints',
        {
          method: wasEditing ? 'PATCH' : 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            name: name.trim(),
            goal: goal.trim(),
            startDate,
            endDate,
            taskIds,
          }),
        }
      );
      const data = (await res.json()) as {
        sprint?: Sprint;
        error?: string;
        code?: string;
      };
      if (!res.ok || !data.sprint) {
        setFormError(
          errorMessage(
            res.status,
            data.error,
            'No se pudo guardar el sprint.'
          )
        );
        return;
      }
      const saved = data.sprint;
      setSprints((prev) =>
        prev.some((item) => item.id === saved.id)
          ? prev.map((item) => (item.id === saved.id ? saved : item))
          : [saved, ...prev]
      );
      setSelectedId(saved.id);
      resetForm();
      showToast({
        type: 'success',
        title: wasEditing ? 'Borrador actualizado' : 'Sprint creado en borrador',
        message: `${saved.tasks.length} tareas comprometidas.`,
      });
    } catch {
      setFormError('Error de red al guardar el sprint.');
    } finally {
      setSaving(false);
    }
  };

  const activate = async (sprint: Sprint) => {
    setActivatingId(sprint.id);
    setActionError(null);
    try {
      const res = await fetch(`/api/sprints/${sprint.id}/activate`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({}),
      });
      const data = (await res.json()) as {
        sprint?: Sprint;
        error?: string;
        code?: string;
      };
      if (!res.ok || !data.sprint) {
        setActionError(
          errorMessage(res.status, data.error, 'No se pudo activar el sprint.')
        );
        return;
      }
      const activated = data.sprint;
      setSprints((prev) =>
        prev.map((item) => (item.id === activated.id ? activated : item))
      );
      setSelectedId(activated.id);
      showToast({
        type: 'success',
        title: 'Sprint activado',
        message: 'Snapshot de capacidad y compromiso capturados.',
      });
    } catch {
      setActionError('Error de red al activar el sprint.');
    } finally {
      setActivatingId(null);
    }
  };

  const closeSprint = async (sprint: Sprint) => {
    setClosing(true);
    setCloseError(null);
    try {
      const res = await fetch(`/api/sprints/${sprint.id}/close`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ rollover }),
      });
      const data = (await res.json()) as {
        sprint?: Sprint;
        rolloverSprint?: Sprint | null;
        error?: string;
        code?: string;
      };
      if (!res.ok || !data.sprint) {
        setCloseError(
          errorMessage(res.status, data.error, 'No se pudo cerrar el sprint.')
        );
        return;
      }
      const closed = data.sprint;
      setSprints((prev) => {
        const next = prev.map((item) =>
          item.id === closed.id ? closed : item
        );
        return data.rolloverSprint ? [data.rolloverSprint, ...next] : next;
      });
      setSelectedId(closed.id);
      setCloseTarget(null);
      showToast({
        type: 'success',
        title: 'Sprint cerrado',
        message: data.rolloverSprint
          ? `Rollover creado: ${data.rolloverSprint.name}.`
          : 'Reporte y retrospectiva capturados sin rollover.',
      });
    } catch {
      setCloseError('Error de red al cerrar el sprint.');
    } finally {
      setClosing(false);
    }
  };

  const applyImprovement = async (event: FormEvent) => {
    event.preventDefault();
    if (!selectedSprint) return;
    setImprovementError(null);
    if (!improvementProposalId) {
      setImprovementError('Selecciona una propuesta de la retrospectiva.');
      return;
    }
    if (!improvementProjectId) {
      setImprovementError('Selecciona un proyecto no archivado.');
      return;
    }
    if (improvementTitle.trim().length < 3) {
      setImprovementError('El título necesita al menos 3 caracteres.');
      return;
    }
    setImprovementSaving(true);
    try {
      const res = await fetch(
        `/api/sprints/${selectedSprint.id}/improvements`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            proposalId: improvementProposalId,
            projectId: improvementProjectId,
            title: improvementTitle.trim(),
          }),
        }
      );
      const data = (await res.json()) as SprintImprovementResult & {
        error?: string;
        code?: string;
      };
      if (!res.ok || !data.application) {
        setImprovementError(
          errorMessage(
            res.status,
            data.error,
            'No se pudo aplicar la mejora.'
          )
        );
        return;
      }
      setImprovementResult(data);
      setImprovements((prev) =>
        prev.some((item) => item.id === data.application.id)
          ? prev
          : [...prev, data.application]
      );
      showToast({
        type: 'success',
        title: data.created ? 'Tarea de backlog creada' : 'Mejora ya aplicada',
        message: `${data.application.taskCode} · ${data.application.taskTitle}`,
      });
    } catch {
      setImprovementError('Error de red al aplicar la mejora.');
    } finally {
      setImprovementSaving(false);
    }
  };

  if (loading) {
    return (
      <div role="status" className="space-y-6">
        <span className="sr-only">Cargando sprints, proyectos y tareas...</span>
        <BrutalSkeleton variant="card" className="min-h-[180px]" />
        <div className="grid gap-6 lg:grid-cols-[1fr_1.2fr]">
          <BrutalSkeleton variant="card" className="min-h-[420px]" />
          <BrutalSkeleton variant="card" className="min-h-[420px]" />
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <section className="brutal-card-lg bg-[var(--accent-violet)] p-5 text-[#0D0D0D] sm:p-6">
        <span className="brutal-badge bg-[#0D0D0D] text-[#B993F5]">
          US-12 · US-13 · US-14 · US-15 · SPRINT GLOBAL
        </span>
        <h1 className="mt-2 text-2xl font-extrabold sm:text-3xl">
          Sprint Planning y Ciclo de Vida
        </h1>
        <p className="mt-1 text-sm font-medium text-[#0D0D0D]/90">
          Un sprint global agrupa tareas de varios proyectos no archivados.
          Planifica el borrador, activa con snapshot de capacidad y cierra con
          rollover, reporte y retrospectiva.
        </p>
        <div className="mt-4 flex flex-wrap gap-2">
          <span className="brutal-badge bg-[#FFFFFF] text-[#0D0D0D]">
            {sprints.length} sprints
          </span>
          <span className="brutal-badge bg-[#FFFFFF] text-[#0D0D0D]">
            {sprints.filter((sprint) => sprint.status === 'active').length}{' '}
            activo
          </span>
          <span className="brutal-badge bg-[#FFFFFF] text-[#0D0D0D]">
            {visibleProjects.length} proyectos visibles
          </span>
        </div>
      </section>

      {loadError && (
        <div
          role="alert"
          className="flex flex-wrap items-center justify-between gap-3 border-[3px] border-[var(--border-color)] bg-[var(--accent-coral)] p-4 text-[#0D0D0D]"
        >
          <span className="flex items-center gap-2 text-sm font-bold">
            <AlertTriangle className="h-5 w-5 shrink-0" />
            {loadError}
          </span>
          <button
            type="button"
            onClick={() => void loadData()}
            className="brutal-btn bg-[#FFFFFF] px-3 py-1.5 text-xs text-[#0D0D0D]"
          >
            <RefreshCw className="h-3.5 w-3.5" />
            <span>Reintentar</span>
          </button>
        </div>
      )}

      <div className="grid gap-6 lg:grid-cols-[1fr_1.2fr]">
        <section className="brutal-card space-y-3 p-5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-xl font-extrabold">Sprints</h2>
            <button
              type="button"
              onClick={resetForm}
              className="brutal-btn brutal-btn-secondary px-3 py-1.5 text-xs"
            >
              <Plus className="h-3.5 w-3.5" />
              <span>Nuevo sprint</span>
            </button>
          </div>

          {sprints.length === 0 ? (
            <p className="border-2 border-dashed border-[var(--border-color)] bg-[var(--bg-surface-muted)] p-5 text-center text-sm brutal-text-muted">
              Todavía no hay sprints. Crea el primero con nombre, objetivo,
              fechas y tareas comprometidas.
            </p>
          ) : (
            <ul className="space-y-3">
              {sprints.map((sprint) => {
                const selected = sprint.id === selectedId;
                const points = sprint.tasks.reduce(
                  (total, task) => total + task.storyPoints,
                  0
                );
                const hours =
                  Math.round(
                    sprint.tasks.reduce(
                      (total, task) => total + task.estimatedHours,
                      0
                    ) * 100
                  ) / 100;
                return (
                  <li key={sprint.id}>
                    <button
                      type="button"
                      onClick={() => setSelectedId(sprint.id)}
                      aria-pressed={selected}
                      className={`brutal-card w-full p-3.5 text-left transition-transform hover:-translate-y-0.5 ${
                        selected
                          ? 'bg-[var(--accent-yellow)] text-[#0D0D0D]'
                          : 'bg-[var(--bg-surface-muted)]'
                      }`}
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="text-sm font-extrabold">
                          {sprint.name}
                        </span>
                        <span className="brutal-badge bg-[#0D0D0D] text-[#FFE500]">
                          {STATUS_LABEL[sprint.status]}
                        </span>
                      </div>
                      <p className="mt-1 font-mono text-[11px] font-bold">
                        {sprint.startDate} → {sprint.endDate} ·{' '}
                        {sprint.tasks.length} tareas · {points} SP · {hours} h
                      </p>
                      <p className="mt-1 line-clamp-2 text-xs brutal-text-muted">
                        {sprint.goal}
                      </p>
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </section>

        <section className="brutal-card space-y-4 p-5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-xl font-extrabold">
              {editingId ? 'Editar borrador' : 'Nuevo sprint global'}
            </h2>
            {editingId && (
              <button
                type="button"
                onClick={resetForm}
                className="brutal-btn brutal-btn-secondary px-3 py-1.5 text-xs"
              >
                <XCircle className="h-3.5 w-3.5" />
                <span>Cancelar edición</span>
              </button>
            )}
          </div>

          {formError && (
            <p
              role="alert"
              className="border-[3px] border-[var(--border-color)] bg-[var(--accent-coral)] p-3 text-xs font-bold text-[#0D0D0D]"
            >
              {formError}
            </p>
          )}

          <form onSubmit={submitForm} className="space-y-4">
            <div>
              <label
                htmlFor="sprint-name"
                className="mb-1 block font-mono text-xs font-bold uppercase"
              >
                Nombre del sprint
              </label>
              <input
                id="sprint-name"
                type="text"
                value={name}
                onChange={(event) => setName(event.target.value)}
                maxLength={120}
                className="brutal-input py-2 text-sm font-semibold"
              />
            </div>

            <div>
              <label
                htmlFor="sprint-goal"
                className="mb-1 block font-mono text-xs font-bold uppercase"
              >
                Sprint Goal
              </label>
              <textarea
                id="sprint-goal"
                rows={2}
                value={goal}
                onChange={(event) => setGoal(event.target.value)}
                maxLength={500}
                className="brutal-input text-sm"
              />
            </div>

            <div className="grid gap-3 sm:grid-cols-2">
              <div>
                <label
                  htmlFor="sprint-start"
                  className="mb-1 block font-mono text-xs font-bold uppercase"
                >
                  Fecha de inicio
                </label>
                <input
                  id="sprint-start"
                  type="date"
                  value={startDate}
                  onChange={(event) => setStartDate(event.target.value)}
                  className="brutal-input py-2 text-sm font-semibold"
                />
              </div>
              <div>
                <label
                  htmlFor="sprint-end"
                  className="mb-1 block font-mono text-xs font-bold uppercase"
                >
                  Fecha de fin
                </label>
                <input
                  id="sprint-end"
                  type="date"
                  value={endDate}
                  onChange={(event) => setEndDate(event.target.value)}
                  className="brutal-input py-2 text-sm font-semibold"
                />
              </div>
            </div>

            <fieldset className="space-y-2">
              <legend className="mb-1 block font-mono text-xs font-bold uppercase">
                Tareas comprometidas ({taskIds.length})
              </legend>
              {taskGroups.length === 0 ? (
                <p className="text-xs brutal-text-muted">
                  No hay tareas elegibles en proyectos no archivados.
                </p>
              ) : (
                taskGroups.map((group) => (
                  <div
                    key={group.project.id}
                    className="border-2 border-[var(--border-color)] bg-[var(--bg-surface-muted)] p-3"
                  >
                    <p className="font-mono text-[11px] font-extrabold uppercase">
                      {group.project.name} ·{' '}
                      {CONTEXT_LABEL[group.project.contextTag]}
                    </p>
                    <ul className="mt-2 space-y-1.5">
                      {group.tasks.map((task) => {
                        const checked = taskIds.includes(task.id);
                        return (
                          <li key={task.id}>
                            <label className="flex cursor-pointer items-start gap-2 text-xs font-semibold">
                              <input
                                type="checkbox"
                                checked={checked}
                                onChange={() => toggleTask(task.id)}
                                className="mt-0.5 h-4 w-4 accent-[var(--accent-cyan)]"
                              />
                              <span>
                                {task.title}
                                <span className="ml-1 font-mono text-[10px] brutal-text-muted">
                                  {task.storyPoints} SP · {task.estimatedHours} h
                                  {task.status === 'done' ? ' · completada' : ''}
                                </span>
                              </span>
                            </label>
                          </li>
                        );
                      })}
                    </ul>
                  </div>
                ))
              )}
            </fieldset>

            <button
              type="submit"
              disabled={saving}
              className="brutal-btn brutal-btn-primary w-full py-3 text-sm"
            >
              {saving ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <Plus className="h-4 w-4" />
              )}
              <span>
                {saving
                  ? 'Guardando...'
                  : editingId
                    ? 'Guardar borrador'
                    : 'Crear sprint en borrador'}
              </span>
            </button>
          </form>
        </section>
      </div>

      {selectedSprint && (
        <section className="brutal-card space-y-4 p-5">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="text-xl font-extrabold">{selectedSprint.name}</h2>
                <span className="brutal-badge bg-[#0D0D0D] text-[#FFE500]">
                  {STATUS_LABEL[selectedSprint.status]}
                </span>
              </div>
              <p className="mt-1 flex flex-wrap items-center gap-2 font-mono text-[11px] font-bold brutal-text-muted">
                <CalendarDays className="h-3.5 w-3.5" />
                <span>
                  {selectedSprint.startDate} → {selectedSprint.endDate}
                </span>
                <span>· Activado: {formatDateTime(selectedSprint.activatedAt)}</span>
                <span>· Cerrado: {formatDateTime(selectedSprint.closedAt)}</span>
              </p>
              <p className="mt-2 flex items-start gap-2 text-sm font-semibold">
                <Target className="mt-0.5 h-4 w-4 shrink-0" />
                <span>{selectedSprint.goal}</span>
              </p>
            </div>

            <div className="flex flex-wrap gap-2">
              {selectedSprint.status === 'draft' && (
                <>
                  <button
                    type="button"
                    onClick={() => startEdit(selectedSprint)}
                    className="brutal-btn brutal-btn-secondary px-3 py-1.5 text-xs"
                  >
                    <Pencil className="h-3.5 w-3.5" />
                    <span>Editar borrador</span>
                  </button>
                  <button
                    type="button"
                    disabled={activatingId === selectedSprint.id}
                    onClick={() => void activate(selectedSprint)}
                    className="brutal-btn brutal-btn-lime px-3 py-1.5 text-xs"
                  >
                    {activatingId === selectedSprint.id ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <Play className="h-3.5 w-3.5" />
                    )}
                    <span>Activar sprint</span>
                  </button>
                </>
              )}
              {selectedSprint.status === 'active' && (
                <button
                  type="button"
                  onClick={() => {
                    setCloseTarget(selectedSprint.id);
                    setCloseError(null);
                  }}
                  aria-expanded={closeTarget === selectedSprint.id}
                  aria-controls="sprint-close-confirm"
                  className="brutal-btn brutal-btn-danger px-3 py-1.5 text-xs"
                >
                  <Flag className="h-3.5 w-3.5" />
                  <span>Cerrar sprint</span>
                </button>
              )}
            </div>
          </div>

          {actionError && (
            <p
              role="alert"
              className="border-[3px] border-[var(--border-color)] bg-[var(--accent-coral)] p-3 text-xs font-bold text-[#0D0D0D]"
            >
              {actionError}
            </p>
          )}

          {selectedSprint.capacitySnapshot && (
            <div className="border-[3px] border-[var(--border-color)] bg-[var(--bg-surface-muted)] p-4">
              <p className="font-mono text-[11px] font-extrabold uppercase">
                Capacidad semanal capturada ·{' '}
                {formatDateTime(selectedSprint.capacitySnapshot.capturedAt)}
              </p>
              <p className="mt-1 text-sm font-extrabold">
                {formatHours(
                  selectedSprint.capacitySnapshot.totalWeeklyAvailableHours
                )}{' '}
                disponibles por semana
              </p>
              <ul className="mt-2 grid gap-1 font-mono text-[11px] font-bold sm:grid-cols-2">
                {(
                  Object.keys(CONTEXT_LABEL) as ProjectContextTag[]
                ).map((context) => (
                  <li key={context}>
                    {CONTEXT_LABEL[context]}:{' '}
                    {formatHours(
                      selectedSprint.capacitySnapshot!.weeklyWorkHoursByContext[
                        context
                      ]
                    )}
                  </li>
                ))}
              </ul>
              <p className="mt-2 text-xs brutal-text-muted">
                {selectedSprint.capacitySnapshot.note}
              </p>
            </div>
          )}

          {selectedSprint.commitment && (
            <div className="border-[3px] border-[var(--border-color)] bg-[var(--bg-surface)] p-4">
              <p className="font-mono text-[11px] font-extrabold uppercase">
                Compromiso del sprint
              </p>
              <p className="mt-1 text-sm font-extrabold">
                {selectedSprint.commitment.totalStoryPoints} SP ·{' '}
                {formatHours(selectedSprint.commitment.totalEstimatedHours)}{' '}
                estimadas
              </p>
              <p className="mt-1 text-xs font-bold">
                Estimación del periodo:{' '}
                {formatHours(
                  selectedSprint.commitment.weeklyReference
                    .totalPeriodCapacityHours
                )}{' '}
                en{' '}
                {selectedSprint.commitment.weeklyReference.sprintDays} días
                inclusivos.
              </p>
              <ul className="mt-2 grid gap-1 font-mono text-[11px] font-bold sm:grid-cols-2">
                {(
                  Object.keys(CONTEXT_LABEL) as ProjectContextTag[]
                ).map((context) => (
                  <li key={context}>
                    {CONTEXT_LABEL[context]}:{' '}
                    {formatHours(
                      selectedSprint.commitment!.weeklyReference
                        .periodCapacityHoursByContext[context]
                    )}{' '}
                    de periodo ·{' '}
                    {formatHours(
                      selectedSprint.commitment!.hoursByContext[context]
                    )}{' '}
                    comprometidas
                  </li>
                ))}
              </ul>
              {selectedSprint.commitment.weeklyReference
                .exceedsWeeklyReference && (
                <p className="mt-2 flex items-start gap-2 border-2 border-[var(--border-color)] bg-[var(--accent-yellow)] p-2 text-xs font-bold text-[#0D0D0D]">
                  <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0" />
                  <span>
                    El compromiso supera la referencia semanal en algún
                    contexto. Es solo una referencia: no se afirma
                    sobrecapacidad del periodo.
                  </span>
                </p>
              )}
              <p className="mt-2 text-xs brutal-text-muted">
                {selectedSprint.commitment.weeklyReference.note}
              </p>
            </div>
          )}

          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-left text-xs">
              <caption className="mb-2 text-left font-mono text-[11px] font-extrabold uppercase">
                Tareas del sprint ({selectedSprint.tasks.length})
              </caption>
              <thead>
                <tr className="border-b-[3px] border-[var(--border-color)] font-mono text-[10px] uppercase">
                  <th scope="col" className="p-2">Tarea</th>
                  <th scope="col" className="p-2">Proyecto</th>
                  <th scope="col" className="p-2">Contexto</th>
                  <th scope="col" className="p-2">SP</th>
                  <th scope="col" className="p-2">Horas</th>
                  <th scope="col" className="p-2">Al activar</th>
                  <th scope="col" className="p-2">Al cerrar</th>
                </tr>
              </thead>
              <tbody>
                {selectedSprint.tasks.map((task) => (
                  <tr
                    key={task.taskId}
                    className="border-b-2 border-[var(--border-color)]"
                  >
                    <td className="p-2 font-bold">{task.title}</td>
                    <td className="p-2">{task.projectName}</td>
                    <td className="p-2">{CONTEXT_LABEL[task.contextTag]}</td>
                    <td className="p-2 font-mono">{task.storyPoints}</td>
                    <td className="p-2 font-mono">{task.estimatedHours}</td>
                    <td className="p-2 font-mono">{task.statusAtActivation}</td>
                    <td className="p-2 font-mono">
                      {task.statusAtClose ?? 'Sin cerrar'}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {closeTarget === selectedSprint.id && (
            <div
              id="sprint-close-confirm"
              role="alertdialog"
              aria-label="Confirmar cierre del sprint"
              className="border-[3px] border-[var(--border-color)] bg-[var(--accent-coral)] p-4 text-[#0D0D0D] space-y-3"
            >
              <p className="flex items-start gap-2 text-sm font-extrabold">
                <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0" />
                <span>
                  Cerrar «{selectedSprint.name}» congela los estados y genera el
                  reporte. No se puede reabrir.
                </span>
              </p>
              {closeError && (
                <p role="alert" className="text-xs font-bold">
                  {closeError}
                </p>
              )}
              <label className="flex items-center gap-2 text-xs font-bold">
                <input
                  type="checkbox"
                  checked={rollover}
                  onChange={(event) => setRollover(event.target.checked)}
                  className="h-4 w-4 accent-[#0D0D0D]"
                />
                <span>
                  Crear sprint de rollover con las tareas sin terminar
                </span>
              </label>
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  disabled={closing}
                  onClick={() => void closeSprint(selectedSprint)}
                  className="brutal-btn bg-[#0D0D0D] px-3 py-1.5 text-xs text-[#FFE500]"
                >
                  {closing ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <CheckCircle2 className="h-3.5 w-3.5" />
                  )}
                  <span>Confirmar cierre</span>
                </button>
                <button
                  type="button"
                  disabled={closing}
                  onClick={() => {
                    setCloseTarget(null);
                    setCloseError(null);
                  }}
                  className="brutal-btn bg-[#FFFFFF] px-3 py-1.5 text-xs text-[#0D0D0D]"
                >
                  <XCircle className="h-3.5 w-3.5" />
                  <span>Cancelar</span>
                </button>
              </div>
            </div>
          )}
        </section>
      )}

      {selectedSprint?.report && (
        <section className="brutal-card space-y-4 p-5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-xl font-extrabold">
              Reporte de Sprint Review y Retrospectiva
            </h2>
            <span className="brutal-badge bg-[#0D0D0D] text-[#FFE500]">
              {STATUS_LABEL[selectedSprint.report.status]} ·{' '}
              {formatDateTime(selectedSprint.report.generatedAt)}
            </span>
          </div>

          <p className="border-2 border-[var(--border-color)] bg-[var(--bg-surface-muted)] p-3 text-xs font-semibold brutal-text-muted">
            {selectedSprint.report.dailySnapshot.associationNote}
          </p>

          <div className="grid gap-4 md:grid-cols-2">
            <div className="border-[3px] border-[var(--border-color)] p-4">
              <p className="font-mono text-[11px] font-extrabold uppercase">
                Logros declarados ({selectedSprint.report.achievements.length})
              </p>
              {selectedSprint.report.achievements.length === 0 ? (
                <p className="mt-2 text-xs brutal-text-muted">
                  Sin logros declarados en los dailies del intervalo.
                </p>
              ) : (
                <ul className="mt-2 space-y-2 text-xs">
                  {selectedSprint.report.achievements.map((entry) => (
                    <li key={`${entry.checkinId}-${entry.dateIso}`}>
                      <span className="brutal-badge bg-[var(--accent-lime)] text-[#0D0D0D]">
                        {entry.dateIso} · {entry.source === 'ai' ? 'IA' : 'SM OFFLINE'}
                      </span>
                      <p className="mt-1 font-semibold">{entry.text}</p>
                    </li>
                  ))}
                </ul>
              )}
            </div>

            <div className="border-[3px] border-[var(--border-color)] p-4">
              <p className="font-mono text-[11px] font-extrabold uppercase">
                Bloqueos declarados ({selectedSprint.report.blockers.length})
              </p>
              {selectedSprint.report.blockers.length === 0 ? (
                <p className="mt-2 text-xs brutal-text-muted">
                  Sin bloqueos declarados en los dailies del intervalo.
                </p>
              ) : (
                <ul className="mt-2 space-y-2 text-xs">
                  {selectedSprint.report.blockers.map((entry) => (
                    <li key={`${entry.checkinId}-${entry.dateIso}`}>
                      <span className="brutal-badge bg-[var(--accent-coral)] text-[#0D0D0D]">
                        {entry.dateIso} · {entry.source === 'ai' ? 'IA' : 'SM OFFLINE'}
                      </span>
                      <p className="mt-1 font-semibold">{entry.text}</p>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </div>

          <div className="grid gap-4 md:grid-cols-2">
            <div className="border-[3px] border-[var(--border-color)] p-4">
              <p className="font-mono text-[11px] font-extrabold uppercase">
                Acciones aplicadas (
                {selectedSprint.report.actions.applied.length})
              </p>
              {selectedSprint.report.actions.applied.length === 0 ? (
                <p className="mt-2 text-xs brutal-text-muted">
                  Ninguna acción aplicada en el intervalo.
                </p>
              ) : (
                <ul className="mt-2 space-y-1.5 text-xs font-semibold">
                  {selectedSprint.report.actions.applied.map((entry) => (
                    <li key={entry.actionId}>
                      {entry.dateIso} · {entry.title}
                    </li>
                  ))}
                </ul>
              )}
            </div>

            <div className="border-[3px] border-[var(--border-color)] p-4">
              <p className="font-mono text-[11px] font-extrabold uppercase">
                Acciones descartadas (
                {selectedSprint.report.actions.discarded.length})
              </p>
              {selectedSprint.report.actions.discarded.length === 0 ? (
                <p className="mt-2 text-xs brutal-text-muted">
                  Ninguna acción descartada en el intervalo.
                </p>
              ) : (
                <ul className="mt-2 space-y-1.5 text-xs font-semibold">
                  {selectedSprint.report.actions.discarded.map((entry) => (
                    <li key={entry.actionId}>
                      {entry.dateIso} · {entry.title}
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-left text-xs">
              <caption className="mb-2 text-left font-mono text-[11px] font-extrabold uppercase">
                Evolución diaria ({selectedSprint.report.dailyEvolution.length})
              </caption>
              <thead>
                <tr className="border-b-[3px] border-[var(--border-color)] font-mono text-[10px] uppercase">
                  <th scope="col" className="p-2">Fecha</th>
                  <th scope="col" className="p-2">Fuente</th>
                  <th scope="col" className="p-2">Energía</th>
                  <th scope="col" className="p-2">Timebox (s)</th>
                  <th scope="col" className="p-2">Bloqueos</th>
                  <th scope="col" className="p-2">Aplicadas</th>
                  <th scope="col" className="p-2">Descartadas</th>
                  <th scope="col" className="p-2">Asociación</th>
                </tr>
              </thead>
              <tbody>
                {selectedSprint.report.dailyEvolution.map((point) => (
                  <tr
                    key={point.checkinId}
                    className="border-b-2 border-[var(--border-color)]"
                  >
                    <td className="p-2 font-mono">{point.dateIso}</td>
                    <td className="p-2">
                      {point.source === 'ai' ? 'IA' : 'SM OFFLINE'}
                    </td>
                    <td className="p-2 font-mono">{point.energyLevel}/5</td>
                    <td className="p-2 font-mono">{point.timeboxSeconds}</td>
                    <td className="p-2">
                      {point.blockersReported ? 'Sí' : 'No'}
                    </td>
                    <td className="p-2 font-mono">{point.actionsApplied}</td>
                    <td className="p-2 font-mono">{point.actionsDiscarded}</td>
                    <td className="p-2">
                      {resolveDailyAssociationLabel(
                        selectedSprint.report?.dailySnapshot?.checkins,
                        point.checkinId
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <div className="border-[3px] border-[var(--border-color)] bg-[var(--bg-surface-muted)] p-4 space-y-3">
            <p className="font-mono text-[11px] font-extrabold uppercase">
              Retrospectiva · indicios y propuestas
            </p>
            <p className="text-xs brutal-text-muted">
              {selectedSprint.report.retro.note}
            </p>
            <ul className="space-y-1.5 text-xs font-semibold">
              {selectedSprint.report.retro.signals.map((signal) => (
                <li key={`${signal.kind}-${signal.source}`}>
                  <span className="brutal-badge bg-[#0D0D0D] text-[#FFE500]">
                    {signal.kind === 'reported_blocker'
                      ? 'BLOQUEO'
                      : 'SIN TERMINAR'}
                  </span>{' '}
                  {signal.label} · {signal.note}
                </li>
              ))}
            </ul>
            <ul className="space-y-2">
              {selectedSprint.report.retro.proposals.map((proposal) => (
                <li
                  key={proposal.id}
                  className="border-2 border-[var(--border-color)] bg-[var(--bg-surface)] p-3"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-xs font-extrabold">
                      {proposal.title}
                    </span>
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="brutal-badge bg-[var(--accent-coral)] text-[#0D0D0D]">
                        {proposal.status === 'pending'
                          ? 'PENDIENTE EN REPORTE CONGELADO'
                          : 'TAREA AL CONFIRMAR'}
                      </span>
                      <button
                        type="button"
                        onClick={() => {
                          setImprovementProposalId(proposal.id);
                          setImprovementTitle(proposal.title);
                          setImprovementError(null);
                        }}
                        className="brutal-btn bg-[#FFFFFF] px-2 py-1 text-[10px] text-[#0D0D0D]"
                      >
                        <Pencil className="h-3 w-3" />
                        <span>Editar y aplicar</span>
                      </button>
                    </div>
                  </div>
                  <p className="mt-1 text-xs brutal-text-muted">
                    {proposal.instruction}
                  </p>
                </li>
              ))}
            </ul>
            <form
              onSubmit={applyImprovement}
              className="space-y-2 border-2 border-[var(--border-color)] bg-[var(--bg-surface)] p-3"
            >
              <p className="font-mono text-[11px] font-extrabold uppercase">
                Convertir propuesta en tarea de backlog
              </p>
              <p className="text-xs brutal-text-muted">
                {improvementProposalId
                  ? `Propuesta seleccionada: ${improvementProposalId}`
                  : 'Selecciona una propuesta, elige proyecto y confirma para crear la tarea.'}
              </p>
              <p className="text-xs brutal-text-muted">
                Las aplicaciones se registran fuera del reporte congelado y no
                lo modifican.
              </p>
              <div>
                <label
                  htmlFor="improvement-project"
                  className="mb-1 block font-mono text-[11px] font-bold uppercase"
                >
                  Proyecto destino
                </label>
                <select
                  id="improvement-project"
                  value={improvementProjectId}
                  onChange={(event) =>
                    setImprovementProjectId(event.target.value)
                  }
                  className="brutal-input py-2 text-xs font-semibold"
                >
                  <option value="">Selecciona un proyecto no archivado</option>
                  {improvementProjects.map((project) => (
                    <option key={project.id} value={project.id}>
                      {project.name}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label
                  htmlFor="improvement-title"
                  className="mb-1 block font-mono text-[11px] font-bold uppercase"
                >
                  Título de la tarea
                </label>
                <input
                  id="improvement-title"
                  type="text"
                  value={improvementTitle}
                  onChange={(event) => setImprovementTitle(event.target.value)}
                  maxLength={160}
                  className="brutal-input py-2 text-xs font-semibold"
                />
              </div>
              {improvementError && (
                <p role="alert" className="text-xs font-bold">
                  {improvementError}
                </p>
              )}
              <button
                type="submit"
                disabled={improvementSaving}
                className="brutal-btn bg-[var(--accent-lime)] px-3 py-1.5 text-xs text-[#0D0D0D]"
              >
                {improvementSaving ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <Plus className="h-3.5 w-3.5" />
                )}
                <span>
                  {improvementSaving
                    ? 'Creando...'
                    : 'Crear tarea de backlog'}
                </span>
              </button>
              {improvementResult && (
                <p className="text-xs font-bold">
                  {improvementResult.created ? 'Creada' : 'Ya existente'} ·{' '}
                  {improvementResult.application.taskCode} ·{' '}
                  {improvementResult.application.taskTitle} ·{' '}
                  {improvementResult.application.projectName}
                </p>
              )}
              {improvements.length > 0 && (
                <ul className="space-y-1 text-xs font-semibold">
                  {improvements.map((item) => (
                    <li key={item.id}>
                      {item.proposalId} → {item.taskCode} · {item.taskTitle}
                    </li>
                  ))}
                </ul>
              )}
            </form>
            {selectedSprint.report.retro.oneClickImprovement && (
              <p className="font-mono text-[11px] font-bold">
                Reporte congelado · Mejora en un clic:{' '}
                {selectedSprint.report.retro.oneClickImprovement}
              </p>
            )}
          </div>

          <div className="grid gap-4 md:grid-cols-2">
            <div className="border-[3px] border-[var(--border-color)] p-4">
              <p className="font-mono text-[11px] font-extrabold uppercase">
                Velocidad · {selectedSprint.report.metrics.velocity.state}
              </p>
              <p className="mt-1 text-sm font-extrabold">
                {selectedSprint.report.metrics.velocity.state === 'known'
                  ? `${selectedSprint.report.metrics.velocity.completedStoryPoints} SP completados de ${selectedSprint.report.metrics.velocity.committedStoryPoints} SP comprometidos`
                  : 'Desconocido'}
              </p>
              <p className="mt-1 text-xs brutal-text-muted">
                {selectedSprint.report.metrics.velocity.note}
              </p>
              <p className="mt-1 font-mono text-[11px] font-bold">
                Tareas sin estado al cierre:{' '}
                {selectedSprint.report.metrics.velocity.unknownTasks}
              </p>
            </div>

            <div className="border-[3px] border-[var(--border-color)] p-4">
              <p className="font-mono text-[11px] font-extrabold uppercase">
                Capacidad semanal planificada
              </p>
              <p className="mt-1 text-sm font-extrabold">
                {formatMetricHours(
                  selectedSprint.report.metrics.weeklyCapacity
                )}
              </p>
              <p className="mt-1 text-xs brutal-text-muted">
                {selectedSprint.report.metrics.weeklyCapacity.note}
              </p>
            </div>

            {(
              [
                ['Burndown', selectedSprint.report.metrics.burndown],
                ['Timebox', selectedSprint.report.metrics.timebox],
                ['Balance vida/trabajo', selectedSprint.report.metrics.lifeBalance],
              ] as const
            ).map(([label, metric]) => (
              <div
                key={label}
                className="border-[3px] border-[var(--border-color)] p-4"
              >
                <p className="font-mono text-[11px] font-extrabold uppercase">
                  {label} · {metric.state}
                </p>
                <p className="mt-1 text-sm font-extrabold">
                  {formatMetricByLabel(label, metric)}
                </p>
                <p className="mt-1 text-xs brutal-text-muted">{metric.note}</p>
              </div>
            ))}
          </div>

          <div className="border-[3px] border-[var(--border-color)] p-4">
            <p className="font-mono text-[11px] font-extrabold uppercase">
              Burndown diario · SP pendientes de alcance comprometido (
              {selectedSprint.report.metrics.burndownSeries.length})
            </p>
            {selectedSprint.report.metrics.burndownSeries.length === 0 ? (
              <p className="mt-2 text-xs brutal-text-muted">
                Sin serie: el sprint no tiene snapshot de activación con
                cobertura identificable.
              </p>
            ) : (
              <div className="mt-2 overflow-x-auto">
                <table className="w-full border-collapse text-left text-xs">
                  <thead>
                    <tr className="border-b-[3px] border-[var(--border-color)] font-mono text-[10px] uppercase">
                      <th scope="col" className="p-2">Fecha (UTC)</th>
                      <th scope="col" className="p-2">Estado</th>
                      <th scope="col" className="p-2">SP pendientes</th>
                      <th scope="col" className="p-2">SP completados</th>
                      <th scope="col" className="p-2">Eventos</th>
                    </tr>
                  </thead>
                  <tbody>
                    {selectedSprint.report.metrics.burndownSeries.map((point) => (
                      <tr
                        key={point.dateIso}
                        className="border-b-2 border-[var(--border-color)]"
                      >
                        <td className="p-2 font-mono">{point.dateIso}</td>
                        <td className="p-2">{point.state}</td>
                        <td className="p-2 font-mono">
                          {point.pendingStoryPoints ?? 'Desconocido'}
                        </td>
                        <td className="p-2 font-mono">
                          {point.completedStoryPoints ?? 'Desconocido'}
                        </td>
                        <td className="p-2 font-mono">{point.events}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
            <p className="mt-2 text-xs brutal-text-muted">
              {selectedSprint.report.metrics.burndown.note}
            </p>
          </div>

          <div className="border-[3px] border-[var(--border-color)] p-4">
            <p className="font-mono text-[11px] font-extrabold uppercase">
              Serie de velocidad ({selectedSprint.report.metrics.velocitySeries.length})
            </p>
            {selectedSprint.report.metrics.velocitySeries.length === 0 ? (
              <p className="mt-2 text-xs brutal-text-muted">
                Sin sprints cerrados previos en la serie.
              </p>
            ) : (
              <ul className="mt-2 space-y-1.5 text-xs font-semibold">
                {selectedSprint.report.metrics.velocitySeries.map((point) => (
                  <li key={point.sprintId}>
                    {point.sprintName} · {point.state} ·{' '}
                    {point.completedStoryPoints}/{point.committedStoryPoints} SP
                    · {formatDateTime(point.closedAt)}
                  </li>
                ))}
              </ul>
            )}
          </div>

          <div className="border-[3px] border-[var(--border-color)] bg-[var(--accent-yellow)] p-4 text-[#0D0D0D]">
            <p className="font-mono text-[11px] font-extrabold uppercase">
              Pendiente ({selectedSprint.report.pending.length})
            </p>
            <ul className="mt-2 space-y-1 text-xs font-semibold">
              {selectedSprint.report.pending.map((item) => (
                <li key={item} className="flex items-start gap-2">
                  <CircleSlash className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                  <span>{item}</span>
                </li>
              ))}
            </ul>
          </div>
        </section>
      )}
    </div>
  );
}
