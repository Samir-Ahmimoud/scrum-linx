import type { DatabaseSync } from 'node:sqlite';
import type {
  DailyProposedAction,
  SprintDailyCheckinSnapshot,
  SprintDailySnapshot,
} from '@/types/scrum';
import { toPlainList } from './index';

export const DAILY_ACTIVE_SPRINT_SUBQUERY =
  "(SELECT id FROM sprints WHERE status = 'active' LIMIT 1)";

export const DAILY_ASSOCIATION_NOTE =
  'Procedencia de cada daily: las entradas nuevas se asocian de forma directa por el sprint_id registrado al guardar (sprint global activo en ese momento, no al inicio del daily) y se marcan como directas; los registros heredados sin marca se incluyen de forma aproximada: se consideran los creados entre activated_at y closed_at en UTC. date_iso es sólo la fecha declarada y no filtra la pertenencia; los dailies nuevos guardados sin sprint activo o en otro sprint no se asocian aunque las fechas coincidan.';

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
  sprint_id: string | null;
  sprint_association_recorded: number | null;
  created_at: string;
  updated_at: string;
}

function safeParseJson<T>(raw: string | null | undefined, fallback: T): T {
  if (!raw) return fallback;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

export function mapDailySnapshot(
  row: DailyCheckinSourceRow,
  sprintId: string
): SprintDailyCheckinSnapshot {
  const direct =
    Number(row.sprint_association_recorded) === 1 &&
    row.sprint_id === sprintId;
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
    sprintId: row.sprint_id ?? null,
    association: direct ? 'directa' : 'temporal_aproximada',
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

export function loadDailySnapshotTx(
  db: DatabaseSync,
  sprintId: string,
  intervalStart: string | null,
  intervalEnd: string | null
): SprintDailySnapshot {
  const rows =
    intervalStart && intervalEnd
      ? toPlainList<DailyCheckinSourceRow>(
          db
            .prepare(
              `SELECT * FROM daily_checkins
               WHERE (sprint_id = ? AND sprint_association_recorded = 1)
                  OR (sprint_association_recorded IS NULL AND created_at >= ? AND created_at <= ?)
               ORDER BY created_at ASC, date_iso ASC`
            )
            .all(sprintId, intervalStart, intervalEnd)
        )
      : toPlainList<DailyCheckinSourceRow>(
          db
            .prepare(
              `SELECT * FROM daily_checkins
               WHERE sprint_id = ? AND sprint_association_recorded = 1
               ORDER BY created_at ASC, date_iso ASC`
            )
            .all(sprintId)
        );
  return {
    intervalStart,
    intervalEnd,
    associationNote: DAILY_ASSOCIATION_NOTE,
    checkins: rows.map((row) => mapDailySnapshot(row, sprintId)),
  };
}
