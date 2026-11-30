import crypto from 'node:crypto';
import type { DatabaseSync } from 'node:sqlite';
import type {
  AiConfig,
  AppSettings,
  BacklogDraft,
  DailyCheckin,
  DailyProposedAction,
  Epic,
  FastModelKey,
  FastModelMetrics,
  GlobalChatMessage,
  GlobalChatRole,
  GrillMode,
  GrillRoundEntry,
  GrillSession,
  GrillSessionStatus,
  KanbanColumn,
  KanbanColumnInput,
  KanbanColumnNode,
  LifeScheduleBlock,
  McpConnector,
  McpConnectorStatus,
  McpTransport,
  Priority,
  Project,
  ProjectContextTag,
  ProjectDocument,
  ProjectStatus,
  ProjectTrashResponse,
  ProjectWithCounts,
  ScheduleBlockType,
  ScheduleCapacitySummary,
  Task,
  TaskAiDecisionMeta,
  TaskStatus,
  UiConfig,
  UserStory,
  WipSummary,
} from '@/types/scrum';
import { DAILY_ACTIVE_SPRINT_SUBQUERY } from './daily-sprint-association';
import { getDb, toPlainList, toPlainOrNull } from './index';
import { getDefaultAiConfig, getDefaultUiConfig } from './schema';

export class WipLimitExceededError extends Error {
  readonly code = 'WIP_LIMIT_REACHED' as const;
  readonly statusCode = 409 as const;
  readonly wipSummary: WipSummary;

  constructor(message: string, wipSummary: WipSummary) {
    super(message);
    this.name = 'WipLimitExceededError';
    this.wipSummary = wipSummary;
  }
}

export class ProtectedBlockOverlapError extends Error {
  readonly code = 'PROTECTED_BLOCK_OVERLAP' as const;
  readonly statusCode = 409 as const;

  constructor(message: string) {
    super(message);
    this.name = 'ProtectedBlockOverlapError';
  }
}

export class ScheduleIntervalError extends Error {
  readonly code = 'INVALID_SCHEDULE_INTERVAL' as const;
  readonly statusCode = 400 as const;

  constructor(message: string) {
    super(message);
    this.name = 'ScheduleIntervalError';
  }
}

interface SettingRow extends Record<string, unknown> {
  key: string;
  value_json: string;
  updated_at: string;
}

interface ProjectRow extends Record<string, unknown> {
  id: string;
  name: string;
  slug: string;
  description: string;
  context_tag: ProjectContextTag;
  priority: Priority;
  wip_limit: number;
  status: ProjectStatus;
  sprint_goal: string | null;
  created_at: string;
  updated_at: string;
}

interface ProjectWithCountsRow extends ProjectRow {
  document_count: number;
  epic_count: number;
  story_count: number;
  task_count: number;
  in_progress_count: number;
  done_count: number;
  total_story_points: number;
  completed_story_points: number;
}

interface DocumentRow extends Record<string, unknown> {
  id: string;
  project_id: string;
  filename: string;
  mime_type: string;
  size_bytes: number;
  extracted_text: string;
  created_at: string;
}

interface GrillSessionRow extends Record<string, unknown> {
  id: string;
  project_id: string;
  mode: GrillMode;
  status: GrillSessionStatus;
  current_round: number;
  max_rounds: number;
  messages_json: string;
  draft_backlog_json: string | null;
  created_at: string;
  updated_at: string;
}

interface EpicRow extends Record<string, unknown> {
  id: string;
  project_id: string;
  code: string;
  title: string;
  description: string;
  color: string;
  sort_order: number;
  deleted_at: string | null;
  created_at: string;
}

interface UserStoryRow extends Record<string, unknown> {
  id: string;
  project_id: string;
  epic_id: string | null;
  code: string;
  title: string;
  description: string;
  acceptance_criteria_json: string;
  story_points: number;
  priority: Priority;
  deleted_at: string | null;
  created_at: string;
}

interface TaskRow extends Record<string, unknown> {
  id: string;
  project_id: string;
  epic_id: string | null;
  story_id: string | null;
  column_id: string | null;
  code: string;
  title: string;
  description: string;
  status: TaskStatus;
  priority: Priority;
  story_points: number;
  estimated_minutes: number;
  estimated_hours: number | null;
  position: number;
  ai_decision_meta_json: string | null;
  deleted_at: string | null;
  created_at: string;
  updated_at: string;
  project_name?: string;
  epic_title?: string | null;
  epic_color?: string | null;
  story_code?: string | null;
  column_label?: string | null;
}

interface KanbanColumnRow extends Record<string, unknown> {
  id: string;
  project_id: string | null;
  parent_id: string | null;
  key: string;
  label: string;
  category: TaskStatus;
  accent: string;
  wip_limit: number | null;
  sort_order: number;
  created_at: string;
}

interface LifeScheduleBlockRow extends Record<string, unknown> {
  id: string;
  day_of_week: number;
  start_time: string;
  end_time: string;
  block_type: ScheduleBlockType;
  label: string;
  is_protected: number;
  created_at: string;
  updated_at: string;
}

interface DailyCheckinRow extends Record<string, unknown> {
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
  source: 'ai' | 'fallback';
  sprint_id: string | null;
  sprint_association_recorded: number | null;
  created_at: string;
  updated_at: string;
}

interface FastModelSampleRow extends Record<string, unknown> {
  id: string;
  model_key: FastModelKey;
  text: string;
  label: string;
  source: string;
  created_at: string;
}

interface FastModelArtifactRow extends Record<string, unknown> {
  model_key: FastModelKey;
  weights_json: string;
  metrics_json: string;
  trained_at: string;
}

interface ChatMessageRow extends Record<string, unknown> {
  id: string;
  scope_project_id: string | null;
  role: GlobalChatRole;
  content: string;
  route_tier: 'fast_ml' | 'large_llm' | 'fallback';
  intent: string | null;
  metadata_json: string | null;
  created_at: string;
}

interface McpConnectorRow extends Record<string, unknown> {
  id: string;
  name: string;
  provider: string;
  transport: McpTransport;
  enabled: number;
  config_json: string;
  last_status: McpConnectorStatus;
  last_checked_at: string | null;
  created_at: string;
  updated_at: string;
}

function nowIso(): string {
  return new Date().toISOString();
}

function makeId(prefix: string): string {
  return `${prefix}_${crypto.randomUUID()}`;
}

function slugify(value: string): string {
  const base = value
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
  return base || 'proyecto';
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
    } catch {
      // Ignore rollback errors if connection already rolled back
    }
    throw error;
  }
}

function padCode(num: number): string {
  return String(num).padStart(2, '0');
}

function getNextCodeNumber(
  db: DatabaseSync,
  table: 'epics' | 'user_stories' | 'tasks',
  projectId: string,
  prefix: string
): number {
  const rows = toPlainList<{ code: string }>(
    db
      .prepare(`SELECT code FROM ${table} WHERE project_id = ?`)
      .all(projectId)
  );
  let maxNum = 0;
  const regex = new RegExp(`^${prefix}-(\\d+)$`, 'i');
  for (const row of rows) {
    const match = regex.exec(row.code);
    if (match) {
      const parsed = Number.parseInt(match[1], 10);
      if (Number.isFinite(parsed) && parsed > maxNum) {
        maxNum = parsed;
      }
    }
  }
  return maxNum + 1;
}

function normalizeDuration(input: {
  estimatedHours?: number;
  estimatedMinutes?: number;
}): { estimatedHours: number; estimatedMinutes: number } {
  if (
    input.estimatedHours !== undefined &&
    Number.isFinite(input.estimatedHours)
  ) {
    const clampedHours = Math.min(
      200,
      Math.max(0.25, Math.round(input.estimatedHours * 100) / 100)
    );
    return {
      estimatedHours: clampedHours,
      estimatedMinutes: Math.max(5, Math.round(clampedHours * 60)),
    };
  }

  if (
    input.estimatedMinutes !== undefined &&
    Number.isFinite(input.estimatedMinutes)
  ) {
    const minutes = Math.max(5, Math.floor(input.estimatedMinutes));
    const hours = Math.min(
      200,
      Math.max(0.25, Math.round((minutes / 60) * 4) / 4)
    );
    return {
      estimatedHours: hours,
      estimatedMinutes: minutes,
    };
  }

  return {
    estimatedHours: 1,
    estimatedMinutes: 60,
  };
}

function mapProject(row: ProjectRow): Project {
  return {
    id: row.id,
    name: row.name,
    slug: row.slug,
    description: row.description,
    contextTag: row.context_tag,
    priority: row.priority,
    wipLimit: Number(row.wip_limit),
    status: row.status,
    sprintGoal: row.sprint_goal ?? null,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

function mapProjectWithCounts(row: ProjectWithCountsRow): ProjectWithCounts {
  return {
    ...mapProject(row),
    documentCount: Number(row.document_count ?? 0),
    epicCount: Number(row.epic_count ?? 0),
    storyCount: Number(row.story_count ?? 0),
    taskCount: Number(row.task_count ?? 0),
    inProgressCount: Number(row.in_progress_count ?? 0),
    doneCount: Number(row.done_count ?? 0),
    totalStoryPoints: Number(row.total_story_points ?? 0),
    completedStoryPoints: Number(row.completed_story_points ?? 0),
  };
}

function mapDocument(row: DocumentRow): ProjectDocument {
  return {
    id: row.id,
    projectId: row.project_id,
    filename: row.filename,
    mimeType: row.mime_type,
    sizeBytes: Number(row.size_bytes),
    extractedText: row.extracted_text,
    createdAt: row.created_at,
  };
}

function mapGrillSession(row: GrillSessionRow): GrillSession {
  return {
    id: row.id,
    projectId: row.project_id,
    mode: row.mode,
    status: row.status,
    currentRound: Number(row.current_round),
    maxRounds: Number(row.max_rounds),
    messages: safeParseJson<GrillRoundEntry[]>(row.messages_json, []),
    draftBacklog: safeParseJson<BacklogDraft | null>(
      row.draft_backlog_json,
      null
    ),
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

function mapEpic(row: EpicRow): Epic {
  return {
    id: row.id,
    projectId: row.project_id,
    code: row.code,
    title: row.title,
    description: row.description,
    color: row.color,
    sortOrder: Number(row.sort_order),
    deletedAt: row.deleted_at ?? null,
    createdAt: row.created_at,
  };
}

function mapUserStory(row: UserStoryRow): UserStory {
  return {
    id: row.id,
    projectId: row.project_id,
    epicId: row.epic_id ?? null,
    code: row.code,
    title: row.title,
    description: row.description,
    acceptanceCriteria: safeParseJson<string[]>(
      row.acceptance_criteria_json,
      []
    ),
    storyPoints: Number(row.story_points),
    priority: row.priority,
    deletedAt: row.deleted_at ?? null,
    createdAt: row.created_at,
  };
}

function mapTask(row: TaskRow): Task {
  const minutes = Number(row.estimated_minutes);
  const hours =
    row.estimated_hours !== null && row.estimated_hours !== undefined
      ? Number(row.estimated_hours)
      : Math.round((minutes / 60) * 100) / 100;

  return {
    id: row.id,
    projectId: row.project_id,
    epicId: row.epic_id ?? null,
    storyId: row.story_id ?? null,
    columnId: row.column_id ?? null,
    ...(row.column_label ? { columnLabel: row.column_label } : {}),
    code: row.code,
    title: row.title,
    description: row.description,
    status: row.status,
    priority: row.priority,
    storyPoints: Number(row.story_points),
    estimatedHours: hours,
    estimatedMinutes: minutes,
    position: Number(row.position),
    aiDecisionMeta: safeParseJson<TaskAiDecisionMeta | null>(
      row.ai_decision_meta_json,
      null
    ),
    deletedAt: row.deleted_at ?? null,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    ...(row.project_name ? { projectName: row.project_name } : {}),
    ...(row.epic_title ? { epicTitle: row.epic_title } : {}),
    ...(row.epic_color ? { epicColor: row.epic_color } : {}),
    ...(row.story_code ? { storyCode: row.story_code } : {}),
  };
}

function mapKanbanColumn(row: KanbanColumnRow): KanbanColumn {
  return {
    id: row.id,
    projectId: row.project_id ?? null,
    parentId: row.parent_id ?? null,
    key: row.key,
    label: row.label,
    category: row.category,
    accent: row.accent,
    wipLimit:
      row.wip_limit !== null && row.wip_limit !== undefined
        ? Number(row.wip_limit)
        : null,
    sortOrder: Number(row.sort_order),
    createdAt: row.created_at,
  };
}

function mapScheduleBlock(row: LifeScheduleBlockRow): LifeScheduleBlock {
  return {
    id: row.id,
    dayOfWeek: Number(row.day_of_week),
    startTime: row.start_time,
    endTime: row.end_time,
    blockType: row.block_type,
    label: row.label,
    isProtected: Boolean(row.is_protected),
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

function mapDailyCheckin(row: DailyCheckinRow): DailyCheckin {
  return {
    id: row.id,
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
    sprintId: row.sprint_id ?? null,
    sprintAssociationRecorded:
      row.sprint_association_recorded === null ||
      row.sprint_association_recorded === undefined
        ? null
        : Number(row.sprint_association_recorded) === 1,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

function mapChatMessage(row: ChatMessageRow): GlobalChatMessage {
  return {
    id: row.id,
    scopeProjectId: row.scope_project_id ?? null,
    role: row.role,
    content: row.content,
    routeTier: row.route_tier,
    intent: row.intent ?? null,
    metadata: safeParseJson<GlobalChatMessage['metadata']>(
      row.metadata_json,
      null
    ),
    createdAt: row.created_at,
  };
}

function mapMcpConnector(row: McpConnectorRow): McpConnector {
  return {
    id: row.id,
    name: row.name,
    provider: row.provider,
    transport: row.transport,
    enabled: Boolean(row.enabled),
    config: safeParseJson<Record<string, unknown>>(row.config_json, {}),
    lastStatus: row.last_status,
    lastCheckedAt: row.last_checked_at ?? null,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

// ---------------------------------------------------------------------------
// Settings
// ---------------------------------------------------------------------------

export function getSettings(): AppSettings {
  const db = getDb();
  const rows = toPlainList<SettingRow>(
    db.prepare('SELECT key, value_json, updated_at FROM app_settings').all()
  );

  const defaultAi = getDefaultAiConfig();
  const defaultUi = getDefaultUiConfig();

  let aiConfig: AiConfig = defaultAi;
  let uiConfig: UiConfig = defaultUi;

  for (const row of rows) {
    if (row.key === 'ai_config') {
      aiConfig = {
        ...defaultAi,
        ...safeParseJson<Partial<AiConfig>>(row.value_json, {}),
      };
    } else if (row.key === 'ui_config') {
      uiConfig = {
        ...defaultUi,
        ...safeParseJson<Partial<UiConfig>>(row.value_json, {}),
      };
    }
  }

  return { aiConfig, uiConfig };
}

export function updateSettings(patch: {
  aiConfig?: Partial<AiConfig>;
  uiConfig?: Partial<UiConfig>;
}): AppSettings {
  const db = getDb();
  const current = getSettings();
  const now = nowIso();

  const nextAi: AiConfig = patch.aiConfig
    ? { ...current.aiConfig, ...patch.aiConfig }
    : current.aiConfig;
  const nextUi: UiConfig = patch.uiConfig
    ? { ...current.uiConfig, ...patch.uiConfig }
    : current.uiConfig;

  const upsert = db.prepare(`
    INSERT INTO app_settings (key, value_json, updated_at)
    VALUES (?, ?, ?)
    ON CONFLICT(key) DO UPDATE SET
      value_json = excluded.value_json,
      updated_at = excluded.updated_at
  `);

  runInTransaction(db, () => {
    if (patch.aiConfig) {
      upsert.run('ai_config', JSON.stringify(nextAi), now);
    }
    if (patch.uiConfig) {
      upsert.run('ui_config', JSON.stringify(nextUi), now);
    }
  });

  return { aiConfig: nextAi, uiConfig: nextUi };
}

// ---------------------------------------------------------------------------
// Projects
// ---------------------------------------------------------------------------

const PROJECT_WITH_COUNTS_SQL = `
  SELECT
    p.*,
    (SELECT COUNT(*) FROM project_documents d WHERE d.project_id = p.id) AS document_count,
    (SELECT COUNT(*) FROM epics e WHERE e.project_id = p.id AND e.deleted_at IS NULL) AS epic_count,
    (SELECT COUNT(*) FROM user_stories s WHERE s.project_id = p.id AND s.deleted_at IS NULL) AS story_count,
    (SELECT COUNT(*) FROM tasks t WHERE t.project_id = p.id AND t.deleted_at IS NULL) AS task_count,
    (SELECT COUNT(*) FROM tasks t WHERE t.project_id = p.id AND t.deleted_at IS NULL AND t.status = 'in_progress') AS in_progress_count,
    (SELECT COUNT(*) FROM tasks t WHERE t.project_id = p.id AND t.deleted_at IS NULL AND t.status = 'done') AS done_count,
    (SELECT COALESCE(SUM(t.story_points), 0) FROM tasks t WHERE t.project_id = p.id AND t.deleted_at IS NULL) AS total_story_points,
    (SELECT COALESCE(SUM(t.story_points), 0) FROM tasks t WHERE t.project_id = p.id AND t.deleted_at IS NULL AND t.status = 'done') AS completed_story_points
  FROM projects p
`;

export function listProjects(): ProjectWithCounts[] {
  const db = getDb();
  const rows = toPlainList<ProjectWithCountsRow>(
    db
      .prepare(
        `${PROJECT_WITH_COUNTS_SQL} ORDER BY p.updated_at DESC, p.created_at DESC`
      )
      .all()
  );
  return rows.map(mapProjectWithCounts);
}

export function getProjectById(id: string): ProjectWithCounts | null {
  const db = getDb();
  const row = toPlainOrNull<ProjectWithCountsRow>(
    db.prepare(`${PROJECT_WITH_COUNTS_SQL} WHERE p.id = ?`).get(id)
  );
  return row ? mapProjectWithCounts(row) : null;
}

export function createProject(input: {
  name: string;
  description: string;
  contextTag?: ProjectContextTag;
  priority?: Priority;
  wipLimit?: number;
  status?: ProjectStatus;
  sprintGoal?: string | null;
}): Project {
  const db = getDb();
  const now = nowIso();
  const settings = getSettings();
  const id = makeId('proj');
  const slug = slugify(input.name);
  const wipLimit =
    input.wipLimit !== undefined && input.wipLimit > 0
      ? Math.floor(input.wipLimit)
      : settings.aiConfig.defaultWipLimit;

  db.prepare(`
    INSERT INTO projects (
      id, name, slug, description, context_tag, priority, wip_limit, status, sprint_goal, created_at, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    id,
    input.name.trim(),
    slug,
    input.description.trim(),
    input.contextTag ?? 'flexible',
    input.priority ?? 'medium',
    wipLimit,
    input.status ?? 'active',
    input.sprintGoal ?? null,
    now,
    now
  );

  const row = toPlainOrNull<ProjectRow>(
    db.prepare('SELECT * FROM projects WHERE id = ?').get(id)
  );
  if (!row) {
    throw new Error('Failed to load newly created project.');
  }
  return mapProject(row);
}

export function updateProject(
  id: string,
  patch: Partial<
    Pick<
      Project,
      | 'name'
      | 'description'
      | 'contextTag'
      | 'priority'
      | 'wipLimit'
      | 'status'
      | 'sprintGoal'
    >
  >
): Project | null {
  const db = getDb();
  const existing = toPlainOrNull<ProjectRow>(
    db.prepare('SELECT * FROM projects WHERE id = ?').get(id)
  );
  if (!existing) return null;

  const now = nowIso();
  const nextName = patch.name !== undefined ? patch.name.trim() : existing.name;
  const nextSlug = patch.name !== undefined ? slugify(nextName) : existing.slug;

  db.prepare(`
    UPDATE projects
    SET name = ?, slug = ?, description = ?, context_tag = ?, priority = ?, wip_limit = ?, status = ?, sprint_goal = ?, updated_at = ?
    WHERE id = ?
  `).run(
    nextName,
    nextSlug,
    patch.description !== undefined
      ? patch.description.trim()
      : existing.description,
    patch.contextTag ?? existing.context_tag,
    patch.priority ?? existing.priority,
    patch.wipLimit !== undefined
      ? Math.max(1, Math.floor(patch.wipLimit))
      : existing.wip_limit,
    patch.status ?? existing.status,
    patch.sprintGoal !== undefined ? patch.sprintGoal : existing.sprint_goal,
    now,
    id
  );

  const updated = toPlainOrNull<ProjectRow>(
    db.prepare('SELECT * FROM projects WHERE id = ?').get(id)
  );
  return updated ? mapProject(updated) : null;
}

export function deleteProject(id: string): boolean {
  const db = getDb();
  const result = db.prepare('DELETE FROM projects WHERE id = ?').run(id);
  return Number(result.changes) > 0;
}

// ---------------------------------------------------------------------------
// Project Documents
// ---------------------------------------------------------------------------

export function listProjectDocuments(projectId: string): ProjectDocument[] {
  const db = getDb();
  const rows = toPlainList<DocumentRow>(
    db
      .prepare(
        'SELECT * FROM project_documents WHERE project_id = ? ORDER BY created_at DESC, rowid DESC'
      )
      .all(projectId)
  );
  return rows.map(mapDocument);
}

export function addProjectDocument(input: {
  projectId: string;
  filename: string;
  mimeType: string;
  sizeBytes: number;
  extractedText: string;
}): ProjectDocument {
  const db = getDb();
  const id = makeId('doc');
  const now = nowIso();

  db.prepare(`
    INSERT INTO project_documents (
      id, project_id, filename, mime_type, size_bytes, extracted_text, created_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?)
  `).run(
    id,
    input.projectId,
    input.filename,
    input.mimeType,
    input.sizeBytes,
    input.extractedText,
    now
  );

  db.prepare('UPDATE projects SET updated_at = ? WHERE id = ?').run(
    now,
    input.projectId
  );

  const row = toPlainOrNull<DocumentRow>(
    db.prepare('SELECT * FROM project_documents WHERE id = ?').get(id)
  );
  if (!row) {
    throw new Error('Failed to load inserted project document.');
  }
  return mapDocument(row);
}

export function deleteProjectDocument(id: string): boolean {
  const db = getDb();
  const result = db
    .prepare('DELETE FROM project_documents WHERE id = ?')
    .run(id);
  return Number(result.changes) > 0;
}

// ---------------------------------------------------------------------------
// Grill Sessions
// ---------------------------------------------------------------------------

export function getLatestGrillSession(projectId: string): GrillSession | null {
  const db = getDb();
  const row = toPlainOrNull<GrillSessionRow>(
    db
      .prepare(
        'SELECT * FROM grill_sessions WHERE project_id = ? ORDER BY updated_at DESC, created_at DESC LIMIT 1'
      )
      .get(projectId)
  );
  return row ? mapGrillSession(row) : null;
}

export function getGrillSessionById(sessionId: string): GrillSession | null {
  const db = getDb();
  const row = toPlainOrNull<GrillSessionRow>(
    db.prepare('SELECT * FROM grill_sessions WHERE id = ?').get(sessionId)
  );
  return row ? mapGrillSession(row) : null;
}

export function createGrillSession(input: {
  projectId: string;
  mode: GrillMode;
  maxRounds: number;
  initialRound?: GrillRoundEntry;
}): GrillSession {
  const db = getDb();
  const id = makeId('grill');
  const now = nowIso();
  const messages = input.initialRound ? [input.initialRound] : [];
  const status: GrillSessionStatus =
    input.initialRound?.readyForBacklog ? 'ready' : 'in_progress';
  const currentRound = input.initialRound ? input.initialRound.round : 0;

  db.prepare(`
    INSERT INTO grill_sessions (
      id, project_id, mode, status, current_round, max_rounds, messages_json, draft_backlog_json, created_at, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    id,
    input.projectId,
    input.mode,
    status,
    currentRound,
    input.maxRounds,
    JSON.stringify(messages),
    null,
    now,
    now
  );

  const row = toPlainOrNull<GrillSessionRow>(
    db.prepare('SELECT * FROM grill_sessions WHERE id = ?').get(id)
  );
  if (!row) {
    throw new Error('Failed to load created grill session.');
  }
  return mapGrillSession(row);
}

export function updateGrillSession(
  sessionId: string,
  patch: Partial<
    Pick<GrillSession, 'status' | 'currentRound' | 'messages' | 'draftBacklog'>
  >
): GrillSession | null {
  const db = getDb();
  const existing = toPlainOrNull<GrillSessionRow>(
    db.prepare('SELECT * FROM grill_sessions WHERE id = ?').get(sessionId)
  );
  if (!existing) return null;

  const now = nowIso();
  const nextMessagesJson =
    patch.messages !== undefined
      ? JSON.stringify(patch.messages)
      : existing.messages_json;
  const nextDraftJson =
    patch.draftBacklog !== undefined
      ? patch.draftBacklog === null
        ? null
        : JSON.stringify(patch.draftBacklog)
      : existing.draft_backlog_json;

  db.prepare(`
    UPDATE grill_sessions
    SET status = ?, current_round = ?, messages_json = ?, draft_backlog_json = ?, updated_at = ?
    WHERE id = ?
  `).run(
    patch.status ?? existing.status,
    patch.currentRound ?? existing.current_round,
    nextMessagesJson,
    nextDraftJson,
    now,
    sessionId
  );

  const updated = toPlainOrNull<GrillSessionRow>(
    db.prepare('SELECT * FROM grill_sessions WHERE id = ?').get(sessionId)
  );
  return updated ? mapGrillSession(updated) : null;
}

// ---------------------------------------------------------------------------
// Kanban Multi-Level Columns
// ---------------------------------------------------------------------------

function loadEffectiveColumnRowsTx(
  db: DatabaseSync,
  projectId?: string | null
): KanbanColumnRow[] {
  if (projectId) {
    const projectRows = toPlainList<KanbanColumnRow>(
      db
        .prepare(
          'SELECT * FROM kanban_columns WHERE project_id = ? ORDER BY sort_order ASC, created_at ASC'
        )
        .all(projectId)
    );
    if (projectRows.length > 0) {
      return projectRows;
    }
  }

  return toPlainList<KanbanColumnRow>(
    db
      .prepare(
        'SELECT * FROM kanban_columns WHERE project_id IS NULL ORDER BY sort_order ASC, created_at ASC'
      )
      .all()
  );
}

function buildColumnTreeFromFlat(columns: KanbanColumn[]): KanbanColumnNode[] {
  const nodeMap = new Map<string, KanbanColumnNode>();
  for (const col of columns) {
    nodeMap.set(col.id, { ...col, children: [] });
  }

  const roots: KanbanColumnNode[] = [];
  for (const col of columns) {
    const node = nodeMap.get(col.id)!;
    if (col.parentId && nodeMap.has(col.parentId)) {
      nodeMap.get(col.parentId)!.children.push(node);
    } else {
      roots.push(node);
    }
  }

  const sortRecursive = (nodes: KanbanColumnNode[]) => {
    nodes.sort((a, b) => a.sortOrder - b.sortOrder);
    for (const node of nodes) {
      sortRecursive(node.children);
    }
  };
  sortRecursive(roots);
  roots.sort(
    (a, b) =>
      CANONICAL_CATEGORY_ORDER.indexOf(a.category) -
        CANONICAL_CATEGORY_ORDER.indexOf(b.category) ||
      a.sortOrder - b.sortOrder
  );
  return roots;
}

export const CANONICAL_CATEGORY_ORDER: TaskStatus[] = [
  'backlog',
  'todo',
  'in_progress',
  'blocked',
  'done',
];

function inheritCategory(
  nodes: KanbanColumnInput[],
  category: TaskStatus
): KanbanColumnInput[] {
  return nodes.map((n, i) => ({
    ...n,
    category,
    sortOrder: i,
    children: inheritCategory(n.children ?? [], category),
  }));
}

/**
 * Roots always follow Backlog → To Do → In Progress → Blocked → Done.
 * Several roots with the same category are grouped under the first one;
 * ordering is only meaningful inside each group.
 */
export function normalizeCanonicalTree(
  tree: KanbanColumnInput[]
): KanbanColumnInput[] {
  const result: KanbanColumnInput[] = [];
  for (const category of CANONICAL_CATEGORY_ORDER) {
    const roots = tree.filter((n) => n.category === category);
    if (roots.length === 0) continue;
    const [first, ...rest] = roots;
    let group: KanbanColumnInput;
    if (rest.length === 0) {
      group = first;
    } else {
      const firstChildren = first.children ?? [];
      const baseChildren =
        firstChildren.length > 0
          ? firstChildren
          : [{ ...first, id: undefined, parentId: null, children: [] }];
      group = { ...first, children: [...baseChildren, ...rest] };
    }
    result.push({
      ...group,
      category,
      sortOrder: result.length,
      children: inheritCategory(group.children ?? [], category),
    });
  }
  return result;
}

function getLeafNodes(nodes: KanbanColumnNode[]): KanbanColumnNode[] {
  const leaves: KanbanColumnNode[] = [];
  const walk = (list: KanbanColumnNode[]) => {
    for (const node of list) {
      if (node.children.length === 0) {
        leaves.push(node);
      } else {
        walk(node.children);
      }
    }
  };
  walk(nodes);
  return leaves;
}

function findFirstLeafInSubtree(node: KanbanColumnNode): KanbanColumnNode {
  if (node.children.length === 0) return node;
  return findFirstLeafInSubtree(node.children[0]);
}

function resolveLeafColumnTx(
  db: DatabaseSync,
  projectId: string,
  options: { columnId?: string | null; status?: TaskStatus }
): { column: KanbanColumnNode | null; status: TaskStatus } {
  const flat = loadEffectiveColumnRowsTx(db, projectId).map(mapKanbanColumn);
  const tree = buildColumnTreeFromFlat(flat);
  const leaves = getLeafNodes(tree);

  const findNodeById = (
    nodes: KanbanColumnNode[],
    targetId: string
  ): KanbanColumnNode | null => {
    for (const node of nodes) {
      if (node.id === targetId) return node;
      const found = findNodeById(node.children, targetId);
      if (found) return found;
    }
    return null;
  };

  if (options.columnId) {
    const matched = findNodeById(tree, options.columnId);
    if (matched) {
      const leaf = findFirstLeafInSubtree(matched);
      return { column: leaf, status: leaf.category };
    }
  }

  const targetStatus = options.status ?? 'backlog';
  const matchingLeaf = leaves.find((leaf) => leaf.category === targetStatus);
  if (matchingLeaf) {
    return { column: matchingLeaf, status: targetStatus };
  }

  return { column: null, status: targetStatus };
}

export function listKanbanColumns(projectId?: string): KanbanColumn[] {
  const db = getDb();
  return loadEffectiveColumnRowsTx(db, projectId).map(mapKanbanColumn);
}

export function getKanbanColumnTree(projectId?: string): KanbanColumnNode[] {
  return buildColumnTreeFromFlat(listKanbanColumns(projectId));
}

export function saveKanbanColumns(
  projectId: string | null,
  tree: KanbanColumnInput[]
): KanbanColumnNode[] {
  const db = getDb();
  const now = nowIso();

  runInTransaction(db, () => {
    if (projectId !== null) {
      const proj = toPlainOrNull<{ id: string }>(
        db.prepare('SELECT id FROM projects WHERE id = ?').get(projectId)
      );
      if (!proj) {
        throw new Error(`Project not found: ${projectId}`);
      }
    }

    const existingOwnedIds = new Set(
      toPlainList<{ id: string }>(
        projectId !== null
          ? db
              .prepare('SELECT id FROM kanban_columns WHERE project_id = ?')
              .all(projectId)
          : db
              .prepare('SELECT id FROM kanban_columns WHERE project_id IS NULL')
              .all()
      ).map((r) => r.id)
    );

    if (projectId !== null) {
      db.prepare('DELETE FROM kanban_columns WHERE project_id = ?').run(
        projectId
      );
    } else {
      db.prepare('DELETE FROM kanban_columns WHERE project_id IS NULL').run();
    }

    const otherProjectIds = new Set(
      toPlainList<{ id: string }>(
        db.prepare('SELECT id FROM kanban_columns').all()
      ).map((r) => r.id)
    );

    const usedIds = new Set<string>();
    const idRemap = new Map<string, string>();
    const flattened: Array<{
      id: string;
      parentId: string | null;
      key: string;
      label: string;
      category: TaskStatus;
      accent: string;
      wipLimit: number | null;
      sortOrder: number;
    }> = [];

    const walkInsert = (
      nodes: KanbanColumnInput[],
      parentId: string | null
    ) => {
      nodes.forEach((node, index) => {
        const requestedId = node.id?.trim();
        let assignedId: string;
        if (
          requestedId &&
          !otherProjectIds.has(requestedId) &&
          !usedIds.has(requestedId) &&
          (projectId === null || existingOwnedIds.has(requestedId))
        ) {
          assignedId = requestedId;
        } else {
          assignedId = makeId('col');
          if (requestedId && !idRemap.has(requestedId)) {
            idRemap.set(requestedId, assignedId);
          }
        }
        usedIds.add(assignedId);

        flattened.push({
          id: assignedId,
          parentId,
          key: node.key.trim() || slugify(node.label),
          label: node.label.trim(),
          category: node.category,
          accent: node.accent.trim() || '#00E5FF',
          wipLimit:
            node.wipLimit !== undefined && node.wipLimit !== null
              ? Math.max(1, Math.floor(node.wipLimit))
              : null,
          sortOrder: index,
        });

        if (node.children && node.children.length > 0) {
          walkInsert(node.children, assignedId);
        }
      });
    };

    walkInsert(normalizeCanonicalTree(tree), null);

    const insertStmt = db.prepare(`
      INSERT INTO kanban_columns (
        id, project_id, parent_id, key, label, category, accent, wip_limit, sort_order, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);

    for (const col of flattened) {
      insertStmt.run(
        col.id,
        projectId,
        col.parentId,
        col.key,
        col.label,
        col.category,
        col.accent,
        col.wipLimit,
        col.sortOrder,
        now
      );
    }

    // Reassign tasks pointing to remapped, parent, or deleted columns
    const savedFlat = loadEffectiveColumnRowsTx(db, projectId ?? undefined).map(
      mapKanbanColumn
    );
    const savedTree = buildColumnTreeFromFlat(savedFlat);
    const savedLeaves = getLeafNodes(savedTree);

    if (savedLeaves.length > 0) {
      const nodeById = new Map<string, KanbanColumnNode>();
      const registerNodes = (nodes: KanbanColumnNode[]) => {
        for (const n of nodes) {
          nodeById.set(n.id, n);
          registerNodes(n.children);
        }
      };
      registerNodes(savedTree);

      const affectedTasks = toPlainList<{
        id: string;
        status: TaskStatus;
        column_id: string | null;
      }>(
        projectId !== null
          ? db
              .prepare(
                'SELECT id, status, column_id FROM tasks WHERE project_id = ?'
              )
              .all(projectId)
          : db
              .prepare(
                `SELECT t.id, t.status, t.column_id FROM tasks t
                 WHERE NOT EXISTS (SELECT 1 FROM kanban_columns kc WHERE kc.project_id = t.project_id)`
              )
              .all()
      );

      const updateTaskCol = db.prepare(
        'UPDATE tasks SET column_id = ?, status = ?, updated_at = ? WHERE id = ?'
      );

      for (const task of affectedTasks) {
        const candidateId = task.column_id
          ? idRemap.get(task.column_id) ?? task.column_id
          : null;
        const currentNode = candidateId ? nodeById.get(candidateId) : undefined;

        let targetLeaf: KanbanColumnNode;
        if (currentNode) {
          targetLeaf = findFirstLeafInSubtree(currentNode);
        } else {
          targetLeaf =
            savedLeaves.find((l) => l.category === task.status) ??
            savedLeaves[0];
        }

        if (
          task.column_id !== targetLeaf.id ||
          task.status !== targetLeaf.category
        ) {
          if (task.status !== targetLeaf.category) {
            recordSprintStatusEventTx(
              db,
              task.id,
              task.status,
              targetLeaf.category,
              now
            );
          }
          updateTaskCol.run(targetLeaf.id, targetLeaf.category, now, task.id);
        }
      }
    }
  });

  return getKanbanColumnTree(projectId ?? undefined);
}

// ---------------------------------------------------------------------------
// Epics & User Stories (with Soft-Delete / Restore)
// ---------------------------------------------------------------------------

export function listEpics(projectId: string): Epic[] {
  const db = getDb();
  const rows = toPlainList<EpicRow>(
    db
      .prepare(
        'SELECT * FROM epics WHERE project_id = ? AND deleted_at IS NULL ORDER BY sort_order ASC, created_at ASC'
      )
      .all(projectId)
  );
  return rows.map(mapEpic);
}

export function listUserStories(projectId: string): UserStory[] {
  const db = getDb();
  const rows = toPlainList<UserStoryRow>(
    db
      .prepare(
        'SELECT * FROM user_stories WHERE project_id = ? AND deleted_at IS NULL ORDER BY created_at ASC, rowid ASC'
      )
      .all(projectId)
  );
  return rows.map(mapUserStory);
}

export function softDeleteEpic(id: string): boolean {
  const db = getDb();
  const existing = toPlainOrNull<EpicRow>(
    db
      .prepare('SELECT * FROM epics WHERE id = ? AND deleted_at IS NULL')
      .get(id)
  );
  if (!existing) return false;

  const now = nowIso();
  runInTransaction(db, () => {
    db.prepare('UPDATE epics SET deleted_at = ? WHERE id = ?').run(now, id);
    db.prepare(
      'UPDATE user_stories SET deleted_at = ? WHERE epic_id = ? AND deleted_at IS NULL'
    ).run(now, id);
    db.prepare(
      `UPDATE tasks SET deleted_at = ?, updated_at = ?
       WHERE deleted_at IS NULL AND (
         epic_id = ? OR story_id IN (SELECT id FROM user_stories WHERE epic_id = ?)
       )`
    ).run(now, now, id, id);
    db.prepare('UPDATE projects SET updated_at = ? WHERE id = ?').run(
      now,
      existing.project_id
    );
  });

  return true;
}

export function restoreEpic(id: string): {
  epic: Epic;
  restoredStoriesCount: number;
  restoredTasksCount: number;
  movedToTodoCount: number;
} | null {
  const db = getDb();
  const existing = toPlainOrNull<EpicRow>(
    db
      .prepare('SELECT * FROM epics WHERE id = ? AND deleted_at IS NOT NULL')
      .get(id)
  );
  if (!existing) return null;

  const now = nowIso();
  let restoredStoriesCount = 0;
  let restoredTasksCount = 0;
  let movedToTodoCount = 0;

  runInTransaction(db, () => {
    db.prepare('UPDATE epics SET deleted_at = NULL WHERE id = ?').run(id);

    const storyRes = db
      .prepare(
        'UPDATE user_stories SET deleted_at = NULL WHERE epic_id = ? AND deleted_at IS NOT NULL'
      )
      .run(id);
    restoredStoriesCount = Number(storyRes.changes ?? 0);

    const deletedTasks = toPlainList<TaskRow>(
      db
        .prepare(
          `SELECT * FROM tasks
           WHERE deleted_at IS NOT NULL AND (
             epic_id = ? OR story_id IN (SELECT id FROM user_stories WHERE epic_id = ?)
           )
           ORDER BY position ASC, created_at ASC`
        )
        .all(id, id)
    );

    for (const t of deletedTasks) {
      const outcome = restoreSingleTaskTx(db, t, now);
      restoredTasksCount++;
      if (outcome.restoredToTodo) {
        movedToTodoCount++;
      }
    }

    db.prepare('UPDATE projects SET updated_at = ? WHERE id = ?').run(
      now,
      existing.project_id
    );
  });

  const restoredRow = toPlainOrNull<EpicRow>(
    db.prepare('SELECT * FROM epics WHERE id = ?').get(id)
  );
  if (!restoredRow) return null;

  return {
    epic: mapEpic(restoredRow),
    restoredStoriesCount,
    restoredTasksCount,
    movedToTodoCount,
  };
}

export function softDeleteUserStory(id: string): boolean {
  const db = getDb();
  const existing = toPlainOrNull<UserStoryRow>(
    db
      .prepare('SELECT * FROM user_stories WHERE id = ? AND deleted_at IS NULL')
      .get(id)
  );
  if (!existing) return false;

  const now = nowIso();
  runInTransaction(db, () => {
    db.prepare('UPDATE user_stories SET deleted_at = ? WHERE id = ?').run(
      now,
      id
    );
    db.prepare(
      'UPDATE tasks SET deleted_at = ?, updated_at = ? WHERE story_id = ? AND deleted_at IS NULL'
    ).run(now, now, id);
    db.prepare('UPDATE projects SET updated_at = ? WHERE id = ?').run(
      now,
      existing.project_id
    );
  });

  return true;
}

export function restoreUserStory(id: string): {
  userStory: UserStory;
  restoredTasksCount: number;
  movedToTodoCount: number;
} | null {
  const db = getDb();
  const existing = toPlainOrNull<UserStoryRow>(
    db
      .prepare(
        'SELECT * FROM user_stories WHERE id = ? AND deleted_at IS NOT NULL'
      )
      .get(id)
  );
  if (!existing) return null;

  const now = nowIso();
  let restoredTasksCount = 0;
  let movedToTodoCount = 0;

  runInTransaction(db, () => {
    if (existing.epic_id) {
      db.prepare(
        'UPDATE epics SET deleted_at = NULL WHERE id = ? AND deleted_at IS NOT NULL'
      ).run(existing.epic_id);
    }

    db.prepare('UPDATE user_stories SET deleted_at = NULL WHERE id = ?').run(
      id
    );

    const deletedTasks = toPlainList<TaskRow>(
      db
        .prepare(
          'SELECT * FROM tasks WHERE story_id = ? AND deleted_at IS NOT NULL ORDER BY position ASC, created_at ASC'
        )
        .all(id)
    );

    for (const t of deletedTasks) {
      const outcome = restoreSingleTaskTx(db, t, now);
      restoredTasksCount++;
      if (outcome.restoredToTodo) {
        movedToTodoCount++;
      }
    }

    db.prepare('UPDATE projects SET updated_at = ? WHERE id = ?').run(
      now,
      existing.project_id
    );
  });

  const restoredRow = toPlainOrNull<UserStoryRow>(
    db.prepare('SELECT * FROM user_stories WHERE id = ?').get(id)
  );
  if (!restoredRow) return null;

  return {
    userStory: mapUserStory(restoredRow),
    restoredTasksCount,
    movedToTodoCount,
  };
}

// ---------------------------------------------------------------------------
// Tasks & Hard WIP
// ---------------------------------------------------------------------------

const TASK_JOINED_SQL = `
  SELECT
    t.*,
    p.name AS project_name,
    e.title AS epic_title,
    e.color AS epic_color,
    s.code AS story_code,
    kc.label AS column_label
  FROM tasks t
  LEFT JOIN projects p ON p.id = t.project_id
  LEFT JOIN epics e ON e.id = t.epic_id
  LEFT JOIN user_stories s ON s.id = t.story_id
  LEFT JOIN kanban_columns kc ON kc.id = t.column_id
`;

function buildWipSummaryTx(
  db: DatabaseSync,
  projectId?: string,
  blockedByColumn: string | null = null
): WipSummary {
  const settingsRows = toPlainList<SettingRow>(
    db.prepare("SELECT key, value_json, updated_at FROM app_settings WHERE key = 'ai_config'").all()
  );
  const defaultWip =
    settingsRows.length > 0
      ? safeParseJson<Partial<AiConfig>>(settingsRows[0].value_json, {})
          .defaultWipLimit ?? getDefaultAiConfig().defaultWipLimit
      : getDefaultAiConfig().defaultWipLimit;

  if (projectId) {
    const project = toPlainOrNull<{ wip_limit: number }>(
      db.prepare('SELECT wip_limit FROM projects WHERE id = ?').get(projectId)
    );
    const countRow = toPlainOrNull<{ count: number }>(
      db
        .prepare(
          "SELECT COUNT(*) AS count FROM tasks WHERE project_id = ? AND status = 'in_progress' AND deleted_at IS NULL"
        )
        .get(projectId)
    );
    const colRows = toPlainList<{ key_id: string; count: number }>(
      db
        .prepare(
          `SELECT COALESCE(column_id, status) AS key_id, COUNT(*) AS count
           FROM tasks
           WHERE project_id = ? AND deleted_at IS NULL
           GROUP BY COALESCE(column_id, status)`
        )
        .all(projectId)
    );
    const columnCounts: Record<string, number> = {};
    for (const r of colRows) {
      columnCounts[r.key_id] = Number(r.count ?? 0);
    }

    const inProgressCount = Number(countRow?.count ?? 0);
    const wipLimit = project ? Number(project.wip_limit) : defaultWip;
    return {
      inProgressCount,
      wipLimit,
      exceeded: inProgressCount > wipLimit,
      projectId,
      blockedByColumn,
      columnCounts,
    };
  }

  const countRow = toPlainOrNull<{ count: number }>(
    db
      .prepare(
        "SELECT COUNT(*) AS count FROM tasks WHERE status = 'in_progress' AND deleted_at IS NULL"
      )
      .get()
  );
  const colRows = toPlainList<{ key_id: string; count: number }>(
    db
      .prepare(
        `SELECT COALESCE(column_id, status) AS key_id, COUNT(*) AS count
         FROM tasks
         WHERE deleted_at IS NULL
         GROUP BY COALESCE(column_id, status)`
      )
      .all()
  );
  const columnCounts: Record<string, number> = {};
  for (const r of colRows) {
    columnCounts[r.key_id] = Number(r.count ?? 0);
  }

  const inProgressCount = Number(countRow?.count ?? 0);
  return {
    inProgressCount,
    wipLimit: defaultWip,
    exceeded: inProgressCount > defaultWip,
    projectId: null,
    blockedByColumn,
    columnCounts,
  };
}

function assertWipAllowsEntryTx(
  db: DatabaseSync,
  options: {
    projectId: string;
    oldStatus: TaskStatus | null;
    oldColumnId: string | null;
    targetStatus: TaskStatus;
    targetColumn: KanbanColumnNode | null;
    excludeTaskId?: string;
  }
): void {
  const {
    projectId,
    oldStatus,
    oldColumnId,
    targetStatus,
    targetColumn,
    excludeTaskId,
  } = options;

  const projectRow = toPlainOrNull<{ wip_limit: number }>(
    db.prepare('SELECT wip_limit FROM projects WHERE id = ?').get(projectId)
  );
  const projectWipLimit = projectRow
    ? Number(projectRow.wip_limit)
    : getDefaultAiConfig().defaultWipLimit;

  const enteringInProgress =
    targetStatus === 'in_progress' && oldStatus !== 'in_progress';

  if (enteringInProgress) {
    const countRow = toPlainOrNull<{ count: number }>(
      excludeTaskId
        ? db
            .prepare(
              "SELECT COUNT(*) AS count FROM tasks WHERE project_id = ? AND status = 'in_progress' AND deleted_at IS NULL AND id != ?"
            )
            .get(projectId, excludeTaskId)
        : db
            .prepare(
              "SELECT COUNT(*) AS count FROM tasks WHERE project_id = ? AND status = 'in_progress' AND deleted_at IS NULL"
            )
            .get(projectId)
    );
    const currentInProgress = Number(countRow?.count ?? 0);
    if (currentInProgress >= projectWipLimit) {
      throw new WipLimitExceededError(
        `Límite WIP estricto alcanzado en el proyecto (${currentInProgress}/${projectWipLimit} en progreso). Termina o mueve una tarea antes de iniciar otra.`,
        buildWipSummaryTx(db, projectId, targetColumn?.label ?? 'En progreso')
      );
    }
  }

  if (
    targetColumn &&
    targetColumn.wipLimit !== null &&
    (targetColumn.id !== oldColumnId || oldStatus === null)
  ) {
    const subColRow = toPlainOrNull<{ count: number }>(
      excludeTaskId
        ? db
            .prepare(
              'SELECT COUNT(*) AS count FROM tasks WHERE project_id = ? AND column_id = ? AND deleted_at IS NULL AND id != ?'
            )
            .get(projectId, targetColumn.id, excludeTaskId)
        : db
            .prepare(
              'SELECT COUNT(*) AS count FROM tasks WHERE project_id = ? AND column_id = ? AND deleted_at IS NULL'
            )
            .get(projectId, targetColumn.id)
    );
    const subCount = Number(subColRow?.count ?? 0);
    if (subCount >= targetColumn.wipLimit) {
      throw new WipLimitExceededError(
        `Límite WIP alcanzado en la columna "${targetColumn.label}" (${subCount}/${targetColumn.wipLimit}).`,
        buildWipSummaryTx(db, projectId, targetColumn.label)
      );
    }
  }
}

export function listTasks(filters?: {
  projectId?: string;
  epicId?: string;
  status?: TaskStatus;
  priority?: Priority;
  columnId?: string;
  includeDeleted?: boolean;
}): Task[] {
  const db = getDb();
  const clauses: string[] = [];
  const params: string[] = [];

  if (!filters?.includeDeleted) {
    clauses.push('t.deleted_at IS NULL');
  }
  if (filters?.projectId) {
    clauses.push('t.project_id = ?');
    params.push(filters.projectId);
  }
  if (filters?.epicId) {
    clauses.push('t.epic_id = ?');
    params.push(filters.epicId);
  }
  if (filters?.status) {
    clauses.push('t.status = ?');
    params.push(filters.status);
  }
  if (filters?.priority) {
    clauses.push('t.priority = ?');
    params.push(filters.priority);
  }
  if (filters?.columnId) {
    clauses.push('t.column_id = ?');
    params.push(filters.columnId);
  }

  const where = clauses.length > 0 ? `WHERE ${clauses.join(' AND ')}` : '';
  const rows = toPlainList<TaskRow>(
    db
      .prepare(
        `${TASK_JOINED_SQL} ${where} ORDER BY t.position ASC, t.created_at ASC`
      )
      .all(...params)
  );
  return rows.map(mapTask);
}

export function getTaskById(id: string): Task | null {
  const db = getDb();
  const row = toPlainOrNull<TaskRow>(
    db
      .prepare(`${TASK_JOINED_SQL} WHERE t.id = ? AND t.deleted_at IS NULL`)
      .get(id)
  );
  return row ? mapTask(row) : null;
}

export interface CreateTaskInput {
  projectId: string;
  epicId?: string | null;
  storyId?: string | null;
  columnId?: string | null;
  title: string;
  description?: string;
  status?: TaskStatus;
  priority?: Priority;
  storyPoints?: number;
  estimatedHours?: number;
  estimatedMinutes?: number;
  aiDecisionMeta?: TaskAiDecisionMeta | null;
}

export function createTaskTx(db: DatabaseSync, input: CreateTaskInput): Task {
  const now = nowIso();
  const id = makeId('task');
  const duration = normalizeDuration({
    estimatedHours: input.estimatedHours,
    estimatedMinutes: input.estimatedMinutes,
  });

  const project = toPlainOrNull<{ id: string }>(
    db.prepare('SELECT id FROM projects WHERE id = ?').get(input.projectId)
  );
  if (!project) {
    throw new Error(`Project not found: ${input.projectId}`);
  }

  const { column: targetColumn, status } = resolveLeafColumnTx(
    db,
    input.projectId,
    {
      columnId: input.columnId,
      status: input.status ?? 'backlog',
    }
  );

  assertWipAllowsEntryTx(db, {
    projectId: input.projectId,
    oldStatus: null,
    oldColumnId: null,
    targetStatus: status,
    targetColumn,
  });

  const nextNum = getNextCodeNumber(db, 'tasks', input.projectId, 'T');
  const code = `T-${padCode(nextNum)}`;

  const maxPosRow = toPlainOrNull<{ max_pos: number | null }>(
    db
      .prepare(
        'SELECT MAX(position) AS max_pos FROM tasks WHERE project_id = ? AND status = ? AND deleted_at IS NULL'
      )
      .get(input.projectId, status)
  );
  const nextPos =
    maxPosRow && maxPosRow.max_pos !== null ? Number(maxPosRow.max_pos) + 1 : 0;

  db.prepare(`
    INSERT INTO tasks (
      id, project_id, epic_id, story_id, column_id, code, title, description, status, priority,
      story_points, estimated_minutes, estimated_hours, position, ai_decision_meta_json, deleted_at, created_at, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    id,
    input.projectId,
    input.epicId ?? null,
    input.storyId ?? null,
    targetColumn?.id ?? null,
    code,
    input.title.trim(),
    (input.description ?? '').trim(),
    status,
    input.priority ?? 'medium',
    Math.max(0, Math.floor(input.storyPoints ?? 2)),
    duration.estimatedMinutes,
    duration.estimatedHours,
    nextPos,
    input.aiDecisionMeta ? JSON.stringify(input.aiDecisionMeta) : null,
    null,
    now,
    now
  );

  db.prepare('UPDATE projects SET updated_at = ? WHERE id = ?').run(
    now,
    input.projectId
  );

  const created = getTaskById(id);
  if (!created) {
    throw new Error('Failed to load created task.');
  }
  return created;
}

export function createTask(input: CreateTaskInput): Task {
  const db = getDb();
  return runInTransaction(db, () => createTaskTx(db, input));
}

function compactColumnPositions(
  db: DatabaseSync,
  orderedIds: string[]
): void {
  const stmt = db.prepare('UPDATE tasks SET position = ? WHERE id = ?');
  orderedIds.forEach((taskId, index) => {
    stmt.run(index, taskId);
  });
}

function recordSprintStatusEventTx(
  db: DatabaseSync,
  taskId: string,
  fromStatus: TaskStatus,
  toStatus: TaskStatus,
  occurredAt: string
): void {
  const sprints = toPlainList<{ sprint_id: string; story_points: number }>(
    db
      .prepare(
        `SELECT st.sprint_id AS sprint_id, st.story_points AS story_points
         FROM sprint_tasks st
         INNER JOIN sprints s ON s.id = st.sprint_id
         WHERE st.task_id = ? AND s.status = 'active'`
      )
      .all(taskId)
  );
  if (sprints.length === 0) return;
  const stmt = db.prepare(`
    INSERT OR IGNORE INTO sprint_task_events (
      id, sprint_id, task_id, from_status, to_status, story_points, occurred_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?)
  `);
  for (const row of sprints) {
    stmt.run(
      `sprint_event_${crypto.randomUUID()}`,
      row.sprint_id,
      taskId,
      fromStatus,
      toStatus,
      Number(row.story_points),
      occurredAt
    );
  }
}

export function updateTaskWithReorder(
  id: string,
  patch: {
    title?: string;
    description?: string;
    status?: TaskStatus;
    columnId?: string | null;
    priority?: Priority;
    storyPoints?: number;
    estimatedHours?: number;
    estimatedMinutes?: number;
    position?: number;
    epicId?: string | null;
    storyId?: string | null;
    aiDecisionMeta?: TaskAiDecisionMeta | null;
  }
): Task | null {
  const db = getDb();
  const existing = toPlainOrNull<TaskRow>(
    db
      .prepare('SELECT * FROM tasks WHERE id = ? AND deleted_at IS NULL')
      .get(id)
  );
  if (!existing) return null;

  const now = nowIso();
  const oldStatus = existing.status;

  runInTransaction(db, () => {
    let targetStatus = oldStatus;
    let targetColumnId: string | null = existing.column_id ?? null;
    let targetColumn: KanbanColumnNode | null = null;

    if (patch.columnId !== undefined) {
      if (patch.columnId === null) {
        targetStatus = patch.status ?? oldStatus;
        const resolved = resolveLeafColumnTx(db, existing.project_id, {
          status: targetStatus,
        });
        targetColumn = resolved.column;
        targetColumnId = resolved.column?.id ?? null;
      } else {
        const resolved = resolveLeafColumnTx(db, existing.project_id, {
          columnId: patch.columnId,
          status: patch.status ?? oldStatus,
        });
        targetColumn = resolved.column;
        targetStatus = resolved.status;
        targetColumnId = resolved.column?.id ?? patch.columnId;
      }
    } else if (patch.status !== undefined && patch.status !== oldStatus) {
      const resolved = resolveLeafColumnTx(db, existing.project_id, {
        status: patch.status,
      });
      targetColumn = resolved.column;
      targetStatus = resolved.status;
      targetColumnId = resolved.column?.id ?? null;
    } else if (existing.column_id) {
      const resolved = resolveLeafColumnTx(db, existing.project_id, {
        columnId: existing.column_id,
        status: oldStatus,
      });
      targetColumn = resolved.column;
    }

    assertWipAllowsEntryTx(db, {
      projectId: existing.project_id,
      oldStatus,
      oldColumnId: existing.column_id ?? null,
      targetStatus,
      targetColumn,
      excludeTaskId: id,
    });

    const targetSiblings = toPlainList<{ id: string }>(
      db
        .prepare(
          'SELECT id FROM tasks WHERE project_id = ? AND status = ? AND deleted_at IS NULL AND id != ? ORDER BY position ASC, created_at ASC'
        )
        .all(existing.project_id, targetStatus, id)
    ).map((row) => row.id);

    let insertIndex: number;
    if (patch.position !== undefined) {
      insertIndex = Math.max(
        0,
        Math.min(Math.floor(patch.position), targetSiblings.length)
      );
    } else if (targetStatus !== oldStatus) {
      insertIndex = targetSiblings.length;
    } else {
      insertIndex = Math.max(
        0,
        Math.min(Number(existing.position), targetSiblings.length)
      );
    }

    const orderedTargetIds = [...targetSiblings];
    orderedTargetIds.splice(insertIndex, 0, id);

    const hasDurationPatch =
      patch.estimatedHours !== undefined ||
      patch.estimatedMinutes !== undefined;
    const duration = hasDurationPatch
      ? normalizeDuration({
          estimatedHours: patch.estimatedHours,
          estimatedMinutes: patch.estimatedMinutes,
        })
      : {
          estimatedMinutes: Number(existing.estimated_minutes),
          estimatedHours:
            existing.estimated_hours !== null &&
            existing.estimated_hours !== undefined
              ? Number(existing.estimated_hours)
              : Math.round((Number(existing.estimated_minutes) / 60) * 100) /
                100,
        };

    const nextAiMetaJson =
      patch.aiDecisionMeta !== undefined
        ? patch.aiDecisionMeta === null
          ? null
          : JSON.stringify(patch.aiDecisionMeta)
        : existing.ai_decision_meta_json;

    db.prepare(`
      UPDATE tasks
      SET title = ?, description = ?, status = ?, column_id = ?, priority = ?, story_points = ?,
          estimated_minutes = ?, estimated_hours = ?, epic_id = ?, story_id = ?, position = ?,
          ai_decision_meta_json = ?, updated_at = ?
      WHERE id = ?
    `).run(
      patch.title !== undefined ? patch.title.trim() : existing.title,
      patch.description !== undefined
        ? patch.description.trim()
        : existing.description,
      targetStatus,
      targetColumnId,
      patch.priority ?? existing.priority,
      patch.storyPoints !== undefined
        ? Math.max(0, Math.floor(patch.storyPoints))
        : existing.story_points,
      duration.estimatedMinutes,
      duration.estimatedHours,
      patch.epicId !== undefined ? patch.epicId : existing.epic_id,
      patch.storyId !== undefined ? patch.storyId : existing.story_id,
      insertIndex,
      nextAiMetaJson,
      now,
      id
    );

    compactColumnPositions(db, orderedTargetIds);

    if (targetStatus !== oldStatus) {
      const oldSiblings = toPlainList<{ id: string }>(
        db
          .prepare(
            'SELECT id FROM tasks WHERE project_id = ? AND status = ? AND deleted_at IS NULL ORDER BY position ASC, created_at ASC'
          )
          .all(existing.project_id, oldStatus)
      ).map((row) => row.id);
      compactColumnPositions(db, oldSiblings);
    }

    if (targetStatus !== oldStatus) {
      recordSprintStatusEventTx(db, id, oldStatus, targetStatus, now);
    }

    db.prepare('UPDATE projects SET updated_at = ? WHERE id = ?').run(
      now,
      existing.project_id
    );
  });

  return getTaskById(id);
}

export function softDeleteTask(id: string): boolean {
  const db = getDb();
  const existing = toPlainOrNull<{ id: string; project_id: string }>(
    db
      .prepare('SELECT id, project_id FROM tasks WHERE id = ? AND deleted_at IS NULL')
      .get(id)
  );
  if (!existing) return false;

  const now = nowIso();
  const result = db
    .prepare('UPDATE tasks SET deleted_at = ?, updated_at = ? WHERE id = ?')
    .run(now, now, id);
  db.prepare('UPDATE projects SET updated_at = ? WHERE id = ?').run(
    now,
    existing.project_id
  );
  return Number(result.changes) > 0;
}

export function hardDeleteTask(id: string): boolean {
  const db = getDb();
  const result = db.prepare('DELETE FROM tasks WHERE id = ?').run(id);
  return Number(result.changes) > 0;
}

export function deleteTask(id: string): boolean {
  return softDeleteTask(id);
}

function restoreSingleTaskTx(
  db: DatabaseSync,
  deletedTask: TaskRow,
  now: string
): { restoredToTodo: boolean } {
  let targetStatus: TaskStatus = deletedTask.status;
  let targetColumnId: string | null = deletedTask.column_id ?? null;
  let restoredToTodo = false;

  const resolvedOriginal = resolveLeafColumnTx(db, deletedTask.project_id, {
    columnId: targetColumnId,
    status: targetStatus,
  });
  targetStatus = resolvedOriginal.status;
  targetColumnId = resolvedOriginal.column?.id ?? null;

  try {
    assertWipAllowsEntryTx(db, {
      projectId: deletedTask.project_id,
      oldStatus: null,
      oldColumnId: null,
      targetStatus,
      targetColumn: resolvedOriginal.column,
      excludeTaskId: deletedTask.id,
    });
  } catch (err) {
    if (err instanceof WipLimitExceededError) {
      const todoResolved = resolveLeafColumnTx(db, deletedTask.project_id, {
        status: 'todo',
      });
      targetStatus = 'todo';
      targetColumnId = todoResolved.column?.id ?? null;
      restoredToTodo = true;
    } else {
      throw err;
    }
  }

  const maxPosRow = toPlainOrNull<{ max_pos: number | null }>(
    db
      .prepare(
        'SELECT MAX(position) AS max_pos FROM tasks WHERE project_id = ? AND status = ? AND deleted_at IS NULL'
      )
      .get(deletedTask.project_id, targetStatus)
  );
  const nextPos =
    maxPosRow && maxPosRow.max_pos !== null ? Number(maxPosRow.max_pos) + 1 : 0;

  db.prepare(
    `UPDATE tasks
     SET deleted_at = NULL, status = ?, column_id = ?, position = ?, updated_at = ?
     WHERE id = ?`
  ).run(targetStatus, targetColumnId, nextPos, now, deletedTask.id);

  if (targetStatus !== deletedTask.status) {
    recordSprintStatusEventTx(
      db,
      deletedTask.id,
      deletedTask.status,
      targetStatus,
      now
    );
  }

  return { restoredToTodo };
}

export function restoreTask(
  id: string
): { task: Task; restoredToTodo: boolean } | null {
  const db = getDb();
  const existing = toPlainOrNull<TaskRow>(
    db
      .prepare('SELECT * FROM tasks WHERE id = ? AND deleted_at IS NOT NULL')
      .get(id)
  );
  if (!existing) return null;

  const now = nowIso();
  let restoredToTodo = false;

  runInTransaction(db, () => {
    if (existing.epic_id) {
      db.prepare(
        'UPDATE epics SET deleted_at = NULL WHERE id = ? AND deleted_at IS NOT NULL'
      ).run(existing.epic_id);
    }
    if (existing.story_id) {
      db.prepare(
        'UPDATE user_stories SET deleted_at = NULL WHERE id = ? AND deleted_at IS NOT NULL'
      ).run(existing.story_id);
    }

    const res = restoreSingleTaskTx(db, existing, now);
    restoredToTodo = res.restoredToTodo;

    db.prepare('UPDATE projects SET updated_at = ? WHERE id = ?').run(
      now,
      existing.project_id
    );
  });

  const restored = getTaskById(id);
  if (!restored) return null;
  return { task: restored, restoredToTodo };
}

export function listProjectTrash(projectId: string): ProjectTrashResponse {
  const db = getDb();
  const epics = toPlainList<EpicRow>(
    db
      .prepare(
        'SELECT * FROM epics WHERE project_id = ? AND deleted_at IS NOT NULL ORDER BY deleted_at DESC'
      )
      .all(projectId)
  ).map(mapEpic);

  const userStories = toPlainList<UserStoryRow>(
    db
      .prepare(
        'SELECT * FROM user_stories WHERE project_id = ? AND deleted_at IS NOT NULL ORDER BY deleted_at DESC'
      )
      .all(projectId)
  ).map(mapUserStory);

  const tasks = toPlainList<TaskRow>(
    db
      .prepare(
        `${TASK_JOINED_SQL} WHERE t.project_id = ? AND t.deleted_at IS NOT NULL ORDER BY t.deleted_at DESC`
      )
      .all(projectId)
  ).map(mapTask);

  return { epics, userStories, tasks };
}

export function getWipSummary(projectId?: string): WipSummary {
  const db = getDb();
  return buildWipSummaryTx(db, projectId, null);
}

// ---------------------------------------------------------------------------
// Transactional Backlog Commit
// ---------------------------------------------------------------------------

export function commitBacklogDraft(input: {
  projectId: string;
  sessionId?: string;
  draft: BacklogDraft;
}): {
  project: ProjectWithCounts;
  epics: Epic[];
  userStories: UserStory[];
  tasks: Task[];
} {
  const db = getDb();
  const now = nowIso();

  runInTransaction(db, () => {
    const project = toPlainOrNull<{ id: string }>(
      db.prepare('SELECT id FROM projects WHERE id = ?').get(input.projectId)
    );
    if (!project) {
      throw new Error(`Project not found: ${input.projectId}`);
    }

    db.prepare(
      'UPDATE projects SET sprint_goal = ?, status = ?, updated_at = ? WHERE id = ?'
    ).run(input.draft.sprintGoal.trim(), 'active', now, input.projectId);

    let epicNum = getNextCodeNumber(db, 'epics', input.projectId, 'EP');
    let storyNum = getNextCodeNumber(db, 'user_stories', input.projectId, 'US');
    let taskNum = getNextCodeNumber(db, 'tasks', input.projectId, 'T');

    const existingPosByStatus = new Map<TaskStatus, number>();
    const getNextPosition = (status: TaskStatus): number => {
      if (!existingPosByStatus.has(status)) {
        const maxRow = toPlainOrNull<{ max_pos: number | null }>(
          db
            .prepare(
              'SELECT MAX(position) AS max_pos FROM tasks WHERE project_id = ? AND status = ? AND deleted_at IS NULL'
            )
            .get(input.projectId, status)
        );
        const startPos =
          maxRow && maxRow.max_pos !== null ? Number(maxRow.max_pos) + 1 : 0;
        existingPosByStatus.set(status, startPos);
      }
      const pos = existingPosByStatus.get(status) ?? 0;
      existingPosByStatus.set(status, pos + 1);
      return pos;
    };

    const insertEpic = db.prepare(`
      INSERT INTO epics (id, project_id, code, title, description, color, sort_order, deleted_at, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);

    const insertStory = db.prepare(`
      INSERT INTO user_stories (
        id, project_id, epic_id, code, title, description, acceptance_criteria_json, story_points, priority, deleted_at, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);

    const insertTask = db.prepare(`
      INSERT INTO tasks (
        id, project_id, epic_id, story_id, column_id, code, title, description, status, priority,
        story_points, estimated_minutes, estimated_hours, position, ai_decision_meta_json, deleted_at, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);

    input.draft.epics.forEach((epicDraft, epicIndex) => {
      const epicId = makeId('epic');
      const epicCode = `EP-${padCode(epicNum++)}`;
      insertEpic.run(
        epicId,
        input.projectId,
        epicCode,
        epicDraft.title.trim(),
        epicDraft.description.trim(),
        epicDraft.color || '#FFDE59',
        epicIndex,
        null,
        now
      );

      for (const storyDraft of epicDraft.userStories) {
        const storyId = makeId('story');
        const storyCode = `US-${padCode(storyNum++)}`;
        insertStory.run(
          storyId,
          input.projectId,
          epicId,
          storyCode,
          storyDraft.title.trim(),
          storyDraft.description.trim(),
          JSON.stringify(storyDraft.acceptanceCriteria ?? []),
          Math.max(1, Math.floor(storyDraft.storyPoints)),
          storyDraft.priority,
          null,
          now
        );

        for (const taskDraft of storyDraft.tasks) {
          const taskId = makeId('task');
          const taskCode = `T-${padCode(taskNum++)}`;
          const requestedStatus: TaskStatus = taskDraft.status ?? 'backlog';
          const resolvedCol = resolveLeafColumnTx(db, input.projectId, {
            status: requestedStatus,
          });
          const taskStatus = resolvedCol.status;

          const duration = normalizeDuration({
            estimatedHours: taskDraft.estimatedHours,
            estimatedMinutes: taskDraft.estimatedMinutes,
          });

          const aiMeta: TaskAiDecisionMeta = {
            tier: input.draft.generatedBy?.source === 'fallback' ? 'manual' : 'large',
            model: input.draft.generatedBy?.model,
            classifiedAt: now,
          };

          insertTask.run(
            taskId,
            input.projectId,
            epicId,
            storyId,
            resolvedCol.column?.id ?? null,
            taskCode,
            taskDraft.title.trim(),
            taskDraft.description.trim(),
            taskStatus,
            taskDraft.priority,
            Math.max(1, Math.floor(taskDraft.storyPoints)),
            duration.estimatedMinutes,
            duration.estimatedHours,
            getNextPosition(taskStatus),
            JSON.stringify(aiMeta),
            null,
            now,
            now
          );
        }
      }
    });

    if (input.sessionId) {
      db.prepare(`
        UPDATE grill_sessions
        SET status = 'committed', draft_backlog_json = ?, updated_at = ?
        WHERE id = ? AND project_id = ?
      `).run(JSON.stringify(input.draft), now, input.sessionId, input.projectId);
    }
  });

  const project = getProjectById(input.projectId);
  if (!project) {
    throw new Error('Failed to reload committed project.');
  }

  return {
    project,
    epics: listEpics(input.projectId),
    userStories: listUserStories(input.projectId),
    tasks: listTasks({ projectId: input.projectId }),
  };
}

// ---------------------------------------------------------------------------
// Life Schedule & Capacity Summary
// ---------------------------------------------------------------------------

function parseTimeToMinutes(hhmm: string): number {
  const [hStr, mStr] = hhmm.split(':');
  const h = Number.parseInt(hStr ?? '0', 10);
  const m = Number.parseInt(mStr ?? '0', 10);
  if (!Number.isFinite(h) || !Number.isFinite(m)) return 0;
  return h * 60 + m;
}

function computeBlockDurationHours(startTime: string, endTime: string): number {
  const startMin = parseTimeToMinutes(startTime);
  let endMin = parseTimeToMinutes(endTime);
  if (endMin <= startMin) {
    endMin += 24 * 60;
  }
  return Math.round(((endMin - startMin) / 60) * 100) / 100;
}

export function listScheduleBlocks(): LifeScheduleBlock[] {
  const db = getDb();
  const rows = toPlainList<LifeScheduleBlockRow>(
    db
      .prepare(
        'SELECT * FROM life_schedule_blocks ORDER BY day_of_week ASC, start_time ASC'
      )
      .all()
  );
  return rows.map(mapScheduleBlock);
}

function createScheduleBlockTx(
  db: DatabaseSync,
  input: {
    dayOfWeek: number;
    startTime: string;
    endTime: string;
    blockType: ScheduleBlockType;
    label: string;
    isProtected?: boolean;
  }
): LifeScheduleBlock {
  const id = makeId('sched');
  const now = nowIso();
  const protectedFlag =
    input.isProtected !== undefined
      ? input.isProtected
      : input.blockType === 'sleep' ||
        input.blockType === 'meal' ||
        input.blockType === 'free_time';

  db.prepare(`
    INSERT INTO life_schedule_blocks (
      id, day_of_week, start_time, end_time, block_type, label, is_protected, created_at, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    id,
    Math.min(6, Math.max(0, Math.floor(input.dayOfWeek))),
    input.startTime,
    input.endTime,
    input.blockType,
    input.label.trim(),
    protectedFlag ? 1 : 0,
    now,
    now
  );

  const row = toPlainOrNull<LifeScheduleBlockRow>(
    db.prepare('SELECT * FROM life_schedule_blocks WHERE id = ?').get(id)
  );
  if (!row) {
    throw new Error('Failed to load created schedule block.');
  }
  return mapScheduleBlock(row);
}

export function createScheduleBlock(input: {
  dayOfWeek: number;
  startTime: string;
  endTime: string;
  blockType: ScheduleBlockType;
  label: string;
  isProtected?: boolean;
}): LifeScheduleBlock {
  return createScheduleBlockTx(getDb(), input);
}

export function updateScheduleBlock(
  id: string,
  patch: Partial<{
    dayOfWeek: number;
    startTime: string;
    endTime: string;
    blockType: ScheduleBlockType;
    label: string;
    isProtected: boolean;
  }>
): LifeScheduleBlock | null {
  const db = getDb();

  return runInTransaction(db, () => {
    const existing = toPlainOrNull<LifeScheduleBlockRow>(
      db.prepare('SELECT * FROM life_schedule_blocks WHERE id = ?').get(id)
    );
    if (!existing) return null;

    const nextDay =
      patch.dayOfWeek !== undefined
        ? Math.min(6, Math.max(0, Math.floor(patch.dayOfWeek)))
        : existing.day_of_week;
    const nextStart = patch.startTime ?? existing.start_time;
    const nextEnd = patch.endTime ?? existing.end_time;
    const nextType = patch.blockType ?? existing.block_type;
    const nextLabel =
      patch.label !== undefined ? patch.label.trim() : existing.label;
    const nextProtected =
      patch.isProtected !== undefined
        ? patch.isProtected
          ? 1
          : 0
        : existing.is_protected;

    assertValidScheduleInterval(nextStart, nextEnd);
    const locationChanged =
      nextDay !== existing.day_of_week ||
      nextStart !== existing.start_time ||
      nextEnd !== existing.end_time;
    if (locationChanged) {
      assertNoProtectedOverlapForBlockTx(db, id, nextDay, nextStart, nextEnd);
    }

    const now = nowIso();
    db.prepare(`
      UPDATE life_schedule_blocks
      SET day_of_week = ?, start_time = ?, end_time = ?, block_type = ?, label = ?, is_protected = ?, updated_at = ?
      WHERE id = ?
    `).run(
      nextDay,
      nextStart,
      nextEnd,
      nextType,
      nextLabel,
      nextProtected,
      now,
      id
    );

    const updated = toPlainOrNull<LifeScheduleBlockRow>(
      db.prepare('SELECT * FROM life_schedule_blocks WHERE id = ?').get(id)
    );
    return updated ? mapScheduleBlock(updated) : null;
  });
}

export function replaceScheduleBlocks(
  blocks: Array<{
    id?: string;
    dayOfWeek: number;
    startTime: string;
    endTime: string;
    blockType: ScheduleBlockType;
    label: string;
    isProtected: boolean;
  }>
): LifeScheduleBlock[] {
  const db = getDb();
  const now = nowIso();

  runInTransaction(db, () => {
    db.prepare('DELETE FROM life_schedule_blocks').run();
    const stmt = db.prepare(`
      INSERT INTO life_schedule_blocks (
        id, day_of_week, start_time, end_time, block_type, label, is_protected, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);

    for (const block of blocks) {
      stmt.run(
        block.id?.trim() || makeId('sched'),
        Math.min(6, Math.max(0, Math.floor(block.dayOfWeek))),
        block.startTime,
        block.endTime,
        block.blockType,
        block.label.trim(),
        block.isProtected ? 1 : 0,
        now,
        now
      );
    }
  });

  return listScheduleBlocks();
}

export function deleteScheduleBlock(id: string): boolean {
  const db = getDb();
  const result = db
    .prepare('DELETE FROM life_schedule_blocks WHERE id = ?')
    .run(id);
  return Number(result.changes) > 0;
}

export function getScheduleCapacitySummary(): ScheduleCapacitySummary {
  const db = getDb();
  const blocks = listScheduleBlocks();

  let weeklyProtectedHours = 0;
  const weeklyWorkHoursByContext: Record<ProjectContextTag, number> = {
    empresa: 0,
    personal: 0,
    fin_de_semana: 0,
    flexible: 0,
  };

  for (const b of blocks) {
    const hours = computeBlockDurationHours(b.startTime, b.endTime);
    if (
      b.isProtected ||
      b.blockType === 'sleep' ||
      b.blockType === 'meal' ||
      b.blockType === 'free_time'
    ) {
      weeklyProtectedHours += hours;
    } else if (
      b.blockType === 'empresa' ||
      b.blockType === 'personal' ||
      b.blockType === 'fin_de_semana' ||
      b.blockType === 'flexible'
    ) {
      weeklyWorkHoursByContext[b.blockType] += hours;
    }
  }

  const totalWeeklyAvailableHours =
    Math.round(
      (weeklyWorkHoursByContext.empresa +
        weeklyWorkHoursByContext.personal +
        weeklyWorkHoursByContext.fin_de_semana +
        weeklyWorkHoursByContext.flexible) *
        100
    ) / 100;

  const pendingTaskHoursByContext: Record<ProjectContextTag, number> = {
    empresa: 0,
    personal: 0,
    fin_de_semana: 0,
    flexible: 0,
  };

  const pendingRows = toPlainList<{
    context_tag: ProjectContextTag;
    hours: number;
  }>(
    db
      .prepare(
        `SELECT p.context_tag AS context_tag,
                COALESCE(SUM(COALESCE(t.estimated_hours, ROUND(t.estimated_minutes / 60.0, 2))), 0) AS hours
         FROM tasks t
         INNER JOIN projects p ON p.id = t.project_id
         WHERE t.deleted_at IS NULL
           AND t.status != 'done'
           AND p.status != 'archived'
         GROUP BY p.context_tag`
      )
      .all()
  );

  for (const row of pendingRows) {
    if (row.context_tag in pendingTaskHoursByContext) {
      pendingTaskHoursByContext[row.context_tag] =
        Math.round(Number(row.hours ?? 0) * 100) / 100;
    }
  }

  const totalPendingTaskHours =
    Math.round(
      (pendingTaskHoursByContext.empresa +
        pendingTaskHoursByContext.personal +
        pendingTaskHoursByContext.fin_de_semana +
        pendingTaskHoursByContext.flexible) *
        100
    ) / 100;

  return {
    weeklyProtectedHours: Math.round(weeklyProtectedHours * 100) / 100,
    weeklyWorkHoursByContext: {
      empresa: Math.round(weeklyWorkHoursByContext.empresa * 100) / 100,
      personal: Math.round(weeklyWorkHoursByContext.personal * 100) / 100,
      fin_de_semana:
        Math.round(weeklyWorkHoursByContext.fin_de_semana * 100) / 100,
      flexible: Math.round(weeklyWorkHoursByContext.flexible * 100) / 100,
    },
    totalWeeklyAvailableHours,
    pendingTaskHoursByContext,
    totalPendingTaskHours,
  };
}

// ---------------------------------------------------------------------------
// Daily Checkins (SM)
// ---------------------------------------------------------------------------

export function listDailyCheckins(
  limit = 20,
  projectId?: string | null
): DailyCheckin[] {
  const db = getDb();
  const safeLimit = Math.min(100, Math.max(1, Math.floor(limit)));
  const rows = projectId
    ? toPlainList<DailyCheckinRow>(
        db
          .prepare(
            'SELECT * FROM daily_checkins WHERE project_id = ? ORDER BY date_iso DESC, created_at DESC LIMIT ?'
          )
          .all(projectId, safeLimit)
      )
    : toPlainList<DailyCheckinRow>(
        db
          .prepare(
            'SELECT * FROM daily_checkins ORDER BY date_iso DESC, created_at DESC LIMIT ?'
          )
          .all(safeLimit)
      );
  return rows.map(mapDailyCheckin);
}

export function getDailyCheckinById(id: string): DailyCheckin | null {
  const db = getDb();
  const row = toPlainOrNull<DailyCheckinRow>(
    db.prepare('SELECT * FROM daily_checkins WHERE id = ?').get(id)
  );
  return row ? mapDailyCheckin(row) : null;
}

export function createDailyCheckin(input: {
  projectId: string | null;
  dateIso: string;
  didYesterday: string;
  doingToday: string;
  blockers: string;
  energyLevel: number;
  timeboxSeconds: number;
  timeboxMeasured?: boolean | null;
  smSummary: string;
  proposedActions: DailyProposedAction[];
  source: 'ai' | 'fallback';
}): DailyCheckin {
  const db = getDb();
  const id = makeId('daily');
  const now = nowIso();

  db.prepare(`
    INSERT INTO daily_checkins (
      id, project_id, date_iso, did_yesterday, doing_today, blockers,
      energy_level, timebox_seconds, timebox_measured, sm_summary, proposed_actions_json, source,
      sprint_id, sprint_association_recorded, created_at, updated_at
    ) VALUES (
      ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?,
      ${DAILY_ACTIVE_SPRINT_SUBQUERY}, 1, ?, ?
    )
  `).run(
    id,
    input.projectId,
    input.dateIso,
    input.didYesterday.trim(),
    input.doingToday.trim(),
    input.blockers.trim(),
    Math.min(5, Math.max(1, Math.floor(input.energyLevel))),
    Math.max(0, Math.floor(input.timeboxSeconds)),
    input.timeboxMeasured === undefined || input.timeboxMeasured === null
      ? null
      : input.timeboxMeasured
        ? 1
        : 0,
    input.smSummary.trim(),
    JSON.stringify(input.proposedActions),
    input.source,
    now,
    now
  );

  const created = getDailyCheckinById(id);
  if (!created) {
    throw new Error('Failed to load created daily checkin.');
  }
  return created;
}

export function updateDailyCheckinActions(
  id: string,
  proposedActions: DailyProposedAction[]
): DailyCheckin | null {
  const db = getDb();
  const existing = getDailyCheckinById(id);
  if (!existing) return null;

  const now = nowIso();
  db.prepare(
    'UPDATE daily_checkins SET proposed_actions_json = ?, updated_at = ? WHERE id = ?'
  ).run(JSON.stringify(proposedActions), now, id);

  return getDailyCheckinById(id);
}

// ---------------------------------------------------------------------------
// Fast Decision ML Storage
// ---------------------------------------------------------------------------

export function listFastModelSamples(
  modelKey?: FastModelKey
): Array<{
  id: string;
  modelKey: FastModelKey;
  text: string;
  label: string;
  source: string;
  createdAt: string;
}> {
  const db = getDb();
  const rows = modelKey
    ? toPlainList<FastModelSampleRow>(
        db
          .prepare(
            'SELECT * FROM fast_model_samples WHERE model_key = ? ORDER BY created_at ASC'
          )
          .all(modelKey)
      )
    : toPlainList<FastModelSampleRow>(
        db
          .prepare('SELECT * FROM fast_model_samples ORDER BY created_at ASC')
          .all()
      );
  return rows.map((r) => ({
    id: r.id,
    modelKey: r.model_key,
    text: r.text,
    label: r.label,
    source: r.source,
    createdAt: r.created_at,
  }));
}

export function insertFastModelSample(input: {
  modelKey: FastModelKey;
  text: string;
  label: string;
  source: string;
}): void {
  const db = getDb();
  const cleaned = input.text.trim();
  if (!cleaned) return;
  const id = makeId('fms');
  const now = nowIso();
  db.prepare(`
    INSERT INTO fast_model_samples (id, model_key, text, label, source, created_at)
    VALUES (?, ?, ?, ?, ?, ?)
  `).run(id, input.modelKey, cleaned, input.label, input.source, now);
}

export function getFastModelArtifact(modelKey: FastModelKey): {
  modelKey: FastModelKey;
  weightsJson: string;
  metrics: FastModelMetrics;
  trainedAt: string;
} | null {
  const db = getDb();
  const row = toPlainOrNull<FastModelArtifactRow>(
    db
      .prepare('SELECT * FROM fast_model_artifacts WHERE model_key = ?')
      .get(modelKey)
  );
  if (!row) return null;
  return {
    modelKey: row.model_key,
    weightsJson: row.weights_json,
    metrics: safeParseJson<FastModelMetrics>(
      row.metrics_json,
      {} as FastModelMetrics
    ),
    trainedAt: row.trained_at,
  };
}

export function listFastModelArtifacts(): Array<{
  modelKey: FastModelKey;
  weightsJson: string;
  metrics: FastModelMetrics;
  trainedAt: string;
}> {
  const db = getDb();
  const rows = toPlainList<FastModelArtifactRow>(
    db.prepare('SELECT * FROM fast_model_artifacts ORDER BY model_key ASC').all()
  );
  return rows.map((row) => ({
    modelKey: row.model_key,
    weightsJson: row.weights_json,
    metrics: safeParseJson<FastModelMetrics>(
      row.metrics_json,
      {} as FastModelMetrics
    ),
    trainedAt: row.trained_at,
  }));
}

export function upsertFastModelArtifact(input: {
  modelKey: FastModelKey;
  weightsJson: string;
  metrics: FastModelMetrics;
}): void {
  const db = getDb();
  db.prepare(`
    INSERT INTO fast_model_artifacts (model_key, weights_json, metrics_json, trained_at)
    VALUES (?, ?, ?, ?)
    ON CONFLICT(model_key) DO UPDATE SET
      weights_json = excluded.weights_json,
      metrics_json = excluded.metrics_json,
      trained_at = excluded.trained_at
  `).run(
    input.modelKey,
    input.weightsJson,
    JSON.stringify(input.metrics),
    input.metrics.trainedAt
  );
}

// ---------------------------------------------------------------------------
// Global Chatbot Messages
// ---------------------------------------------------------------------------

export function listChatMessages(
  limit = 60,
  scopeProjectId?: string | null
): GlobalChatMessage[] {
  const db = getDb();
  const safeLimit = Math.min(200, Math.max(1, Math.floor(limit)));
  const rows = scopeProjectId
    ? toPlainList<ChatMessageRow>(
        db
          .prepare(
            `SELECT * FROM chat_messages
             WHERE scope_project_id = ? OR scope_project_id IS NULL
             ORDER BY created_at DESC, rowid DESC
             LIMIT ?`
          )
          .all(scopeProjectId, safeLimit)
      )
    : toPlainList<ChatMessageRow>(
        db
          .prepare(
            `SELECT * FROM chat_messages
             ORDER BY created_at DESC, rowid DESC
             LIMIT ?`
          )
          .all(safeLimit)
      );

  return rows.reverse().map(mapChatMessage);
}

export function createChatMessage(input: {
  scopeProjectId: string | null;
  role: GlobalChatRole;
  content: string;
  routeTier: 'fast_ml' | 'large_llm' | 'fallback';
  intent: string | null;
  metadata?: GlobalChatMessage['metadata'];
}): GlobalChatMessage {
  const db = getDb();
  const id = makeId('chat');
  const now = nowIso();

  db.prepare(`
    INSERT INTO chat_messages (
      id, scope_project_id, role, content, route_tier, intent, metadata_json, created_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    id,
    input.scopeProjectId,
    input.role,
    input.content,
    input.routeTier,
    input.intent,
    input.metadata ? JSON.stringify(input.metadata) : null,
    now
  );

  const row = toPlainOrNull<ChatMessageRow>(
    db.prepare('SELECT * FROM chat_messages WHERE id = ?').get(id)
  );
  if (!row) {
    throw new Error('Failed to load inserted chat message.');
  }
  return mapChatMessage(row);
}

export function clearChatMessages(scopeProjectId?: string | null): number {
  const db = getDb();
  const result = scopeProjectId
    ? db
        .prepare('DELETE FROM chat_messages WHERE scope_project_id = ?')
        .run(scopeProjectId)
    : db.prepare('DELETE FROM chat_messages').run();
  return Number(result.changes ?? 0);
}

// ---------------------------------------------------------------------------
// MCP Connectors
// ---------------------------------------------------------------------------

export function listMcpConnectors(): McpConnector[] {
  const db = getDb();
  const rows = toPlainList<McpConnectorRow>(
    db.prepare('SELECT * FROM mcp_connectors ORDER BY created_at ASC, id ASC').all()
  );
  return rows.map(mapMcpConnector);
}

export function getMcpConnectorById(id: string): McpConnector | null {
  const db = getDb();
  const row = toPlainOrNull<McpConnectorRow>(
    db.prepare('SELECT * FROM mcp_connectors WHERE id = ?').get(id)
  );
  return row ? mapMcpConnector(row) : null;
}

export function updateMcpConnector(
  id: string,
  patch: {
    enabled?: boolean;
    config?: Record<string, unknown>;
    lastStatus?: McpConnectorStatus;
    lastCheckedAt?: string | null;
  }
): McpConnector | null {
  const db = getDb();
  const existing = toPlainOrNull<McpConnectorRow>(
    db.prepare('SELECT * FROM mcp_connectors WHERE id = ?').get(id)
  );
  if (!existing) return null;

  const now = nowIso();
  const currentConfig = safeParseJson<Record<string, unknown>>(
    existing.config_json,
    {}
  );
  const nextConfig = patch.config
    ? { ...currentConfig, ...patch.config }
    : currentConfig;

  db.prepare(`
    UPDATE mcp_connectors
    SET enabled = ?, config_json = ?, last_status = ?, last_checked_at = ?, updated_at = ?
    WHERE id = ?
  `).run(
    patch.enabled !== undefined ? (patch.enabled ? 1 : 0) : existing.enabled,
    JSON.stringify(nextConfig),
    patch.lastStatus ?? existing.last_status,
    patch.lastCheckedAt !== undefined
      ? patch.lastCheckedAt
      : existing.last_checked_at,
    now,
    id
  );

  return getMcpConnectorById(id);
}

// ---------------------------------------------------------------------------
// Schedule: multi-day batch create & partial cut
// ---------------------------------------------------------------------------

const SCHEDULE_DAY_NAMES = [
  'Lunes',
  'Martes',
  'Miércoles',
  'Jueves',
  'Viernes',
  'Sábado',
  'Domingo',
];

function minutesToTime(min: number): string {
  const clamped = Math.max(0, Math.min(1440, Math.round(min)));
  const h = Math.floor(clamped / 60);
  const m = clamped % 60;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}

interface ScheduleSegment {
  day: number;
  start: number;
  end: number;
}

function scheduleBlockSegments(
  row: { start_time: string; end_time: string; label?: string },
  day: number
): ScheduleSegment[] {
  const start = parseTimeToMinutes(row.start_time);
  const end = parseTimeToMinutes(row.end_time);
  if (end === start) {
    throw new ScheduleIntervalError(
      `El bloque "${row.label ?? row.start_time}" tiene inicio y fin iguales (${row.start_time}); el tramo es ambiguo y no se puede recortar sin borrar tiempo protegido. Corrige el bloque antes de continuar.`
    );
  }
  if (end > start) {
    return [{ day, start, end }];
  }
  return [
    { day, start, end: 1440 },
    { day: (day + 1) % 7, start: 0, end },
  ];
}

function segmentsOverlap(a: ScheduleSegment, b: ScheduleSegment): boolean {
  return a.day === b.day && a.start < b.end && b.start < a.end;
}

function subtractSegment(
  segment: ScheduleSegment,
  cutStart: number,
  cutEnd: number
): ScheduleSegment[] {
  if (segment.end <= cutStart || segment.start >= cutEnd) return [segment];
  const out: ScheduleSegment[] = [];
  if (segment.start < cutStart) out.push({ ...segment, end: cutStart });
  if (segment.end > cutEnd) out.push({ ...segment, start: cutEnd });
  return out;
}

function mergeScheduleSegments(segments: ScheduleSegment[]): ScheduleSegment[] {
  const sorted = [...segments].sort((a, b) => a.day - b.day || a.start - b.start);
  const merged: ScheduleSegment[] = [];
  for (const segment of sorted) {
    const last = merged[merged.length - 1];
    if (last && last.end === segment.start) {
      if (last.day === segment.day) {
        last.end = segment.end;
        continue;
      }
      if (last.end === 1440 && last.day === (segment.day + 6) % 7) {
        last.end = segment.end;
        continue;
      }
    }
    merged.push({ ...segment });
  }
  return merged;
}

function orderScheduleSegments(
  segments: ScheduleSegment[],
  anchorDay: number
): ScheduleSegment[] {
  return [...segments].sort(
    (a, b) =>
      Number(a.day !== anchorDay) - Number(b.day !== anchorDay) ||
      a.day - b.day ||
      a.start - b.start
  );
}

function assertNoProtectedOverlapTx(
  db: DatabaseSync,
  days: number[],
  startMin: number,
  endMin: number
): void {
  for (const day of days) {
    const target: ScheduleSegment = { day, start: startMin, end: endMin };
    const rows = toPlainList<LifeScheduleBlockRow>(
      db
        .prepare(
          'SELECT * FROM life_schedule_blocks WHERE day_of_week IN (?, ?) AND is_protected = 1'
        )
        .all(day, (day + 6) % 7)
    );
    for (const row of rows) {
      const overlap = scheduleBlockSegments(row, row.day_of_week).find((piece) =>
        segmentsOverlap(piece, target)
      );
      if (overlap) {
        throw new ProtectedBlockOverlapError(
          `La franja ${minutesToTime(startMin)}–${minutesToTime(endMin)} del día ${SCHEDULE_DAY_NAMES[day] ?? day} se solapa con el bloque protegido "${row.label}" (${row.start_time}–${row.end_time} del día ${SCHEDULE_DAY_NAMES[row.day_of_week] ?? row.day_of_week}). Quita esa franja explícitamente o elige otro horario.`
        );
      }
    }
  }
}

function assertValidScheduleInterval(
  startTime: string,
  endTime: string
): void {
  const startMin = parseTimeToMinutes(startTime);
  const endMin = parseTimeToMinutes(endTime);
  if (startMin >= 24 * 60) {
    throw new ScheduleIntervalError('La hora de inicio no puede ser 24:00.');
  }
  if (startMin === endMin) {
    throw new ScheduleIntervalError(
      'La hora de fin debe ser distinta a la de inicio.'
    );
  }
}

function assertNoProtectedOverlapForBlockTx(
  db: DatabaseSync,
  blockId: string,
  day: number,
  startTime: string,
  endTime: string
): void {
  const candidate = scheduleBlockSegments(
    { start_time: startTime, end_time: endTime },
    day
  );
  for (const segment of candidate) {
    const rows = toPlainList<LifeScheduleBlockRow>(
      db
        .prepare(
          'SELECT * FROM life_schedule_blocks WHERE day_of_week IN (?, ?) AND is_protected = 1 AND id <> ?'
        )
        .all(segment.day, (segment.day + 6) % 7, blockId)
    );
    for (const row of rows) {
      const overlap = scheduleBlockSegments(row, row.day_of_week).find((piece) =>
        segmentsOverlap(piece, segment)
      );
      if (overlap) {
        throw new ProtectedBlockOverlapError(
          `El bloque ${startTime}–${endTime} se solapa con el bloque protegido "${row.label}" del día ${SCHEDULE_DAY_NAMES[overlap.day] ?? overlap.day}. Ajusta el horario o elige otro día.`
        );
      }
    }
  }
}

function cutScheduleRangeTx(
  db: DatabaseSync,
  days: number[],
  startTime: string,
  endTime: string,
  blockTypes?: ScheduleBlockType[],
  blockId?: string
): number {
  const cutStart = parseTimeToMinutes(startTime);
  const cutEnd = parseTimeToMinutes(endTime);
  if (!(cutStart < cutEnd)) {
    throw new Error('La hora de fin debe ser posterior a la de inicio.');
  }
  const now = nowIso();
  const affected = new Set<string>();

  for (const day of days) {
    const rows = toPlainList<LifeScheduleBlockRow>(
      db
        .prepare(
          'SELECT * FROM life_schedule_blocks WHERE day_of_week IN (?, ?) ORDER BY day_of_week ASC, start_time ASC'
        )
        .all(day, (day + 6) % 7)
    );
    for (const row of rows) {
      if (blockId && row.id !== blockId) {
        continue;
      }
      if (blockTypes && blockTypes.length > 0 && !blockTypes.includes(row.block_type)) {
        continue;
      }
      const original = orderScheduleSegments(
        scheduleBlockSegments(row, row.day_of_week),
        row.day_of_week
      );
      const pieces = orderScheduleSegments(
        mergeScheduleSegments(
          original.reduce<ScheduleSegment[]>(
            (acc, segment) =>
              acc.concat(
                segment.day === day
                  ? subtractSegment(segment, cutStart, cutEnd)
                  : [segment]
              ),
            []
          )
        ),
        row.day_of_week
      );
      const unchanged =
        pieces.length === original.length &&
        pieces.every(
          (piece, i) =>
            piece.day === original[i].day &&
            piece.start === original[i].start &&
            piece.end === original[i].end
        );
      if (unchanged) continue;

      affected.add(row.id);
      if (pieces.length === 0) {
        db.prepare('DELETE FROM life_schedule_blocks WHERE id = ?').run(row.id);
        continue;
      }
      const [first, ...others] = pieces;
      db.prepare(
        'UPDATE life_schedule_blocks SET day_of_week = ?, start_time = ?, end_time = ?, updated_at = ? WHERE id = ?'
      ).run(
        first.day,
        minutesToTime(first.start),
        minutesToTime(first.end),
        now,
        row.id
      );
      for (const piece of others) {
        db.prepare(`
          INSERT INTO life_schedule_blocks (
            id, day_of_week, start_time, end_time, block_type, label, is_protected, created_at, updated_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
        `).run(
          makeId('sched'),
          piece.day,
          minutesToTime(piece.start),
          minutesToTime(piece.end),
          row.block_type,
          row.label,
          row.is_protected,
          now,
          now
        );
      }
    }
  }
  return affected.size;
}

export function cutScheduleRange(input: {
  days: number[];
  startTime: string;
  endTime: string;
  blockTypes?: ScheduleBlockType[];
  blockId?: string;
}): {
  affectedCount: number;
  blocks: LifeScheduleBlock[];
  capacitySummary: ScheduleCapacitySummary;
} {
  const db = getDb();
  const days = Array.from(new Set(input.days)).filter((d) => d >= 0 && d <= 6);
  if (days.length === 0) throw new Error('Selecciona al menos un día.');
  let affectedCount = 0;
  runInTransaction(db, () => {
    affectedCount = cutScheduleRangeTx(
      db,
      days,
      input.startTime,
      input.endTime,
      input.blockTypes,
      input.blockId
    );
  });
  return {
    affectedCount,
    blocks: listScheduleBlocks(),
    capacitySummary: getScheduleCapacitySummary(),
  };
}

export function batchCreateScheduleBlocks(input: {
  days: number[];
  startTime: string;
  endTime: string;
  blockType: ScheduleBlockType;
  label: string;
  isProtected?: boolean;
  replaceOverlaps?: boolean;
}): {
  createdBlocks: LifeScheduleBlock[];
  blocks: LifeScheduleBlock[];
  capacitySummary: ScheduleCapacitySummary;
} {
  const db = getDb();
  const days = Array.from(new Set(input.days)).filter((d) => d >= 0 && d <= 6);
  if (days.length === 0) throw new Error('Selecciona al menos un día.');
  const startMin = parseTimeToMinutes(input.startTime);
  const endMin = parseTimeToMinutes(input.endTime);
  if (startMin >= 24 * 60) {
    throw new Error('La hora de inicio no puede ser 24:00.');
  }
  if (!(startMin < endMin)) {
    throw new Error('La hora de fin debe ser posterior a la de inicio.');
  }
  const createdIds: string[] = [];
  runInTransaction(db, () => {
    if (input.replaceOverlaps !== false) {
      assertNoProtectedOverlapTx(db, days, startMin, endMin);
      cutScheduleRangeTx(db, days, input.startTime, input.endTime);
    }
    for (const day of days) {
      const block = createScheduleBlockTx(db, {
        dayOfWeek: day,
        startTime: input.startTime,
        endTime: input.endTime,
        blockType: input.blockType,
        label: input.label,
        isProtected: input.isProtected,
      });
      createdIds.push(block.id);
    }
  });
  const blocks = listScheduleBlocks();
  return {
    createdBlocks: blocks.filter((b) => createdIds.includes(b.id)),
    blocks,
    capacitySummary: getScheduleCapacitySummary(),
  };
}
