import crypto from 'node:crypto';
import { z } from 'zod';
import type {
  AiConfig,
  DailyProposedAction,
  LifeScheduleBlock,
  Priority,
  ProjectWithCounts,
  ScheduleCapacitySummary,
  Task,
  TaskStatus,
  WipSummary,
} from '@/types/scrum';
import { AiOfflineError, chatStructured } from './client';
import { PrioritySchema, TaskStatusSchema } from './po-agent';

const RawProposedActionSchema = z.object({
  type: z.enum(['move_task', 'create_task', 'reprioritize', 'split_task']),
  title: z.string().min(3),
  rationale: z.string().min(3),
  taskId: z.string().optional(),
  targetStatus: TaskStatusSchema.optional(),
  targetColumnId: z.string().nullable().optional(),
  targetPriority: PrioritySchema.optional(),
  newTask: z
    .object({
      projectId: z.string().min(1),
      title: z.string().min(2),
      description: z.string().default(''),
      priority: PrioritySchema.default('medium'),
      storyPoints: z.number().int().min(1).max(13).default(2),
      estimatedHours: z.number().min(0.25).max(40).default(1),
      status: TaskStatusSchema.default('todo'),
    })
    .optional(),
});

const SmDailyResponseSchema = z.object({
  smSummary: z.string().min(5),
  proposedActions: z.array(RawProposedActionSchema).max(5),
});

function makeActionId(): string {
  return `act_${crypto.randomUUID().slice(0, 8)}`;
}

const DAY_NAMES_ES = [
  'Lunes',
  'Martes',
  'Miércoles',
  'Jueves',
  'Viernes',
  'Sábado',
  'Domingo',
];

function getTodayScheduleOverview(blocks: LifeScheduleBlock[]): {
  dayName: string;
  protectedText: string;
  workHoursToday: number;
} {
  const todayIdx = (new Date().getDay() + 6) % 7;
  const todayBlocks = blocks.filter((b) => b.dayOfWeek === todayIdx);
  const protectedBlocks = todayBlocks.filter((b) => b.isProtected);
  const workBlocks = todayBlocks.filter((b) => !b.isProtected);

  const toMin = (hhmm: string) => {
    const [h, m] = hhmm.split(':').map((n) => Number.parseInt(n, 10));
    return (h || 0) * 60 + (m || 0);
  };

  let workMinutes = 0;
  for (const b of workBlocks) {
    const s = toMin(b.startTime);
    let e = toMin(b.endTime);
    if (e <= s) e += 24 * 60;
    workMinutes += e - s;
  }

  return {
    dayName: DAY_NAMES_ES[todayIdx] ?? 'Hoy',
    protectedText:
      protectedBlocks
        .map((b) => `${b.label} (${b.startTime}-${b.endTime})`)
        .join(', ') || 'Sin bloques protegidos hoy',
    workHoursToday: Math.round((workMinutes / 60) * 100) / 100,
  };
}

export function buildFallbackDailyAnalysis(params: {
  projectId: string | null;
  projects: ProjectWithCounts[];
  tasks: Task[];
  wipSummary: WipSummary;
  scheduleBlocks: LifeScheduleBlock[];
  capacitySummary: ScheduleCapacitySummary;
  didYesterday: string;
  doingToday: string;
  blockers: string;
  energyLevel: number;
}): { smSummary: string; proposedActions: DailyProposedAction[] } {
  const {
    projectId,
    projects,
    tasks,
    wipSummary,
    scheduleBlocks,
    capacitySummary,
    blockers,
    energyLevel,
  } = params;

  const scheduleToday = getTodayScheduleOverview(scheduleBlocks);
  const inProgress = tasks.filter((t) => t.status === 'in_progress');
  const todo = tasks.filter((t) => t.status === 'todo');
  const blocked = tasks.filter((t) => t.status === 'blocked');

  const proposedActions: DailyProposedAction[] = [];

  // 1. If WIP has free slot and energy >= 3, suggest pulling highest priority todo
  const priorityWeight: Record<Priority, number> = {
    critical: 4,
    high: 3,
    medium: 2,
    low: 1,
  };
  const sortedTodo = [...todo].sort(
    (a, b) => priorityWeight[b.priority] - priorityWeight[a.priority]
  );

  if (
    wipSummary.inProgressCount < wipSummary.wipLimit &&
    sortedTodo.length > 0 &&
    energyLevel >= 2
  ) {
    const candidate = sortedTodo[0];
    proposedActions.push({
      id: makeActionId(),
      type: 'move_task',
      title: `Iniciar "${candidate.code}: ${candidate.title}" (${candidate.estimatedHours}h)`,
      rationale: `Tienes hueco en WIP (${wipSummary.inProgressCount}/${wipSummary.wipLimit}) y ${scheduleToday.workHoursToday}h de trabajo hoy sin tocar bloques protegidos.`,
      status: 'pending',
      taskId: candidate.id,
      targetStatus: 'in_progress',
    });
  }

  // 2. If there is a heavy task (>3h) or low energy, suggest splitting
  const heavyTask = [...inProgress, ...sortedTodo].find(
    (t) => t.estimatedHours >= 4
  );
  const defaultProjectId =
    projectId ?? heavyTask?.projectId ?? projects[0]?.id ?? null;

  if (heavyTask && defaultProjectId) {
    proposedActions.push({
      id: makeActionId(),
      type: 'split_task',
      title: `Dividir "${heavyTask.code}" en un primer entregable de 1.5h`,
      rationale:
        energyLevel <= 2
          ? `Con energía ${energyLevel}/5 conviene acotar "${heavyTask.title}" (${heavyTask.estimatedHours}h) a un paso manejable hoy.`
          : `Descomponer tareas de ${heavyTask.estimatedHours}h reduce el riesgo de bloqueo y respeta tus franjas horarias.`,
      status: 'pending',
      taskId: heavyTask.id,
      newTask: {
        projectId: heavyTask.projectId,
        title: `[Paso 1] ${heavyTask.title}`,
        description: `Sub-entregable inicial acotado desde ${heavyTask.code}.`,
        priority: heavyTask.priority,
        storyPoints: 1,
        estimatedHours: 1.5,
        status: 'todo',
      },
    });
  }

  // 3. If blockers reported or blocked tasks exist, suggest action
  if (blockers.trim().length > 3 && defaultProjectId) {
    proposedActions.push({
      id: makeActionId(),
      type: 'create_task',
      title: 'Crear spike de desbloqueo (0.5h) para impedimento de hoy',
      rationale: `Has reportado bloqueo ("${blockers.trim().slice(0, 80)}"). Acotar 30 min en Por hacer protege tu foco sin invadir tiempo libre.`,
      status: 'pending',
      newTask: {
        projectId: defaultProjectId,
        title: `Desbloquear: ${blockers.trim().slice(0, 60)}`,
        description: `Acción generada desde Daily Standup: ${blockers.trim()}`,
        priority: 'high',
        storyPoints: 1,
        estimatedHours: 0.5,
        status: 'todo',
      },
    });
  } else if (blocked.length > 0) {
    const firstBlocked = blocked[0];
    proposedActions.push({
      id: makeActionId(),
      type: 'reprioritize',
      title: `Subir prioridad a "${firstBlocked.code}" para seguimiento`,
      rationale:
        'Hay tareas en Bloqueado; priorizar su revisión evita cuellos de botella en el sprint.',
      status: 'pending',
      taskId: firstBlocked.id,
      targetPriority: 'high',
    });
  }

  const energyAdvice =
    energyLevel <= 2
      ? 'Energía baja: prioriza 1 tarea corta (0.5h–1.5h) y protege íntegramente tu descanso.'
      : energyLevel >= 4
        ? 'Energía alta: buen momento para avanzar en foco profundo respetando el límite WIP.'
        : 'Energía estable: mantén ritmo sostenible cerrando tareas en progreso antes de abrir nuevas.';

  const smSummary = [
    `Daily SM (${scheduleToday.dayName}) · Energía ${energyLevel}/5 · WIP ${wipSummary.inProgressCount}/${wipSummary.wipLimit}.`,
    `Bloques protegidos de hoy intactos: ${scheduleToday.protectedText}. Dispones de ${scheduleToday.workHoursToday}h de trabajo hoy (${capacitySummary.totalWeeklyAvailableHours}h/semana netas vs ${capacitySummary.totalPendingTaskHours}h pendientes).`,
    energyAdvice,
  ].join(' ');

  return { smSummary, proposedActions };
}

export async function generateDailySmAnalysis(params: {
  config: AiConfig;
  projectId: string | null;
  projects: ProjectWithCounts[];
  tasks: Task[];
  wipSummary: WipSummary;
  scheduleBlocks: LifeScheduleBlock[];
  capacitySummary: ScheduleCapacitySummary;
  didYesterday: string;
  doingToday: string;
  blockers: string;
  energyLevel: number;
  useFallback?: boolean;
}): Promise<{
  smSummary: string;
  proposedActions: DailyProposedAction[];
  source: 'ai' | 'fallback';
}> {
  const {
    config,
    projectId,
    projects,
    tasks,
    wipSummary,
    scheduleBlocks,
    capacitySummary,
    didYesterday,
    doingToday,
    blockers,
    energyLevel,
    useFallback = false,
  } = params;

  const scheduleToday = getTodayScheduleOverview(scheduleBlocks);
  const validTaskIds = new Set(tasks.map((t) => t.id));
  const validProjectIds = new Set(projects.map((p) => p.id));
  const defaultProjectId = projectId ?? projects[0]?.id ?? null;

  const taskContext = tasks
    .filter((t) => t.status !== 'done')
    .slice(0, 18)
    .map(
      (t) =>
        `- id="${t.id}" projectId="${t.projectId}" ${t.code} [${t.status}${t.columnLabel ? `/${t.columnLabel}` : ''}] "${t.title}" (${t.priority}, ${t.estimatedHours}h)`
    )
    .join('\n');

  const systemPrompt = [
    'Eres el Agente Scrum Master (SM) personal de scrum-linx.',
    'Tu misión es guiar un Daily Standup de máximo 15 minutos protegiendo la salud, los bloques vitales protegidos (sueño, comidas, tiempo libre) y el límite WIP estricto.',
    'Responde SIEMPRE en español y devuelve EXCLUSIVAMENTE un JSON válido.',
    'REGLAS ESTRICTAS:',
    '- Nunca propongas trabajar en horarios protegidos.',
    `- Límite WIP actual: ${wipSummary.inProgressCount}/${wipSummary.wipLimit}. Si está lleno, NO propongas move_task a "in_progress" a menos que primero muevas otra tarea fuera.`,
    '- Solo usa "taskId" y "projectId" que existan exactamente en el contexto entregado.',
    '- Propón entre 1 y 3 acciones concretas y accionables.',
    'Esquema JSON:',
    '{',
    '  "smSummary": string,',
    '  "proposedActions": [',
    '    {',
    '      "type": "move_task" | "create_task" | "reprioritize" | "split_task",',
    '      "title": string,',
    '      "rationale": string,',
    '      "taskId"?: string,',
    '      "targetStatus"?: "backlog" | "todo" | "in_progress" | "blocked" | "done",',
    '      "targetPriority"?: "low" | "medium" | "high" | "critical",',
    '      "newTask"?: { "projectId": string, "title": string, "description": string, "priority": "low"|"medium"|"high"|"critical", "storyPoints": 1|2|3|5, "estimatedHours": number, "status": "backlog"|"todo" }',
    '    }',
    '  ]',
    '}',
  ].join('\n');

  const userPrompt = [
    `FECHA/DÍA: ${scheduleToday.dayName}`,
    `HORARIO HOY: ${scheduleToday.workHoursToday}h de trabajo netas | Protegidos hoy: ${scheduleToday.protectedText}`,
    `CAPACIDAD SEMANAL: ${capacitySummary.totalWeeklyAvailableHours}h disponibles vs ${capacitySummary.totalPendingTaskHours}h pendientes`,
    `ENERGÍA USUARIO: ${energyLevel}/5`,
    `WIP: ${wipSummary.inProgressCount}/${wipSummary.wipLimit}`,
    `AYER HIZO: ${didYesterday || 'Sin detalle'}`,
    `HOY HARÁ: ${doingToday || 'Sin detalle'}`,
    `BLOQUEOS REPORTADOS: ${blockers || 'Ninguno'}`,
    '',
    'TAREAS ACTIVAS/PENDIENTES:',
    taskContext || 'Sin tareas pendientes.',
  ].join('\n');

  try {
    const result = await chatStructured({
      config,
      tier: 'large',
      systemPrompt,
      userPrompt,
      schema: SmDailyResponseSchema,
    });

    const sanitizedActions: DailyProposedAction[] = [];
    for (const raw of result.data.proposedActions) {
      const taskId =
        raw.taskId && validTaskIds.has(raw.taskId) ? raw.taskId : undefined;
      if (
        (raw.type === 'move_task' || raw.type === 'reprioritize') &&
        !taskId
      ) {
        continue;
      }

      let newTask = raw.newTask;
      if (newTask) {
        const resolvedProj = validProjectIds.has(newTask.projectId)
          ? newTask.projectId
          : defaultProjectId;
        if (!resolvedProj) {
          newTask = undefined;
        } else {
          newTask = {
            ...newTask,
            projectId: resolvedProj,
            status:
              newTask.status === 'in_progress'
                ? ('todo' as TaskStatus)
                : newTask.status,
          };
        }
      }

      if (raw.type === 'create_task' && !newTask) {
        continue;
      }

      sanitizedActions.push({
        id: makeActionId(),
        type: raw.type,
        title: raw.title,
        rationale: raw.rationale,
        status: 'pending',
        ...(taskId ? { taskId } : {}),
        ...(raw.targetStatus ? { targetStatus: raw.targetStatus } : {}),
        ...(raw.targetColumnId !== undefined
          ? { targetColumnId: raw.targetColumnId }
          : {}),
        ...(raw.targetPriority ? { targetPriority: raw.targetPriority } : {}),
        ...(newTask ? { newTask } : {}),
      });
    }

    return {
      smSummary: result.data.smSummary,
      proposedActions: sanitizedActions,
      source: 'ai',
    };
  } catch (error) {
    if (error instanceof AiOfflineError && useFallback) {
      const fallback = buildFallbackDailyAnalysis({
        projectId,
        projects,
        tasks,
        wipSummary,
        scheduleBlocks,
        capacitySummary,
        didYesterday,
        doingToday,
        blockers,
        energyLevel,
      });
      return {
        ...fallback,
        source: 'fallback',
      };
    }
    throw error;
  }
}
