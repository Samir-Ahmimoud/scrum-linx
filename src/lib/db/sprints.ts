import crypto from 'node:crypto';
import type { DatabaseSync } from 'node:sqlite';
import type {
  DailyActionStatus,
  DailyProposedAction,
  LifeScheduleBlock,
  ProjectContextTag,
  ProjectStatus,
  ScheduleBlockType,
  ScheduleCapacitySummary,
  Sprint,
  SprintActionEntry,
  SprintBurndownPoint,
  SprintCapacitySnapshot,
  SprintCommitment,
  SprintDailyCheckinSnapshot,
  SprintDailyEvolutionPoint,
  SprintDailySnapshot,
  SprintDeclaredEntry,
  SprintImprovementApplication,
  SprintImprovementResult,
  SprintReport,
  SprintReportMetric,
  SprintRetro,
  SprintRetroProposal,
  SprintRetroSignal,
  SprintStatus,
  SprintTaskSnapshot,
  SprintVelocityMetric,
  SprintVelocityPoint,
  TaskStatus,
} from '@/types/scrum';
import { getDb, toPlainList, toPlainOrNull } from './index';
import {
  createTaskTx,
  getScheduleCapacitySummary,
  listScheduleBlocks,
} from './repositories';

export class SprintError extends Error {
  readonly code: string;
  readonly statusCode: 400 | 404 | 409;
  readonly details: Record<string, unknown> | null;

  constructor(
    code: string,
    statusCode: 400 | 404 | 409,
    message: string,
    details: Record<string, unknown> | null = null
  ) {
    super(message);
    this.name = 'SprintError';
    this.code = code;
    this.statusCode = statusCode;
    this.details = details;
  }
}

interface SprintRow extends Record<string, unknown> {
  id: string;
  name: string;
  goal: string;
  status: SprintStatus;
  start_date: string;
  end_date: string;
  capacity_snapshot_json: string | null;
  commitment_json: string | null;
  burndown_baseline_json: string | null;
  activated_at: string | null;
  closed_at: string | null;
  rollover_sprint_id: string | null;
  report_json: string | null;
  created_at: string;
  updated_at: string;
}

interface SprintTaskRow extends Record<string, unknown> {
  sprint_id: string;
  task_id: string;
  project_id: string;
  project_name: string;
  context_tag: ProjectContextTag;
  title: string;
  status_at_activation: TaskStatus;
  story_points: number;
  estimated_hours: number;
  status_at_close: TaskStatus | null;
  added_at: string;
}

interface TaskSnapshotSourceRow extends Record<string, unknown> {
  id: string;
  project_id: string;
  project_name: string;
  context_tag: ProjectContextTag;
  project_status: ProjectStatus;
  title: string;
  status: TaskStatus;
  story_points: number;
  estimated_hours: number;
  deleted_at: string | null;
}

interface SprintTaskEventRow extends Record<string, unknown> {
  task_id: string;
  from_status: TaskStatus | null;
  to_status: TaskStatus;
  story_points: number;
  occurred_at: string;
}

interface SprintBurndownBaselineTask {
  taskId: string;
  storyPoints: number;
  status: TaskStatus;
}

interface SprintBurndownBaseline {
  capturedAt: string;
  totalStoryPoints: number;
  tasks: SprintBurndownBaselineTask[];
}

const CONTEXTS: ProjectContextTag[] = [
  'empresa',
  'personal',
  'fin_de_semana',
  'flexible',
];

const DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;

const CAPACITY_NOTE =
  'Capacidad semanal disponible por contexto (no es la capacidad real del periodo del sprint).';

const WEEKLY_REFERENCE_NOTE =
  'Comparación sólo como referencia semanal: la capacidad del periodo se estima repitiendo los bloques semanales de trabajo por día inclusivo y puede duplicar horas si los bloques se solapan; no se afirma sobrecapacidad del periodo ni se bloquea la activación.';

function nowIso(): string {
  return new Date().toISOString();
}

function makeId(prefix: string): string {
  return `${prefix}_${crypto.randomUUID()}`;
}

function safeParseJson<T>(raw: string | null | undefined, fallback: T): T {
  if (!raw) return fallback;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

function runInTransaction<T>(db: DatabaseSync, fn: () => T): T {
  db.exec('BEGIN');
  try {
    const result = fn();
    db.exec('COMMIT');
    return result;
  } catch (error) {
    try {
      db.exec('ROLLBACK');
    } catch {}
    throw error;
  }
}

function assertValidDate(value: string, field: string): void {
  if (!DATE_PATTERN.test(value)) {
    throw new SprintError(
      'INVALID_DATE',
      400,
      `${field} debe usar el formato YYYY-MM-DD.`
    );
  }
  const parsed = new Date(`${value}T00:00:00.000Z`);
  if (
    Number.isNaN(parsed.getTime()) ||
    parsed.toISOString().slice(0, 10) !== value
  ) {
    throw new SprintError('INVALID_DATE', 400, `${field} no es una fecha válida.`);
  }
}

function assertValidRange(startDate: string, endDate: string): void {
  assertValidDate(startDate, 'startDate');
  assertValidDate(endDate, 'endDate');
  if (startDate > endDate) {
    throw new SprintError(
      'INVALID_DATE_RANGE',
      400,
      'startDate no puede ser posterior a endDate.'
    );
  }
}

function addDays(dateIso: string, days: number): string {
  const base = new Date(`${dateIso}T00:00:00.000Z`);
  base.setUTCDate(base.getUTCDate() + days);
  return base.toISOString().slice(0, 10);
}

function daysBetween(startDate: string, endDate: string): number {
  const start = new Date(`${startDate}T00:00:00.000Z`).getTime();
  const end = new Date(`${endDate}T00:00:00.000Z`).getTime();
  return Math.max(1, Math.round((end - start) / 86400000) + 1);
}

function countWeekdayOccurrences(startDate: string, endDate: string): number[] {
  const occurrences = [0, 0, 0, 0, 0, 0, 0];
  let cursor = startDate;
  while (cursor <= endDate) {
    const weekday = (new Date(`${cursor}T00:00:00.000Z`).getUTCDay() + 6) % 7;
    occurrences[weekday] += 1;
    cursor = addDays(cursor, 1);
  }
  return occurrences;
}

function timeToMinutes(hhmm: string): number {
  const [hours, minutes] = hhmm.split(':');
  return (
    Number.parseInt(hours ?? '0', 10) * 60 + Number.parseInt(minutes ?? '0', 10)
  );
}

function isWorkContext(blockType: ScheduleBlockType): blockType is ProjectContextTag {
  return CONTEXTS.includes(blockType as ProjectContextTag);
}

interface PeriodCapacity {
  byContext: Record<ProjectContextTag, number>;
  total: number;
  days: number;
}

function buildPeriodCapacity(
  blocks: LifeScheduleBlock[],
  startDate: string,
  endDate: string
): PeriodCapacity {
  const occurrences = countWeekdayOccurrences(startDate, endDate);
  const byContext = emptyContextRecord();
  for (const block of blocks) {
    if (block.isProtected || !isWorkContext(block.blockType)) continue;
    const start = timeToMinutes(block.startTime);
    const end = timeToMinutes(block.endTime);
    if (end > start) {
      byContext[block.blockType] +=
        ((end - start) / 60) * (occurrences[block.dayOfWeek] ?? 0);
    } else {
      byContext[block.blockType] +=
        ((1440 - start) / 60) * (occurrences[block.dayOfWeek] ?? 0);
      byContext[block.blockType] +=
        (end / 60) * (occurrences[(block.dayOfWeek + 1) % 7] ?? 0);
    }
  }
  let total = 0;
  for (const context of CONTEXTS) {
    byContext[context] = round2(byContext[context]);
    total += byContext[context];
  }
  return {
    byContext,
    total: round2(total),
    days: daysBetween(startDate, endDate),
  };
}

function normalizeTaskIds(taskIds: string[]): string[] {
  const seen = new Set<string>();
  const result: string[] = [];
  for (const raw of taskIds) {
    const id = raw.trim();
    if (!id || seen.has(id)) continue;
    seen.add(id);
    result.push(id);
  }
  return result;
}

const TASK_SOURCE_SQL = `
  SELECT t.id AS id,
         t.project_id AS project_id,
         p.name AS project_name,
         p.context_tag AS context_tag,
         p.status AS project_status,
         t.title AS title,
         t.status AS status,
         t.story_points AS story_points,
         COALESCE(t.estimated_hours, ROUND(t.estimated_minutes / 60.0, 2)) AS estimated_hours,
         t.deleted_at AS deleted_at
  FROM tasks t
  INNER JOIN projects p ON p.id = t.project_id
  WHERE t.id = ?
`;

function mapSprintTask(row: SprintTaskRow): SprintTaskSnapshot {
  return {
    taskId: row.task_id,
    projectId: row.project_id,
    projectName: row.project_name,
    contextTag: row.context_tag,
    title: row.title,
    statusAtActivation: row.status_at_activation,
    statusAtClose: row.status_at_close ?? null,
    storyPoints: Number(row.story_points),
    estimatedHours: Number(row.estimated_hours),
    addedAt: row.added_at,
  };
}

function mapSprint(row: SprintRow, tasks: SprintTaskSnapshot[]): Sprint {
  return {
    id: row.id,
    name: row.name,
    goal: row.goal,
    status: row.status,
    startDate: row.start_date,
    endDate: row.end_date,
    capacitySnapshot: safeParseJson<SprintCapacitySnapshot | null>(
      row.capacity_snapshot_json,
      null
    ),
    commitment: safeParseJson<SprintCommitment | null>(
      row.commitment_json,
      null
    ),
    activatedAt: row.activated_at ?? null,
    closedAt: row.closed_at ?? null,
    rolloverSprintId: row.rollover_sprint_id ?? null,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    tasks,
    report: safeParseJson<SprintReport | null>(row.report_json, null),
  };
}

function loadTaskSourcesTx(
  db: DatabaseSync,
  taskIds: string[]
): TaskSnapshotSourceRow[] {
  const stmt = db.prepare(TASK_SOURCE_SQL);
  const rows: TaskSnapshotSourceRow[] = [];
  for (const id of taskIds) {
    const row = toPlainOrNull<TaskSnapshotSourceRow>(stmt.get(id));
    if (row) rows.push(row);
  }
  return rows;
}

function resolveTaskSourcesTx(
  db: DatabaseSync,
  taskIds: string[]
): TaskSnapshotSourceRow[] {
  const sources = loadTaskSourcesTx(db, taskIds);
  const found = new Set(sources.map((source) => source.id));
  const missing = taskIds.filter((id) => !found.has(id));
  if (missing.length > 0) {
    throw new SprintError(
      'TASK_NOT_FOUND',
      400,
      `Tareas no encontradas: ${missing.join(', ')}.`,
      { taskIds: missing }
    );
  }
  const deleted = sources
    .filter((source) => source.deleted_at !== null)
    .map((source) => source.id);
  if (deleted.length > 0) {
    throw new SprintError(
      'TASK_DELETED',
      400,
      `Tareas eliminadas: ${deleted.join(', ')}.`,
      { taskIds: deleted }
    );
  }
  return sources;
}

function loadSprintRow(db: DatabaseSync, id: string): SprintRow | null {
  return toPlainOrNull<SprintRow>(
    db.prepare('SELECT * FROM sprints WHERE id = ?').get(id)
  );
}

function loadSprintTaskRows(
  db: DatabaseSync,
  sprintId: string
): SprintTaskRow[] {
  return toPlainList<SprintTaskRow>(
    db
      .prepare(
        'SELECT * FROM sprint_tasks WHERE sprint_id = ? ORDER BY added_at ASC, rowid ASC'
      )
      .all(sprintId)
  );
}

function buildSprint(db: DatabaseSync, row: SprintRow): Sprint {
  const tasks = loadSprintTaskRows(db, row.id).map(mapSprintTask);
  return mapSprint(row, tasks);
}

export function listSprints(): Sprint[] {
  const db = getDb();
  const rows = toPlainList<SprintRow>(
    db.prepare('SELECT * FROM sprints ORDER BY created_at DESC, rowid DESC').all()
  );
  return rows.map((row) => buildSprint(db, row));
}

export function getSprintById(id: string): Sprint | null {
  const db = getDb();
  const row = loadSprintRow(db, id);
  return row ? buildSprint(db, row) : null;
}

function insertSprintTasksTx(
  db: DatabaseSync,
  sprintId: string,
  sources: TaskSnapshotSourceRow[],
  addedAt: string
): void {
  const stmt = db.prepare(`
    INSERT INTO sprint_tasks (
      sprint_id, task_id, project_id, project_name, context_tag, title,
      status_at_activation, story_points, estimated_hours, status_at_close, added_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, NULL, ?)
  `);
  for (const source of sources) {
    stmt.run(
      sprintId,
      source.id,
      source.project_id,
      source.project_name,
      source.context_tag,
      source.title,
      source.status,
      Number(source.story_points),
      Number(source.estimated_hours),
      addedAt
    );
  }
}

export interface CreateSprintInput {
  name: string;
  goal: string;
  startDate: string;
  endDate: string;
  taskIds: string[];
}

export interface UpdateSprintInput {
  name?: string;
  goal?: string;
  startDate?: string;
  endDate?: string;
  taskIds?: string[];
}

function assertSprintName(name: string): string {
  const trimmed = name.trim();
  if (trimmed.length < 2) {
    throw new SprintError(
      'INVALID_NAME',
      400,
      'El nombre del sprint debe tener al menos 2 caracteres.'
    );
  }
  return trimmed;
}

function assertSprintGoal(goal: string): string {
  const trimmed = goal.trim();
  if (trimmed.length < 2) {
    throw new SprintError(
      'INVALID_GOAL',
      400,
      'El Sprint Goal debe tener al menos 2 caracteres.'
    );
  }
  return trimmed;
}

function createSprintTx(
  db: DatabaseSync,
  input: CreateSprintInput
): Sprint {
  const name = assertSprintName(input.name);
  const goal = assertSprintGoal(input.goal);
  assertValidRange(input.startDate, input.endDate);
  const taskIds = normalizeTaskIds(input.taskIds);
  const sources = resolveTaskSourcesTx(db, taskIds);
  const now = nowIso();
  const id = makeId('sprint');

  db.prepare(`
    INSERT INTO sprints (
      id, name, goal, status, start_date, end_date, capacity_snapshot_json,
      commitment_json, activated_at, closed_at, rollover_sprint_id, created_at, updated_at
    ) VALUES (?, ?, ?, 'draft', ?, ?, NULL, NULL, NULL, NULL, NULL, ?, ?)
  `).run(id, name, goal, input.startDate, input.endDate, now, now);

  insertSprintTasksTx(db, id, sources, now);
  const row = loadSprintRow(db, id);
  if (!row) {
    throw new SprintError('SPRINT_NOT_FOUND', 404, 'Sprint no encontrado.');
  }
  return buildSprint(db, row);
}

export function createSprint(input: CreateSprintInput): Sprint {
  const db = getDb();
  return runInTransaction(db, () => createSprintTx(db, input));
}

function updateSprintTx(
  db: DatabaseSync,
  id: string,
  input: UpdateSprintInput
): Sprint {
  const row = loadSprintRow(db, id);
  if (!row) {
    throw new SprintError('SPRINT_NOT_FOUND', 404, 'Sprint no encontrado.');
  }
  if (row.status !== 'draft') {
    throw new SprintError(
      'SPRINT_NOT_DRAFT',
      409,
      'Solo se puede editar un sprint en borrador.',
      { status: row.status }
    );
  }

  const name = input.name !== undefined ? assertSprintName(input.name) : row.name;
  const goal = input.goal !== undefined ? assertSprintGoal(input.goal) : row.goal;
  const startDate = input.startDate ?? row.start_date;
  const endDate = input.endDate ?? row.end_date;
  assertValidRange(startDate, endDate);
  const now = nowIso();

  db.prepare(`
    UPDATE sprints
    SET name = ?, goal = ?, start_date = ?, end_date = ?, updated_at = ?
    WHERE id = ?
  `).run(name, goal, startDate, endDate, now, id);

  if (input.taskIds !== undefined) {
    const taskIds = normalizeTaskIds(input.taskIds);
    const sources = resolveTaskSourcesTx(db, taskIds);
    db.prepare('DELETE FROM sprint_tasks WHERE sprint_id = ?').run(id);
    insertSprintTasksTx(db, id, sources, now);
  }

  const updated = loadSprintRow(db, id);
  if (!updated) {
    throw new SprintError('SPRINT_NOT_FOUND', 404, 'Sprint no encontrado.');
  }
  return buildSprint(db, updated);
}

export function updateSprint(id: string, input: UpdateSprintInput): Sprint {
  const db = getDb();
  return runInTransaction(db, () => updateSprintTx(db, id, input));
}

function emptyContextRecord(): Record<ProjectContextTag, number> {
  const record = {} as Record<ProjectContextTag, number>;
  for (const context of CONTEXTS) {
    record[context] = 0;
  }
  return record;
}

function round2(value: number): number {
  return Math.round(value * 100) / 100;
}

function buildCapacitySnapshot(
  summary: ScheduleCapacitySummary,
  capturedAt: string
): SprintCapacitySnapshot {
  return {
    label: 'weekly',
    note: CAPACITY_NOTE,
    capturedAt,
    weeklyProtectedHours: summary.weeklyProtectedHours,
    weeklyWorkHoursByContext: { ...summary.weeklyWorkHoursByContext },
    totalWeeklyAvailableHours: summary.totalWeeklyAvailableHours,
    pendingTaskHoursByContext: { ...summary.pendingTaskHoursByContext },
    totalPendingTaskHours: summary.totalPendingTaskHours,
  };
}

function buildCommitment(
  sources: TaskSnapshotSourceRow[],
  capacity: SprintCapacitySnapshot,
  startDate: string,
  endDate: string
): SprintCommitment {
  const hoursByContext = emptyContextRecord();
  const storyPointsByContext = emptyContextRecord();
  let totalEstimatedHours = 0;
  let totalStoryPoints = 0;

  for (const source of sources) {
    const hours = Number(source.estimated_hours);
    hoursByContext[source.context_tag] += hours;
    storyPointsByContext[source.context_tag] += Number(source.story_points);
    totalEstimatedHours += hours;
    totalStoryPoints += Number(source.story_points);
  }

  const exceedsWeeklyReferenceByContext = {} as Record<ProjectContextTag, boolean>;
  let exceedsWeeklyReference = false;
  for (const context of CONTEXTS) {
    hoursByContext[context] = round2(hoursByContext[context]);
    const exceeded =
      hoursByContext[context] > capacity.weeklyWorkHoursByContext[context];
    exceedsWeeklyReferenceByContext[context] = exceeded;
    if (exceeded) exceedsWeeklyReference = true;
  }
  const roundedTotalHours = round2(totalEstimatedHours);
  if (roundedTotalHours > capacity.totalWeeklyAvailableHours) {
    exceedsWeeklyReference = true;
  }

  const overCapacityByContext = {} as Record<ProjectContextTag, boolean | null>;
  for (const context of CONTEXTS) {
    overCapacityByContext[context] = null;
  }

  const period = buildPeriodCapacity(listScheduleBlocks(), startDate, endDate);

  return {
    totalStoryPoints,
    totalEstimatedHours: roundedTotalHours,
    hoursByContext,
    storyPointsByContext,
    overCapacity: null,
    overCapacityByContext,
    weeklyReference: {
      weeklyWorkHoursByContext: { ...capacity.weeklyWorkHoursByContext },
      totalWeeklyAvailableHours: capacity.totalWeeklyAvailableHours,
      periodCapacityHoursByContext: period.byContext,
      totalPeriodCapacityHours: period.total,
      sprintDays: period.days,
      exceedsWeeklyReference,
      exceedsWeeklyReferenceByContext,
      note: WEEKLY_REFERENCE_NOTE,
    },
  };
}

function activateSprintTx(db: DatabaseSync, id: string): Sprint {
  const row = loadSprintRow(db, id);
  if (!row) {
    throw new SprintError('SPRINT_NOT_FOUND', 404, 'Sprint no encontrado.');
  }
  if (row.status !== 'draft') {
    throw new SprintError(
      'SPRINT_NOT_DRAFT',
      409,
      'Solo se puede activar un sprint en borrador.',
      { status: row.status }
    );
  }

  const active = toPlainOrNull<{ id: string }>(
    db.prepare("SELECT id FROM sprints WHERE status = 'active' LIMIT 1").get()
  );
  if (active) {
    throw new SprintError(
      'SPRINT_ALREADY_ACTIVE',
      409,
      'Ya existe un sprint activo global; ciérralo antes de activar otro.',
      { activeSprintId: active.id }
    );
  }

  const taskIds = loadSprintTaskRows(db, id).map((task) => task.task_id);
  if (taskIds.length === 0) {
    throw new SprintError(
      'SPRINT_EMPTY',
      400,
      'El sprint no tiene tareas asociadas.'
    );
  }

  const sources = loadTaskSourcesTx(db, taskIds);
  const found = new Set(sources.map((source) => source.id));
  const missing = taskIds.filter((taskId) => !found.has(taskId));
  if (missing.length > 0) {
    throw new SprintError(
      'TASK_MISSING',
      409,
      `Tareas inexistentes o borradas: ${missing.join(', ')}.`,
      { taskIds: missing }
    );
  }
  const deleted = sources
    .filter((source) => source.deleted_at !== null)
    .map((source) => source.id);
  if (deleted.length > 0) {
    throw new SprintError(
      'TASK_DELETED',
      409,
      `Tareas eliminadas: ${deleted.join(', ')}.`,
      { taskIds: deleted }
    );
  }
  const completed = sources
    .filter((source) => source.status === 'done')
    .map((source) => source.id);
  if (completed.length > 0) {
    throw new SprintError(
      'TASK_COMPLETED',
      409,
      `Tareas ya completadas: ${completed.join(', ')}.`,
      { taskIds: completed }
    );
  }
  const archived = sources
    .filter((source) => source.project_status === 'archived')
    .map((source) => source.id);
  if (archived.length > 0) {
    throw new SprintError(
      'PROJECT_ARCHIVED',
      409,
      `Tareas de proyectos archivados: ${archived.join(', ')}.`,
      { taskIds: archived }
    );
  }

  const now = nowIso();
  const capacity = buildCapacitySnapshot(getScheduleCapacitySummary(), now);
  const commitment = buildCommitment(
    sources,
    capacity,
    row.start_date,
    row.end_date
  );
  const baseline: SprintBurndownBaseline = {
    capturedAt: now,
    totalStoryPoints: sources.reduce(
      (sum, source) => sum + Number(source.story_points),
      0
    ),
    tasks: sources.map((source) => ({
      taskId: source.id,
      storyPoints: Number(source.story_points),
      status: source.status,
    })),
  };

  const updateTask = db.prepare(`
    UPDATE sprint_tasks
    SET project_id = ?, project_name = ?, context_tag = ?, title = ?,
        status_at_activation = ?, story_points = ?, estimated_hours = ?
    WHERE sprint_id = ? AND task_id = ?
  `);
  for (const source of sources) {
    updateTask.run(
      source.project_id,
      source.project_name,
      source.context_tag,
      source.title,
      source.status,
      Number(source.story_points),
      Number(source.estimated_hours),
      id,
      source.id
    );
  }

  db.prepare(`
    UPDATE sprints
    SET status = 'active', capacity_snapshot_json = ?, commitment_json = ?,
        burndown_baseline_json = ?, activated_at = ?, updated_at = ?
    WHERE id = ?
  `).run(
    JSON.stringify(capacity),
    JSON.stringify(commitment),
    JSON.stringify(baseline),
    now,
    now,
    id
  );

  const activated = loadSprintRow(db, id);
  if (!activated) {
    throw new SprintError('SPRINT_NOT_FOUND', 404, 'Sprint no encontrado.');
  }
  return buildSprint(db, activated);
}

export function activateSprint(id: string): Sprint {
  const db = getDb();
  return runInTransaction(db, () => activateSprintTx(db, id));
}

interface DailyCheckinSourceRow extends Record<string, unknown> {
  id: string;
  project_id: string | null;
  date_iso: string;
  did_yesterday: string;
  doing_today: string;
  blockers: string;
  energy_level: number;
  timebox_seconds: number;
  timebox_measured: number | null;
  sm_summary: string;
  proposed_actions_json: string;
  source: string;
  created_at: string;
  updated_at: string;
}

interface SprintVelocityRow extends Record<string, unknown> {
  id: string;
  name: string;
  closed_at: string | null;
  committed_points: number;
  completed_points: number;
  unknown_tasks: number;
}

const DAILY_ASSOCIATION_NOTE =
  'Asociación temporal aproximada: se incluyen los dailies creados entre activated_at y closed_at en UTC; date_iso sólo se presenta como fecha declarada y no filtra la pertenencia al sprint, que no se garantiza.';

const RETRO_NOTE =
  'Indicios deterministas sin causalidad atribuida: no se afirma que los bloqueos o las tareas sin terminar hayan causado el resultado. Las propuestas basadas en datos pueden convertirse en tareas de backlog tras elegir proyecto y confirmar; las aplicaciones se registran fuera de este snapshot y no lo modifican.';

function mapDailySnapshot(
  row: DailyCheckinSourceRow
): SprintDailyCheckinSnapshot {
  return {
    checkinId: row.id,
    projectId: row.project_id ?? null,
    dateIso: row.date_iso,
    didYesterday: row.did_yesterday,
    doingToday: row.doing_today,
    blockers: row.blockers,
    energyLevel: Number(row.energy_level),
    timeboxSeconds: Number(row.timebox_seconds),
    timeboxMeasured:
      row.timebox_measured === null || row.timebox_measured === undefined
        ? null
        : Number(row.timebox_measured) === 1,
    smSummary: row.sm_summary,
    proposedActions: safeParseJson<DailyProposedAction[]>(
      row.proposed_actions_json,
      []
    ),
    source: row.source === 'ai' ? 'ai' : 'fallback',
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

function loadDailySnapshotTx(
  db: DatabaseSync,
  intervalStart: string | null,
  intervalEnd: string | null
): SprintDailySnapshot {
  const rows =
    intervalStart && intervalEnd
      ? toPlainList<DailyCheckinSourceRow>(
          db
            .prepare(
              'SELECT * FROM daily_checkins WHERE created_at >= ? AND created_at <= ? ORDER BY created_at ASC, date_iso ASC'
            )
            .all(intervalStart, intervalEnd)
        )
      : [];
  return {
    intervalStart,
    intervalEnd,
    associationNote: DAILY_ASSOCIATION_NOTE,
    checkins: rows.map(mapDailySnapshot),
  };
}

function buildDeclaredEntries(
  checkins: SprintDailyCheckinSnapshot[],
  field: 'didYesterday' | 'blockers'
): SprintDeclaredEntry[] {
  const entries: SprintDeclaredEntry[] = [];
  for (const checkin of checkins) {
    const text = checkin[field].trim();
    if (!text) continue;
    entries.push({
      checkinId: checkin.checkinId,
      dateIso: checkin.dateIso,
      source: checkin.source,
      text,
    });
  }
  return entries;
}

function buildActionEntries(
  checkins: SprintDailyCheckinSnapshot[],
  status: DailyActionStatus
): SprintActionEntry[] {
  const entries: SprintActionEntry[] = [];
  for (const checkin of checkins) {
    for (const action of checkin.proposedActions) {
      if (action.status !== status) continue;
      entries.push({
        checkinId: checkin.checkinId,
        dateIso: checkin.dateIso,
        actionId: action.id,
        type: action.type,
        title: action.title,
        status: action.status,
        source: checkin.source,
      });
    }
  }
  return entries;
}

function buildDailyEvolution(
  checkins: SprintDailyCheckinSnapshot[]
): SprintDailyEvolutionPoint[] {
  return checkins.map((checkin) => ({
    dateIso: checkin.dateIso,
    checkinId: checkin.checkinId,
    source: checkin.source,
    energyLevel: checkin.energyLevel,
    timeboxSeconds: checkin.timeboxSeconds,
    timeboxMeasured: checkin.timeboxMeasured,
    blockersReported: checkin.blockers.trim().length > 0,
    actionsApplied: checkin.proposedActions.filter(
      (action) => action.status === 'applied'
    ).length,
    actionsDiscarded: checkin.proposedActions.filter(
      (action) => action.status === 'discarded'
    ).length,
  }));
}

function buildRetro(
  blockers: SprintDeclaredEntry[],
  tasks: SprintTaskSnapshot[]
): SprintRetro {
  const signals: SprintRetroSignal[] = [];
  for (const blocker of blockers) {
    signals.push({
      kind: 'reported_blocker',
      label: blocker.text,
      source: `daily:${blocker.checkinId}@${blocker.dateIso}`,
      note: 'Bloqueo declarado en el daily; indicio sin causalidad atribuida.',
    });
  }
  for (const task of tasks) {
    if (task.statusAtClose === null || task.statusAtClose === 'done') continue;
    signals.push({
      kind: 'unfinished_task',
      label: task.title,
      source: `sprint_task:${task.taskId}`,
      note: 'Tarea sin terminar al cierre; indicio sin causalidad atribuida.',
    });
  }
  const proposals: SprintRetroProposal[] = [];
  if (blockers.length > 0) {
    proposals.push({
      id: 'retro-blockers',
      title: 'Revisar bloqueos reportados',
      instruction:
        'Revisa manualmente los bloqueos listados y define una medida editable; no se ejecuta ninguna acción automática.',
      editable: true,
      executable: false,
      status: 'proposed',
    });
  }
  if (signals.some((signal) => signal.kind === 'unfinished_task')) {
    proposals.push({
      id: 'retro-unfinished',
      title: 'Replanificar tareas sin terminar',
      instruction:
        'Ajusta manualmente el alcance o el rollover de las tareas pendientes; no se ejecuta ninguna acción automática.',
      editable: true,
      executable: false,
      status: 'proposed',
    });
  }
  return {
    signals,
    proposals,
    note: RETRO_NOTE,
  };
}

function buildVelocity(tasks: SprintTaskSnapshot[]): SprintVelocityMetric {
  let committedStoryPoints = 0;
  let completedStoryPoints = 0;
  let unknownTasks = 0;
  for (const task of tasks) {
    committedStoryPoints += task.storyPoints;
    if (task.statusAtClose === null) {
      unknownTasks += 1;
    } else if (task.statusAtClose === 'done') {
      completedStoryPoints += task.storyPoints;
    }
  }
  return {
    state: unknownTasks > 0 ? 'unknown' : 'known',
    committedStoryPoints,
    completedStoryPoints,
    unknownTasks,
    note:
      unknownTasks > 0
        ? 'Velocidad en estado desconocido: hay tareas comprometidas que desaparecieron al cierre.'
        : 'Velocidad en SP de tareas comprometidas terminadas al cierre.',
  };
}

function buildVelocitySeriesTx(db: DatabaseSync): SprintVelocityPoint[] {
  const rows = toPlainList<SprintVelocityRow>(
    db
      .prepare(`
        SELECT s.id AS id,
               s.name AS name,
               s.closed_at AS closed_at,
               COALESCE(SUM(st.story_points), 0) AS committed_points,
               COALESCE(SUM(CASE WHEN st.status_at_close = 'done' THEN st.story_points ELSE 0 END), 0) AS completed_points,
               COALESCE(SUM(CASE WHEN st.status_at_close IS NULL THEN 1 ELSE 0 END), 0) AS unknown_tasks
        FROM sprints s
        LEFT JOIN sprint_tasks st ON st.sprint_id = s.id
        WHERE s.status = 'closed'
        GROUP BY s.id
        ORDER BY s.closed_at ASC, s.rowid ASC
      `)
      .all()
  );
  return rows.map((row) => ({
    sprintId: row.id,
    sprintName: row.name,
    closedAt: row.closed_at ?? null,
    committedStoryPoints: Number(row.committed_points),
    completedStoryPoints: Number(row.completed_points),
    unknownTasks: Number(row.unknown_tasks),
    state: Number(row.unknown_tasks) > 0 ? 'unknown' : 'known',
  }));
}

function buildBurndownSeriesTx(
  db: DatabaseSync,
  row: SprintRow
): { metric: SprintReportMetric; series: SprintBurndownPoint[] } {
  const baseline = safeParseJson<SprintBurndownBaseline | null>(
    row.burndown_baseline_json,
    null
  );
  if (!baseline || !row.activated_at || !row.closed_at) {
    return {
      metric: {
        state: 'unknown',
        value: null,
        note:
          'Burndown desconocido: el sprint no tiene snapshot de activación con cobertura identificable.',
      },
      series: [],
    };
  }
  const events = toPlainList<SprintTaskEventRow>(
    db
      .prepare(
        `SELECT task_id, from_status, to_status, story_points, occurred_at
         FROM sprint_task_events
         WHERE sprint_id = ?
         ORDER BY occurred_at ASC, rowid ASC`
      )
      .all(row.id)
  );
  const eventsByTask = new Map<string, SprintTaskEventRow[]>();
  for (const event of events) {
    const list = eventsByTask.get(event.task_id) ?? [];
    list.push(event);
    eventsByTask.set(event.task_id, list);
  }
  const unresolved: string[] = [];
  for (const task of baseline.tasks) {
    if ((eventsByTask.get(task.taskId) ?? []).length > 0) continue;
    const live = toPlainOrNull<{ deleted_at: string | null }>(
      db.prepare('SELECT deleted_at FROM tasks WHERE id = ?').get(task.taskId)
    );
    if (!live || live.deleted_at !== null) unresolved.push(task.taskId);
  }
  const startDay = row.activated_at.slice(0, 10);
  const endDay = row.closed_at.slice(0, 10);
  const days: string[] = [];
  let cursor = startDay;
  while (cursor <= endDay) {
    days.push(cursor);
    cursor = addDays(cursor, 1);
  }
  if (unresolved.length > 0) {
    return {
      metric: {
        state: 'unknown',
        value: null,
        note: `Burndown desconocido: ${unresolved.length} tarea(s) comprometida(s) desaparecieron sin evento de estado; no se presenta un valor conocido.`,
      },
      series: days.map((dateIso) => ({
        dateIso,
        state: 'unknown' as const,
        pendingStoryPoints: null,
        completedStoryPoints: null,
        events: 0,
      })),
    };
  }
  const unknownCloseCount = Number(
    toPlainOrNull<{ count: number }>(
      db
        .prepare(
          'SELECT COUNT(*) AS count FROM sprint_tasks WHERE sprint_id = ? AND status_at_close IS NULL'
        )
        .get(row.id)
    )?.count ?? 0
  );
  if (unknownCloseCount > 0) {
    return {
      metric: {
        state: 'unknown',
        value: null,
        note: `Burndown desconocido: ${unknownCloseCount} tarea(s) del snapshot al cierre no tienen estado conocido; no se presenta un valor conocido aunque existan eventos de estado.`,
      },
      series: days.map((dateIso) => ({
        dateIso,
        state: 'unknown' as const,
        pendingStoryPoints: null,
        completedStoryPoints: null,
        events: 0,
      })),
    };
  }
  const series: SprintBurndownPoint[] = [];
  let lastPending = baseline.totalStoryPoints;
  for (const dateIso of days) {
    const dayStart = `${dateIso}T00:00:00.000Z`;
    const limit = `${dateIso}T23:59:59.999Z`;
    let completed = 0;
    let eventCount = 0;
    for (const task of baseline.tasks) {
      let status = task.status;
      for (const event of eventsByTask.get(task.taskId) ?? []) {
        if (event.occurred_at <= limit) {
          status = event.to_status;
          if (event.occurred_at >= dayStart) eventCount += 1;
        }
      }
      if (status === 'done') completed += task.storyPoints;
    }
    lastPending = baseline.totalStoryPoints - completed;
    series.push({
      dateIso,
      state: 'known',
      pendingStoryPoints: lastPending,
      completedStoryPoints: completed,
      events: eventCount,
    });
  }
  return {
    metric: {
      state: 'known',
      value: lastPending,
      note: `Serie retrospectiva en UTC desde ${startDay} hasta ${endDay} con ${events.length} evento(s) reales de estado; línea base capturada en ${baseline.capturedAt}.`,
    },
    series,
  };
}

const TIMEBOX_LIMIT_SECONDS = 900;

function buildTimeboxMetric(
  snapshot: SprintDailySnapshot
): SprintReportMetric {
  const measured = snapshot.checkins.filter(
    (checkin) => checkin.timeboxMeasured === true
  );
  if (measured.length === 0) {
    return {
      state: 'unknown',
      value: null,
      numerator: 0,
      denominator: 0,
      note:
        'Timebox desconocido: ningún daily del intervalo declara cronómetro medido; los dailies con medición en falso y los sin marca de medición quedan fuera del denominador y los registros anteriores a la migración no se infieren.',
    };
  }
  const withinLimit = measured.filter(
    (checkin) => checkin.timeboxSeconds <= TIMEBOX_LIMIT_SECONDS
  ).length;
  return {
    state: 'known',
    value: Math.round((withinLimit / measured.length) * 100),
    numerator: withinLimit,
    denominator: measured.length,
    note: `Porcentaje de cumplimiento del timebox de 15 minutos: dailies con cronómetro medido y duración menor o igual a ${TIMEBOX_LIMIT_SECONDS} segundos (${withinLimit}/${measured.length}); los dailies con medición en falso y los sin marca de medición quedan fuera del denominador.`,
  };
}

function buildSprintReportTx(
  db: DatabaseSync,
  row: SprintRow,
  generatedAt: string
): SprintReport {
  const tasks = loadSprintTaskRows(db, row.id).map(mapSprintTask);
  const snapshot = loadDailySnapshotTx(db, row.activated_at, row.closed_at);
  const blockers = buildDeclaredEntries(snapshot.checkins, 'blockers');
  const capacity = safeParseJson<SprintCapacitySnapshot | null>(
    row.capacity_snapshot_json,
    null
  );
  const burndown = buildBurndownSeriesTx(db, row);
  const timebox = buildTimeboxMetric(snapshot);
  return {
    sprintId: row.id,
    generatedAt,
    status: row.status,
    dailySnapshot: snapshot,
    achievements: buildDeclaredEntries(snapshot.checkins, 'didYesterday'),
    blockers,
    actions: {
      applied: buildActionEntries(snapshot.checkins, 'applied'),
      discarded: buildActionEntries(snapshot.checkins, 'discarded'),
    },
    dailyEvolution: buildDailyEvolution(snapshot.checkins),
    retro: buildRetro(blockers, tasks),
    metrics: {
      velocity: buildVelocity(tasks),
      velocitySeries: buildVelocitySeriesTx(db),
      weeklyCapacity: {
        state: 'approximation',
        value: capacity ? capacity.totalWeeklyAvailableHours : null,
        note: capacity
          ? capacity.note
          : 'Sin snapshot de capacidad semanal al activar; aproximación no disponible.',
      },
      burndown: burndown.metric,
      burndownSeries: burndown.series,
      timebox,
      lifeBalance: {
        state: 'unknown',
        value: null,
        note: 'Balance vital no presentado como real: no hay mediciones fiables en este incremento.',
      },
    },
    pending: [
      ...(burndown.metric.state === 'unknown'
        ? [
            'Burndown pendiente: requiere snapshot de activación y eventos de estado sin tareas desaparecidas.',
          ]
        : []),
      ...(timebox.state === 'unknown'
        ? [
            'Timebox pendiente: requiere dailies nuevas con marca explícita de cronómetro.',
          ]
        : []),
      'Balance vital pendiente: no se presenta como real.',
      'Reentrenamiento del modelo fast pendiente: sin salvaguardas de calidad e historial.',
    ],
  };
}

export function getSprintReport(id: string): SprintReport | null {
  const db = getDb();
  const row = loadSprintRow(db, id);
  if (!row) return null;
  if (row.status !== 'closed') {
    throw new SprintError(
      'SPRINT_NOT_CLOSED',
      409,
      'El reporte solo está disponible para sprints cerrados.',
      { status: row.status }
    );
  }
  const report = safeParseJson<SprintReport | null>(row.report_json, null);
  if (!report) {
    throw new SprintError(
      'SPRINT_REPORT_MISSING',
      409,
      'El sprint cerrado no tiene reporte capturado.',
      { sprintId: row.id }
    );
  }
  return report;
}

export interface CloseSprintInput {
  rollover?: boolean;
}

export interface CloseSprintResult {
  sprint: Sprint;
  rolloverSprint: Sprint | null;
}

function closeSprintTx(
  db: DatabaseSync,
  id: string,
  input: CloseSprintInput
): CloseSprintResult {
  const row = loadSprintRow(db, id);
  if (!row) {
    throw new SprintError('SPRINT_NOT_FOUND', 404, 'Sprint no encontrado.');
  }
  if (row.status !== 'active') {
    throw new SprintError(
      'SPRINT_NOT_ACTIVE',
      409,
      'Solo se puede cerrar un sprint activo.',
      { status: row.status }
    );
  }

  const taskIds = loadSprintTaskRows(db, id).map((task) => task.task_id);
  const sources = loadTaskSourcesTx(db, taskIds);
  const byId = new Map(sources.map((source) => [source.id, source]));
  const now = nowIso();
  const updateClose = db.prepare(
    'UPDATE sprint_tasks SET status_at_close = ? WHERE sprint_id = ? AND task_id = ?'
  );
  const pending: string[] = [];

  for (const taskId of taskIds) {
    const source = byId.get(taskId);
    const status =
      source && source.deleted_at === null ? source.status : null;
    updateClose.run(status, id, taskId);
    if (status !== null && status !== 'done') {
      pending.push(taskId);
    }
  }

  db.prepare(`
    UPDATE sprints SET status = 'closed', closed_at = ?, updated_at = ? WHERE id = ?
  `).run(now, now, id);

  const closedRow = loadSprintRow(db, id);
  if (!closedRow) {
    throw new SprintError('SPRINT_NOT_FOUND', 404, 'Sprint no encontrado.');
  }
  const report = buildSprintReportTx(db, closedRow, now);
  db.prepare('UPDATE sprints SET report_json = ? WHERE id = ?').run(
    JSON.stringify(report),
    id
  );

  let rolloverSprint: Sprint | null = null;
  if (input.rollover === true) {
    const duration = daysBetween(row.start_date, row.end_date);
    const startDate = addDays(row.end_date, 1);
    const endDate = addDays(startDate, duration - 1);
    rolloverSprint = createSprintTx(db, {
      name: `${row.name} · Rollover`,
      goal: row.goal,
      startDate,
      endDate,
      taskIds: pending,
    });
    db.prepare(
      'UPDATE sprints SET rollover_sprint_id = ?, updated_at = ? WHERE id = ?'
    ).run(rolloverSprint.id, now, id);
  }

  const closed = loadSprintRow(db, id);
  if (!closed) {
    throw new SprintError('SPRINT_NOT_FOUND', 404, 'Sprint no encontrado.');
  }
  return { sprint: buildSprint(db, closed), rolloverSprint };
}

export function closeSprint(
  id: string,
  input: CloseSprintInput = {}
): CloseSprintResult {
  const db = getDb();
  return runInTransaction(db, () => closeSprintTx(db, id, input));
}

interface ImprovementRow extends Record<string, unknown> {
  id: string;
  sprint_id: string;
  proposal_id: string;
  project_id: string;
  project_name: string;
  task_id: string;
  task_code: string;
  task_title: string;
  proposal_title: string;
  created_at: string;
}

function mapImprovement(row: ImprovementRow): SprintImprovementApplication {
  return {
    id: row.id,
    sprintId: row.sprint_id,
    proposalId: row.proposal_id,
    proposalTitle: row.proposal_title,
    projectId: row.project_id,
    projectName: row.project_name,
    taskId: row.task_id,
    taskCode: row.task_code,
    taskTitle: row.task_title,
    createdAt: row.created_at,
  };
}

function loadImprovementTx(
  db: DatabaseSync,
  sprintId: string,
  proposalId: string
): SprintImprovementApplication | null {
  const row = toPlainOrNull<ImprovementRow>(
    db
      .prepare(
        'SELECT * FROM sprint_improvement_applications WHERE sprint_id = ? AND proposal_id = ?'
      )
      .get(sprintId, proposalId)
  );
  return row ? mapImprovement(row) : null;
}

export function listSprintImprovements(
  sprintId: string
): SprintImprovementApplication[] {
  const db = getDb();
  const row = loadSprintRow(db, sprintId);
  if (!row) {
    throw new SprintError('SPRINT_NOT_FOUND', 404, 'Sprint no encontrado.');
  }
  return toPlainList<ImprovementRow>(
    db
      .prepare(
        'SELECT * FROM sprint_improvement_applications WHERE sprint_id = ? ORDER BY created_at ASC, rowid ASC'
      )
      .all(sprintId)
  ).map(mapImprovement);
}

export interface ApplySprintImprovementInput {
  proposalId: string;
  projectId: string;
  title: string;
}

function applySprintImprovementTx(
  db: DatabaseSync,
  sprintId: string,
  input: ApplySprintImprovementInput
): SprintImprovementResult {
  const row = loadSprintRow(db, sprintId);
  if (!row) {
    throw new SprintError('SPRINT_NOT_FOUND', 404, 'Sprint no encontrado.');
  }
  if (row.status !== 'closed') {
    throw new SprintError(
      'SPRINT_NOT_CLOSED',
      409,
      'La mejora solo se puede aplicar sobre un sprint cerrado.',
      { status: row.status }
    );
  }
  const existing = loadImprovementTx(db, sprintId, input.proposalId);
  if (existing) {
    return { application: existing, created: false };
  }
  const report = safeParseJson<SprintReport | null>(row.report_json, null);
  if (!report) {
    throw new SprintError(
      'SPRINT_REPORT_MISSING',
      409,
      'El sprint cerrado no tiene reporte capturado.',
      { sprintId: row.id }
    );
  }
  const proposal = report.retro.proposals.find(
    (item) => item.id === input.proposalId
  );
  if (!proposal) {
    throw new SprintError(
      'PROPOSAL_NOT_FOUND',
      400,
      'La propuesta indicada no existe en la retrospectiva del sprint.',
      { proposalId: input.proposalId }
    );
  }
  const title = input.title.trim();
  if (title.length < 3) {
    throw new SprintError(
      'INVALID_TITLE',
      400,
      'El título de la tarea debe tener al menos 3 caracteres.'
    );
  }
  const project = toPlainOrNull<{
    id: string;
    name: string;
    status: ProjectStatus;
  }>(
    db
      .prepare('SELECT id, name, status FROM projects WHERE id = ?')
      .get(input.projectId)
  );
  if (!project) {
    throw new SprintError('PROJECT_NOT_FOUND', 400, 'Proyecto no encontrado.', {
      projectId: input.projectId,
    });
  }
  if (project.status === 'archived') {
    throw new SprintError(
      'PROJECT_ARCHIVED',
      409,
      'No se puede crear la tarea en un proyecto archivado.',
      { projectId: project.id }
    );
  }

  const task = createTaskTx(db, {
    projectId: project.id,
    title,
    description: `Mejora de retrospectiva del sprint ${row.name} · propuesta ${proposal.id}: ${proposal.title}`,
    status: 'backlog',
    priority: 'medium',
    storyPoints: 2,
    estimatedHours: 1,
  });

  const now = nowIso();
  const application: SprintImprovementApplication = {
    id: makeId('sprint_improvement'),
    sprintId,
    proposalId: proposal.id,
    proposalTitle: proposal.title,
    projectId: project.id,
    projectName: project.name,
    taskId: task.id,
    taskCode: task.code,
    taskTitle: task.title,
    createdAt: now,
  };

  db.prepare(`
    INSERT INTO sprint_improvement_applications (
      id, sprint_id, proposal_id, project_id, project_name, task_id, task_code,
      task_title, proposal_title, created_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    application.id,
    application.sprintId,
    application.proposalId,
    application.projectId,
    application.projectName,
    application.taskId,
    application.taskCode,
    application.taskTitle,
    application.proposalTitle,
    application.createdAt
  );

  return { application, created: true };
}

export function applySprintImprovement(
  sprintId: string,
  input: ApplySprintImprovementInput
): SprintImprovementResult {
  const db = getDb();
  return runInTransaction(db, () =>
    applySprintImprovementTx(db, sprintId, input)
  );
}
