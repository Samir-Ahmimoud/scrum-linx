import { z } from 'zod';
import type {
  GlobalChatMode,
  GlobalChatResponse,
  LifeScheduleBlock,
  ProjectWithCounts,
  ScheduleCapacitySummary,
  Task,
  WipSummary,
} from '@/types/scrum';
import { AiOfflineError, chatStructured } from './client';
import { predictFast } from './fast-classifier';
import {
  createChatMessage,
  getProjectById,
  getScheduleCapacitySummary,
  getSettings,
  getWipSummary,
  listKanbanColumns,
  listProjects,
  listScheduleBlocks,
  listTasks,
} from '@/lib/db/repositories';

const LargeChatResponseSchema = z.object({
  answer: z.string().min(1),
  suggestedLinks: z
    .array(
      z.object({
        label: z.string().min(1),
        href: z.string().min(1),
      })
    )
    .max(4)
    .optional(),
});

const DAY_NAMES_ES = [
  'Lunes',
  'Martes',
  'Miércoles',
  'Jueves',
  'Viernes',
  'Sábado',
  'Domingo',
];

interface WorkspaceSnapshot {
  scopeProject: ProjectWithCounts | null;
  projects: ProjectWithCounts[];
  inProgressTasks: Task[];
  todoTasks: Task[];
  backlogTasks: Task[];
  blockedTasks: Task[];
  doneTasks: Task[];
  wipSummary: WipSummary;
  totalPendingHours: number;
  scheduleBlocks: LifeScheduleBlock[];
  capacitySummary: ScheduleCapacitySummary;
  columnLabelById: Map<string, string>;
}

function buildWorkspaceSnapshot(
  scopeProjectId: string | null
): WorkspaceSnapshot {
  const scopeProject = scopeProjectId ? getProjectById(scopeProjectId) : null;
  const projects = listProjects().filter((p) => p.status !== 'archived');
  const allTasks = listTasks(
    scopeProjectId ? { projectId: scopeProjectId } : undefined
  );

  const columnLabelById = new Map<string, string>();
  const globalCols = listKanbanColumns();
  for (const col of globalCols) {
    columnLabelById.set(col.id, col.label);
  }
  if (scopeProjectId) {
    for (const col of listKanbanColumns(scopeProjectId)) {
      columnLabelById.set(col.id, col.label);
    }
  } else {
    for (const proj of projects) {
      for (const col of listKanbanColumns(proj.id)) {
        columnLabelById.set(col.id, col.label);
      }
    }
  }

  const inProgressTasks = allTasks.filter((t) => t.status === 'in_progress');
  const todoTasks = allTasks.filter((t) => t.status === 'todo');
  const backlogTasks = allTasks.filter((t) => t.status === 'backlog');
  const blockedTasks = allTasks.filter((t) => t.status === 'blocked');
  const doneTasks = allTasks.filter((t) => t.status === 'done');

  const totalPendingHours =
    Math.round(
      allTasks
        .filter((t) => t.status !== 'done')
        .reduce((acc, t) => acc + t.estimatedHours, 0) * 100
    ) / 100;

  return {
    scopeProject,
    projects,
    inProgressTasks,
    todoTasks,
    backlogTasks,
    blockedTasks,
    doneTasks,
    wipSummary: getWipSummary(scopeProjectId ?? undefined),
    totalPendingHours,
    scheduleBlocks: listScheduleBlocks(),
    capacitySummary: getScheduleCapacitySummary(),
    columnLabelById,
  };
}

function resolveTaskColumnName(task: Task, snapshot: WorkspaceSnapshot): string {
  if (task.columnLabel) return task.columnLabel;
  if (task.columnId && snapshot.columnLabelById.has(task.columnId)) {
    return snapshot.columnLabelById.get(task.columnId)!;
  }
  const fallbackLabels: Record<Task['status'], string> = {
    backlog: 'Backlog',
    todo: 'Por hacer',
    in_progress: 'En progreso',
    blocked: 'Bloqueado',
    done: 'Hecho',
  };
  return fallbackLabels[task.status];
}

function detectKeywordIntent(message: string): string | null {
  const norm = message
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '');

  if (/\b(wip|limite|slot|hueco|capacidad wip)\b/.test(norm)) {
    return 'wip_status';
  }
  if (/\b(bloquead|impediment|atasca|blocked)\b/.test(norm)) {
    return 'blocked_tasks';
  }
  if (
    /\b(horario|schedule|sueno|comida|cena|tiempo libre|franja|disponibilidad|horas semanales|protegid)\b/.test(
      norm
    )
  ) {
    return 'schedule';
  }
  if (
    /\b(activas|en progreso|in progress|haciendo ahora|en curso|subcolumna)\b/.test(
      norm
    )
  ) {
    return 'active_tasks';
  }
  if (/\b(todos|to-do|to do|por hacer|pendiente|backlog|cola)\b/.test(norm)) {
    return 'todos';
  }
  if (/\b(proyecto|proyectos|resumen|overview|sprint|avance|story points)\b/.test(norm)) {
    return 'project_overview';
  }
  return null;
}

function formatTaskBullet(task: Task, snapshot: WorkspaceSnapshot): string {
  const colName = resolveTaskColumnName(task, snapshot);
  const projLabel = task.projectName ? ` · ${task.projectName}` : '';
  return `- **${task.code}** ${task.title}${projLabel} — Sub-columna: **${colName}** · Prioridad: \`${task.priority}\` · ${task.estimatedHours}h`;
}

function buildFastIntentAnswer(
  intent: string,
  snapshot: WorkspaceSnapshot
): { content: string; links: Array<{ label: string; href: string }> } {
  const scopeLabel = snapshot.scopeProject
    ? `proyecto "${snapshot.scopeProject.name}"`
    : 'todos los proyectos activos';

  const kanbanHref = snapshot.scopeProject
    ? `/kanban?projectId=${snapshot.scopeProject.id}`
    : '/kanban';

  switch (intent) {
    case 'active_tasks': {
      if (snapshot.inProgressTasks.length === 0) {
        return {
          content: `No tienes tareas activas en **En progreso** (${scopeLabel}).\n\nTienes **${snapshot.todoTasks.length}** tareas listas en *Por hacer* y tu límite WIP actual es **0/${snapshot.wipSummary.wipLimit}**.`,
          links: [
            { label: 'Abrir Kanban', href: kanbanHref },
            { label: 'Ir al Daily SM', href: '/daily' },
          ],
        };
      }
      const lines = snapshot.inProgressTasks.map((t) =>
        formatTaskBullet(t, snapshot)
      );
      const totalActiveHours =
        Math.round(
          snapshot.inProgressTasks.reduce((s, t) => s + t.estimatedHours, 0) *
            100
        ) / 100;
      return {
        content: [
          `Tareas activas ahora mismo en **${scopeLabel}** (${snapshot.inProgressTasks.length}/${snapshot.wipSummary.wipLimit} WIP · ${totalActiveHours}h):`,
          '',
          ...lines,
        ].join('\n'),
        links: [
          { label: 'Abrir Kanban', href: kanbanHref },
          { label: 'Ir al Daily SM', href: '/daily' },
        ],
      };
    }

    case 'todos': {
      const pending = [...snapshot.todoTasks, ...snapshot.backlogTasks];
      if (pending.length === 0) {
        return {
          content: `No quedan tareas pendientes en *Por hacer* ni *Backlog* para ${scopeLabel}.`,
          links: [{ label: 'Abrir Kanban', href: kanbanHref }],
        };
      }
      const topTodo = snapshot.todoTasks.slice(0, 8);
      const todoLines = topTodo.map((t) => formatTaskBullet(t, snapshot));
      return {
        content: [
          `Pendientes en **${scopeLabel}**: **${snapshot.todoTasks.length}** en *Por hacer* y **${snapshot.backlogTasks.length}** en *Backlog* (${snapshot.totalPendingHours}h pendientes totales).`,
          '',
          ...(todoLines.length > 0
            ? ['Próximas en *Por hacer*:', ...todoLines]
            : ['Todas las pendientes están en *Backlog*.']),
        ].join('\n'),
        links: [
          { label: 'Abrir Kanban', href: kanbanHref },
          { label: 'Ver Horarios', href: '/schedule' },
        ],
      };
    }

    case 'blocked_tasks': {
      if (snapshot.blockedTasks.length === 0) {
        return {
          content: `Sin bloqueos activos en ${scopeLabel}. Todas las tarjetas activas avanzan sin impedimentos marcados.`,
          links: [{ label: 'Ir al Daily SM', href: '/daily' }],
        };
      }
      return {
        content: [
          `Hay **${snapshot.blockedTasks.length}** tarea(s) bloqueada(s) en ${scopeLabel}:`,
          '',
          ...snapshot.blockedTasks.map((t) => formatTaskBullet(t, snapshot)),
        ].join('\n'),
        links: [
          { label: 'Desbloquear en Kanban', href: kanbanHref },
          { label: 'Analizar en Daily SM', href: '/daily' },
        ],
      };
    }

    case 'wip_status': {
      const { inProgressCount, wipLimit, exceeded } = snapshot.wipSummary;
      const freeSlots = Math.max(0, wipLimit - inProgressCount);
      const statusLine = exceeded
        ? `WIP superado (${inProgressCount}/${wipLimit}).`
        : freeSlots === 0
          ? `WIP lleno (${inProgressCount}/${wipLimit}): no puedes meter tareas nuevas desde fuera hasta terminar o mover una existente (HTTP 409 estricto).`
          : `WIP saludable (${inProgressCount}/${wipLimit}): tienes **${freeSlots}** hueco(s) disponible(s) para iniciar nuevas tareas.`;

      const activeList =
        snapshot.inProgressTasks.length > 0
          ? '\n\nActualmente en curso:\n' +
            snapshot.inProgressTasks
              .map((t) => formatTaskBullet(t, snapshot))
              .join('\n')
          : '';

      return {
        content: `${statusLine}${activeList}`,
        links: [{ label: 'Abrir Kanban', href: kanbanHref }],
      };
    }

    case 'schedule': {
      const cap = snapshot.capacitySummary;
      const todayIndex = (new Date().getDay() + 6) % 7; // 0=Lunes..6=Domingo
      const todayBlocks = snapshot.scheduleBlocks.filter(
        (b) => b.dayOfWeek === todayIndex
      );
      const todayText =
        todayBlocks.length > 0
          ? todayBlocks
              .map(
                (b) =>
                  `- ${b.startTime}–${b.endTime}: **${b.label}** (${b.isProtected ? 'Protegido' : b.blockType})`
              )
              .join('\n')
          : '- Sin bloques definidos para hoy.';

      const diff =
        Math.round(
          (cap.totalWeeklyAvailableHours - cap.totalPendingTaskHours) * 100
        ) / 100;

      return {
        content: [
          `Resumen de tu **Perfil Global de Vida** (${DAY_NAMES_ES[todayIndex]}):`,
          `- Horas protegidas semanales (sueño/comidas/tiempo libre): **${cap.weeklyProtectedHours}h**`,
          `- Horas disponibles semanales netas: **${cap.totalWeeklyAvailableHours}h** (Empresa: ${cap.weeklyWorkHoursByContext.empresa}h · Personal: ${cap.weeklyWorkHoursByContext.personal}h · Fin de semana: ${cap.weeklyWorkHoursByContext.fin_de_semana}h · Flexible: ${cap.weeklyWorkHoursByContext.flexible}h)`,
          `- Carga pendiente en Kanban: **${cap.totalPendingTaskHours}h** (${diff >= 0 ? `holgura de +${diff}h` : `déficit de ${Math.abs(diff)}h esta semana`})`,
          '',
          `Bloques de hoy (${DAY_NAMES_ES[todayIndex]}):`,
          todayText,
        ].join('\n'),
        links: [
          { label: 'Configurar Horarios', href: '/schedule' },
          { label: 'Ir al Daily SM', href: '/daily' },
        ],
      };
    }

    case 'project_overview':
    default: {
      if (snapshot.projects.length === 0) {
        return {
          content:
            'No tienes proyectos activos todavía. Crea uno nuevo para lanzar la entrevista PO Grill-Me y generar tu Backlog.',
          links: [{ label: 'Crear Proyecto', href: '/projects/new' }],
        };
      }
      const projLines = snapshot.projects.slice(0, 6).map((p) => {
        const pct =
          p.totalStoryPoints > 0
            ? Math.round((p.completedStoryPoints / p.totalStoryPoints) * 100)
            : 0;
        return `- **${p.name}** (${p.contextTag} · WIP ${p.inProgressCount}/${p.wipLimit}) — ${p.doneCount}/${p.taskCount} tareas · ${pct}% SP`;
      });

      return {
        content: [
          `Estado de **${scopeLabel}** (${snapshot.projects.length} proyectos activos · ${snapshot.totalPendingHours}h pendientes):`,
          '',
          ...projLines,
        ].join('\n'),
        links: [
          { label: 'Abrir Kanban', href: kanbanHref },
          { label: 'Ver Horarios', href: '/schedule' },
        ],
      };
    }
  }
}

function buildSnapshotContextForLlm(snapshot: WorkspaceSnapshot): string {
  const cap = snapshot.capacitySummary;
  const activeLines =
    snapshot.inProgressTasks.length > 0
      ? snapshot.inProgressTasks
          .map(
            (t) =>
              `  * ${t.code} [${resolveTaskColumnName(t, snapshot)}] "${t.title}" (${t.priority}, ${t.estimatedHours}h)`
          )
          .join('\n')
      : '  * Ninguna';

  const todoLines =
    snapshot.todoTasks.length > 0
      ? snapshot.todoTasks
          .slice(0, 10)
          .map(
            (t) =>
              `  * ${t.code} "${t.title}" (${t.priority}, ${t.estimatedHours}h)`
          )
          .join('\n')
      : '  * Ninguna';

  const blockedLines =
    snapshot.blockedTasks.length > 0
      ? snapshot.blockedTasks
          .map((t) => `  * ${t.code} "${t.title}" (${t.priority})`)
          .join('\n')
      : '  * Ninguna';

  return [
    `Proyectos activos: ${snapshot.projects.map((p) => `${p.name} (WIP ${p.inProgressCount}/${p.wipLimit}, ${p.contextTag})`).join('; ') || 'Ninguno'}`,
    `WIP scope actual: ${snapshot.wipSummary.inProgressCount}/${snapshot.wipSummary.wipLimit}`,
    `Horas semanales disponibles: ${cap.totalWeeklyAvailableHours}h | Horas protegidas: ${cap.weeklyProtectedHours}h | Horas pendientes en tareas: ${snapshot.totalPendingHours}h`,
    'Tareas en progreso:',
    activeLines,
    'Tareas Por hacer (top 10):',
    todoLines,
    'Tareas bloqueadas:',
    blockedLines,
  ].join('\n');
}

export async function answerGlobalChat(input: {
  message: string;
  scopeProjectId?: string | null;
  mode?: GlobalChatMode;
}): Promise<GlobalChatResponse> {
  const scopeProjectId = input.scopeProjectId ?? null;
  const mode: GlobalChatMode = input.mode ?? 'auto';
  const trimmed = input.message.trim();

  const userMessage = createChatMessage({
    scopeProjectId,
    role: 'user',
    content: trimmed,
    routeTier: 'fast_ml',
    intent: null,
  });

  const snapshot = buildWorkspaceSnapshot(scopeProjectId);
  const prediction = predictFast('chat_intent', trimmed);
  const keywordIntent = detectKeywordIntent(trimmed);

  const resolvedFastIntent =
    prediction.predictedLabel !== 'general_llm' && prediction.confidence >= 0.38
      ? prediction.predictedLabel
      : keywordIntent;

  const shouldUseFastMl =
    mode === 'fast' ||
    (mode === 'auto' &&
      resolvedFastIntent !== null &&
      resolvedFastIntent !== 'general_llm');

  if (shouldUseFastMl) {
    const finalIntent = resolvedFastIntent ?? 'project_overview';
    const { content, links } = buildFastIntentAnswer(finalIntent, snapshot);
    const assistantMessage = createChatMessage({
      scopeProjectId,
      role: 'assistant',
      content,
      routeTier: 'fast_ml',
      intent: finalIntent,
      metadata: {
        latencyMs: prediction.latencyMs,
        confidence: prediction.confidence,
        model: 'fast-nb-chat_intent',
        links,
      },
    });
    return { userMessage, assistantMessage };
  }

  // Escalate to local Large LLM
  const { aiConfig } = getSettings();
  const systemPrompt = [
    'Eres el Asistente Scrum & Productividad personal integrado en scrum-linx.',
    'Responde SIEMPRE en español, de forma directa, práctica y fundamentada en el estado real del workspace.',
    'Devuelve EXCLUSIVAMENTE JSON válido con este formato:',
    '{ "answer": string, "suggestedLinks": [{ "label": string, "href": string }] }',
    'Rutas válidas en suggestedLinks: "/", "/kanban", "/schedule", "/daily", "/projects/new", "/settings", "/integrations".',
  ].join('\n');

  const userPrompt = [
    'ESTADO ACTUAL DEL WORKSPACE (SQLite en vivo):',
    buildSnapshotContextForLlm(snapshot),
    '',
    `CONSULTA DEL USUARIO: ${trimmed}`,
  ].join('\n');

  const t0 = performance.now();
  try {
    const llmResult = await chatStructured({
      config: aiConfig,
      tier: 'large',
      systemPrompt,
      userPrompt,
      schema: LargeChatResponseSchema,
    });
    const latencyMs = Math.round(performance.now() - t0);
    const assistantMessage = createChatMessage({
      scopeProjectId,
      role: 'assistant',
      content: llmResult.data.answer,
      routeTier: 'large_llm',
      intent: prediction.predictedLabel,
      metadata: {
        latencyMs,
        confidence: prediction.confidence,
        model: llmResult.modelUsed,
        links: llmResult.data.suggestedLinks ?? [
          { label: 'Abrir Kanban', href: '/kanban' },
        ],
      },
    });
    return { userMessage, assistantMessage };
  } catch (error) {
    if (error instanceof AiOfflineError && mode === 'auto') {
      const fallbackOverview = buildFastIntentAnswer(
        keywordIntent ?? 'project_overview',
        snapshot
      );
      const assistantMessage = createChatMessage({
        scopeProjectId,
        role: 'assistant',
        content: [
          'El modelo grande local (Ollama/LM Studio) está offline en este momento, pero aquí tienes el resumen factual en vivo desde SQLite:',
          '',
          fallbackOverview.content,
        ].join('\n'),
        routeTier: 'fallback',
        intent: prediction.predictedLabel,
        metadata: {
          latencyMs: prediction.latencyMs,
          confidence: prediction.confidence,
          model: 'sqlite-fallback',
          links: fallbackOverview.links,
        },
      });
      return { userMessage, assistantMessage };
    }
    throw error;
  }
}
