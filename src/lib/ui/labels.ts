import type {
  McpConnectorStatus,
  Priority,
  ProjectContextTag,
  ProjectStatus,
  ScheduleBlockType,
  SprintDailyAssociation,
  SprintDailyCheckinSnapshot,
  TaskStatus,
} from '@/types/scrum';

export const CONTEXT_TAG_META: Record<
  ProjectContextTag,
  { label: string; color: string; description: string }
> = {
  empresa: {
    label: 'Empresa',
    color: '#00E5FF',
    description: 'Bloques de trabajo corporativo o clientes',
  },
  personal: {
    label: 'Personal',
    color: '#C084FC',
    description: 'Proyectos personales y aprendizaje',
  },
  fin_de_semana: {
    label: 'Fin de Semana',
    color: '#A3E635',
    description: 'Sprints cortos en horario libre',
  },
  flexible: {
    label: 'Flexible',
    color: '#FFE500',
    description: 'Adaptable según capacidad disponible',
  },
};

export const PRIORITY_META: Record<
  Priority,
  { label: string; color: string }
> = {
  low: { label: 'Baja', color: '#E2E8F0' },
  medium: { label: 'Media', color: '#00E5FF' },
  high: { label: 'Alta', color: '#FFE500' },
  critical: { label: 'Crítica', color: '#FF5C8A' },
};

export const PROJECT_STATUS_META: Record<
  ProjectStatus,
  { label: string; color: string }
> = {
  draft: { label: 'Borrador', color: '#E2E8F0' },
  active: { label: 'Activo', color: '#A3E635' },
  paused: { label: 'Pausado', color: '#FFE500' },
  archived: { label: 'Archivado', color: '#CBD5E1' },
};

export const TASK_STATUS_COLUMNS: Array<{
  key: TaskStatus;
  label: string;
  accent: string;
  shortLabel: string;
}> = [
  { key: 'backlog', label: 'Backlog', shortLabel: 'Backlog', accent: '#E2E8F0' },
  { key: 'todo', label: 'To Do', shortLabel: 'To Do', accent: '#FFE500' },
  { key: 'in_progress', label: 'In Progress', shortLabel: 'En Progreso', accent: '#00E5FF' },
  { key: 'blocked', label: 'Blocked', shortLabel: 'Bloqueado', accent: '#FF5C8A' },
  { key: 'done', label: 'Done', shortLabel: 'Hecho', accent: '#A3E635' },
];

export const TASK_STATUS_LABEL: Record<TaskStatus, string> = {
  backlog: 'Backlog',
  todo: 'To Do',
  in_progress: 'In Progress',
  blocked: 'Blocked',
  done: 'Done',
};

export const MCP_STATUS_META: Record<
  McpConnectorStatus,
  { label: string; color: string }
> = {
  connected: { label: 'Conectado', color: '#A3E635' },
  offline: { label: 'Desactivado', color: '#E2E8F0' },
  planned_sprint_4: { label: 'Sprint 4', color: '#C084FC' },
  error: { label: 'Error', color: '#FF5C8A' },
};

export const SCHEDULE_BLOCK_META: Record<
  ScheduleBlockType,
  { label: string; color: string; defaultProtected: boolean }
> = {
  sleep: { label: 'Sueño', color: '#C084FC', defaultProtected: true },
  meal: { label: 'Comida', color: '#FFE500', defaultProtected: true },
  free_time: { label: 'Tiempo Libre', color: '#FF5C8A', defaultProtected: true },
  empresa: { label: 'Empresa', color: '#00E5FF', defaultProtected: false },
  personal: { label: 'Personal', color: '#A3E635', defaultProtected: false },
  fin_de_semana: {
    label: 'Fin de Semana',
    color: '#FFE500',
    defaultProtected: false,
  },
  flexible: { label: 'Flexible', color: '#E2E8F0', defaultProtected: false },
};

export const DAILY_ASSOCIATION_LABEL: Record<SprintDailyAssociation, string> = {
  directa: 'Directa',
  temporal_aproximada: 'Temporal aproximada',
};

export const DAILY_ASSOCIATION_UNKNOWN_LABEL = 'No registrada';

export function resolveDailyAssociationLabel(
  checkins: SprintDailyCheckinSnapshot[] | undefined,
  checkinId: string
): string {
  const checkin = checkins?.find((entry) => entry.checkinId === checkinId);
  if (!checkin?.association) return DAILY_ASSOCIATION_UNKNOWN_LABEL;
  return DAILY_ASSOCIATION_LABEL[checkin.association];
}

export const DAY_OF_WEEK_LABELS = [
  'Lunes',
  'Martes',
  'Miércoles',
  'Jueves',
  'Viernes',
  'Sábado',
  'Domingo',
] as const;

export const BRUTAL_EPIC_COLORS = [
  '#FFE500',
  '#00E5FF',
  '#FF5C8A',
  '#A3E635',
  '#C084FC',
  '#FF9F1C',
] as const;

export function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export function formatHours(hours?: number | null, minutes?: number | null): string {
  const val =
    typeof hours === 'number' && Number.isFinite(hours)
      ? hours
      : typeof minutes === 'number' && Number.isFinite(minutes)
        ? Math.round((minutes / 60) * 4) / 4
        : 0.5;
  const rounded = Math.round(val * 100) / 100;
  return `${rounded}h`;
}

/**
 * Computes dark or light ink color so hex-colored badges remain high-contrast.
 */
export function getContrastInk(hexColor?: string | null): '#0D0D0D' | '#FFFDF5' {
  if (!hexColor) return '#0D0D0D';
  const cleaned = hexColor.replace('#', '').trim();
  if (cleaned.length !== 6) return '#0D0D0D';
  const r = parseInt(cleaned.slice(0, 2), 16);
  const g = parseInt(cleaned.slice(2, 4), 16);
  const b = parseInt(cleaned.slice(4, 6), 16);
  if ([r, g, b].some((n) => Number.isNaN(n))) return '#0D0D0D';
  const yiq = (r * 299 + g * 587 + b * 114) / 1000;
  return yiq >= 135 ? '#0D0D0D' : '#FFFDF5';
}
