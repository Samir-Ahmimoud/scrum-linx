export type AiProvider = 'ollama' | 'lmstudio';

export interface AiConfig {
  provider: AiProvider;
  baseUrl: string;
  largeModel: string;
  fastModel: string;
  fastModelEnabled: boolean;
  defaultWipLimit: number;
}

export interface UiConfig {
  theme: 'light' | 'dark';
}

export interface AppSettings {
  aiConfig: AiConfig;
  uiConfig: UiConfig;
}

export type ProjectContextTag =
  | 'empresa'
  | 'personal'
  | 'fin_de_semana'
  | 'flexible';

export type Priority = 'low' | 'medium' | 'high' | 'critical';

export type TaskStatus =
  | 'backlog'
  | 'todo'
  | 'in_progress'
  | 'blocked'
  | 'done';

export type ProjectStatus = 'draft' | 'active' | 'paused' | 'archived';

export type GrillMode = 'fast' | 'exhaustive';

export type GrillSessionStatus = 'in_progress' | 'ready' | 'committed';

export const FIBONACCI_POINTS = [1, 2, 3, 5, 8, 13] as const;
export type FibonacciPoints = (typeof FIBONACCI_POINTS)[number];

export interface Project {
  id: string;
  name: string;
  slug: string;
  description: string;
  contextTag: ProjectContextTag;
  priority: Priority;
  wipLimit: number;
  status: ProjectStatus;
  sprintGoal: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface ProjectWithCounts extends Project {
  documentCount: number;
  epicCount: number;
  storyCount: number;
  taskCount: number;
  inProgressCount: number;
  doneCount: number;
  totalStoryPoints: number;
  completedStoryPoints: number;
}

export interface ProjectDocument {
  id: string;
  projectId: string;
  filename: string;
  mimeType: string;
  sizeBytes: number;
  extractedText: string;
  createdAt: string;
}

export interface GrillQuestion {
  id: string;
  question: string;
  rationale: string;
  suggestedOptions: string[];
}

export interface GrillAnswer {
  questionId: string;
  question: string;
  answer: string;
}

export interface GrillRoundEntry {
  round: number;
  confidencePercent: number;
  summary: string;
  readyForBacklog: boolean;
  questions: GrillQuestion[];
  answers: GrillAnswer[];
  source: 'ai' | 'fallback';
  modelUsed: string;
  createdAt: string;
}

export interface BacklogDraftTask {
  tempId: string;
  title: string;
  description: string;
  priority: Priority;
  storyPoints: number;
  estimatedHours?: number;
  estimatedMinutes: number;
  status?: TaskStatus;
}

export interface BacklogDraftStory {
  tempId: string;
  title: string;
  description: string;
  acceptanceCriteria: string[];
  storyPoints: number;
  priority: Priority;
  tasks: BacklogDraftTask[];
}

export interface BacklogDraftEpic {
  tempId: string;
  title: string;
  description: string;
  color: string;
  userStories: BacklogDraftStory[];
}

export interface BacklogDraft {
  sprintGoal: string;
  epics: BacklogDraftEpic[];
  generatedBy?: {
    source: 'ai' | 'fallback';
    model: string;
    generatedAt: string;
  };
}

export interface GrillSession {
  id: string;
  projectId: string;
  mode: GrillMode;
  status: GrillSessionStatus;
  currentRound: number;
  maxRounds: number;
  messages: GrillRoundEntry[];
  draftBacklog: BacklogDraft | null;
  createdAt: string;
  updatedAt: string;
}

export interface Epic {
  id: string;
  projectId: string;
  code: string;
  title: string;
  description: string;
  color: string;
  sortOrder: number;
  deletedAt: string | null;
  createdAt: string;
}

export interface UserStory {
  id: string;
  projectId: string;
  epicId: string | null;
  code: string;
  title: string;
  description: string;
  acceptanceCriteria: string[];
  storyPoints: number;
  priority: Priority;
  deletedAt: string | null;
  createdAt: string;
}

export interface TaskAiDecisionMeta {
  tier: 'large' | 'fast' | 'manual' | 'mcp';
  model?: string;
  confidence?: number;
  rationale?: string;
  classifiedAt?: string;
  sourceConnectorId?: string;
  sourceItemId?: string;
  userOverride?: boolean;
}

export interface Task {
  id: string;
  projectId: string;
  epicId: string | null;
  storyId: string | null;
  columnId: string | null;
  columnLabel?: string;
  code: string;
  title: string;
  description: string;
  status: TaskStatus;
  priority: Priority;
  storyPoints: number;
  estimatedHours: number;
  estimatedMinutes: number;
  position: number;
  aiDecisionMeta: TaskAiDecisionMeta | null;
  deletedAt: string | null;
  createdAt: string;
  updatedAt: string;
  projectName?: string;
  epicTitle?: string;
  epicColor?: string;
  storyCode?: string;
}

export interface KanbanColumn {
  id: string;
  projectId: string | null;
  parentId: string | null;
  key: string;
  label: string;
  category: TaskStatus;
  accent: string;
  wipLimit: number | null;
  sortOrder: number;
  createdAt: string;
}

export interface KanbanColumnNode extends KanbanColumn {
  children: KanbanColumnNode[];
}

export interface KanbanColumnInput {
  id?: string;
  parentId?: string | null;
  key: string;
  label: string;
  category: TaskStatus;
  accent: string;
  wipLimit?: number | null;
  sortOrder?: number;
  children?: KanbanColumnInput[];
}

export interface WipSummary {
  inProgressCount: number;
  wipLimit: number;
  exceeded: boolean;
  projectId: string | null;
  blockedByColumn?: string | null;
  columnCounts?: Record<string, number>;
}

export type McpTransport = 'stdio' | 'http-sse' | 'mock';
export type McpConnectorStatus =
  | 'connected'
  | 'offline'
  | 'planned_sprint_4'
  | 'error';

export interface McpConnector {
  id: string;
  name: string;
  provider: string;
  transport: McpTransport;
  enabled: boolean;
  config: Record<string, unknown>;
  lastStatus: McpConnectorStatus;
  lastCheckedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface McpToolInfo {
  name: string;
  description: string;
  inputSchema: Record<string, unknown>;
  category: 'import' | 'sync' | 'read' | 'notify';
}

export interface McpSimulatedItem {
  id: string;
  sourceTool: string;
  externalKey: string;
  title: string;
  description: string;
  priority: Priority;
  storyPoints: number;
  estimatedHours: number;
  estimatedMinutes: number;
  suggestedStatus: TaskStatus;
  tags: string[];
  sourceLabel: string;
}

export interface LocalModelsResponse {
  online: boolean;
  provider: AiProvider;
  baseUrl: string;
  models: string[];
  error: string | null;
}

export type ScheduleBlockType =
  | 'sleep'
  | 'meal'
  | 'free_time'
  | 'empresa'
  | 'personal'
  | 'fin_de_semana'
  | 'flexible';

export interface LifeScheduleBlock {
  id: string;
  dayOfWeek: number;
  startTime: string;
  endTime: string;
  blockType: ScheduleBlockType;
  label: string;
  isProtected: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface ScheduleCapacitySummary {
  weeklyProtectedHours: number;
  weeklyWorkHoursByContext: Record<ProjectContextTag, number>;
  totalWeeklyAvailableHours: number;
  pendingTaskHoursByContext: Record<ProjectContextTag, number>;
  totalPendingTaskHours: number;
}

export type DailyActionType =
  | 'move_task'
  | 'create_task'
  | 'reprioritize'
  | 'split_task';

export type DailyActionStatus = 'pending' | 'applied' | 'discarded';

export interface DailyProposedAction {
  id: string;
  type: DailyActionType;
  title: string;
  rationale: string;
  status: DailyActionStatus;
  taskId?: string;
  targetStatus?: TaskStatus;
  targetColumnId?: string | null;
  targetPriority?: Priority;
  newTask?: {
    projectId: string;
    title: string;
    description: string;
    priority: Priority;
    storyPoints: number;
    estimatedHours: number;
    status: TaskStatus;
  };
}

export interface DailyCheckin {
  id: string;
  projectId: string | null;
  dateIso: string;
  didYesterday: string;
  doingToday: string;
  blockers: string;
  energyLevel: number;
  timeboxSeconds: number;
  smSummary: string;
  proposedActions: DailyProposedAction[];
  source: 'ai' | 'fallback';
  createdAt: string;
  updatedAt: string;
}

export type FastModelKey = 'chat_intent' | 'task_priority' | 'task_effort_band';

export interface FastModelMetrics {
  modelKey: FastModelKey;
  label: string;
  accuracy: number;
  macroF1: number;
  sampleCount: number;
  trainCount: number;
  validationCount: number;
  classes: string[];
  trainedAt: string;
}

export interface FastPredictionResult {
  modelKey: FastModelKey;
  predictedLabel: string;
  confidence: number;
  latencyMs: number;
  scores: Array<{ label: string; probability: number }>;
}

export type GlobalChatRole = 'user' | 'assistant';
export type GlobalChatMode = 'auto' | 'fast' | 'large';

export interface GlobalChatMessage {
  id: string;
  scopeProjectId: string | null;
  role: GlobalChatRole;
  content: string;
  routeTier: 'fast_ml' | 'large_llm' | 'fallback';
  intent: string | null;
  metadata: {
    latencyMs?: number;
    confidence?: number;
    model?: string;
    links?: Array<{ label: string; href: string }>;
  } | null;
  createdAt: string;
}

export interface GlobalChatResponse {
  userMessage: GlobalChatMessage;
  assistantMessage: GlobalChatMessage;
}

export interface ProjectTrashResponse {
  epics: Epic[];
  userStories: UserStory[];
  tasks: Task[];
}
