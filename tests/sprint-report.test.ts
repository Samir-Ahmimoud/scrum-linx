import { afterAll, afterEach, beforeEach, describe, expect, it } from 'vitest';
import { DatabaseSync } from 'node:sqlite';
import { NextRequest } from 'next/server';
import { GET as getReportRoute } from '@/app/api/sprints/[id]/report/route';
import {
  GET as getImprovementsRoute,
  POST as postImprovementRoute,
} from '@/app/api/sprints/[id]/improvements/route';
import { closeDb, getDb, resetDbForTests } from '@/lib/db';
import {
  createDailyCheckin,
  createProject,
  createTask,
  getTaskById,
  hardDeleteTask,
  updateDailyCheckinActions,
  updateTaskWithReorder,
} from '@/lib/db/repositories';
import { ensureSchema } from '@/lib/db/schema';
import {
  SprintError,
  activateSprint,
  applySprintImprovement,
  closeSprint,
  createSprint,
  getSprintReport,
  listSprintImprovements,
} from '@/lib/db/sprints';
import type { DailyProposedAction, TaskStatus } from '@/types/scrum';

const originalDatabasePath = process.env.DATABASE_PATH;

function makeProject() {
  return createProject({
    name: 'Proyecto reporte',
    description: 'Proyecto de prueba',
    contextTag: 'empresa',
    status: 'active',
  });
}

function makeTask(
  projectId: string,
  title: string,
  status: TaskStatus = 'todo',
  storyPoints = 3
) {
  return createTask({
    projectId,
    title,
    status,
    storyPoints,
    estimatedHours: 2,
  });
}

function makeAction(
  id: string,
  status: DailyProposedAction['status']
): DailyProposedAction {
  return {
    id,
    type: 'move_task',
    title: `Acción ${id}`,
    rationale: 'Razón determinista',
    status,
  };
}

function previousDay(dateIso: string): string {
  const date = new Date(`${dateIso}T00:00:00.000Z`);
  date.setUTCDate(date.getUTCDate() - 1);
  return date.toISOString().slice(0, 10);
}

function addDays(dateIso: string, days: number): string {
  const date = new Date(`${dateIso}T00:00:00.000Z`);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

function expectSprintError(fn: () => unknown, code: string, statusCode: number) {
  try {
    fn();
  } catch (error) {
    expect(error).toBeInstanceOf(SprintError);
    expect((error as SprintError).code).toBe(code);
    expect((error as SprintError).statusCode).toBe(statusCode);
    return;
  }
  throw new Error(`Se esperaba SprintError ${code}`);
}

describe('sprint report: snapshot de dailies al cierre', () => {
  beforeEach(() => {
    resetDbForTests(':memory:');
  });

  afterEach(() => {
    closeDb();
  });

  afterAll(() => {
    closeDb();
    if (originalDatabasePath === undefined) {
      delete process.env.DATABASE_PATH;
    } else {
      process.env.DATABASE_PATH = originalDatabasePath;
    }
  });

  it('captura dailies del intervalo y excluye los anteriores', () => {
    const project = makeProject();
    const task = makeTask(project.id, 'Tarea del sprint');
    const sprint = createSprint({
      name: 'Sprint reporte',
      goal: 'Capturar dailies',
      startDate: '2026-12-01',
      endDate: '2026-12-10',
      taskIds: [task.id],
    });
    const today = new Date().toISOString().slice(0, 10);
    createDailyCheckin({
      projectId: project.id,
      dateIso: previousDay(today),
      didYesterday: 'Trabajo previo al sprint',
      doingToday: 'Nada',
      blockers: 'Bloqueo previo',
      energyLevel: 2,
      timeboxSeconds: 600,
      smSummary: 'Resumen previo',
      proposedActions: [makeAction('prev', 'applied')],
      source: 'fallback',
    });
    const activated = activateSprint(sprint.id);
    const day = (activated.activatedAt ?? '').slice(0, 10);

    const daily = createDailyCheckin({
      projectId: project.id,
      dateIso: day,
      didYesterday: 'Avancé en la API',
      doingToday: 'Cerrar el sprint',
      blockers: 'Falta acceso a staging',
      energyLevel: 4,
      timeboxSeconds: 1800,
      smSummary: 'Resumen SM del día',
      proposedActions: [
        makeAction('a1', 'applied'),
        makeAction('a2', 'discarded'),
        makeAction('a3', 'pending'),
      ],
      source: 'ai',
    });

    const result = closeSprint(sprint.id);
    const report = result.sprint.report;
    expect(report).not.toBeNull();
    if (!report) return;

    expect(report.dailySnapshot.checkins).toHaveLength(1);
    expect(report.dailySnapshot.checkins[0].checkinId).toBe(daily.id);
    expect(report.dailySnapshot.checkins[0].smSummary).toBe('Resumen SM del día');
    expect(report.dailySnapshot.checkins[0].proposedActions).toHaveLength(3);
    expect(report.dailySnapshot.associationNote).toContain('aproximada');
    expect(report.dailySnapshot.intervalStart).toBe(activated.activatedAt);

    expect(report.achievements).toEqual([
      {
        checkinId: daily.id,
        dateIso: day,
        source: 'ai',
        text: 'Avancé en la API',
      },
    ]);
    expect(report.blockers.map((entry) => entry.text)).toEqual([
      'Falta acceso a staging',
    ]);
    expect(report.actions.applied.map((entry) => entry.actionId)).toEqual(['a1']);
    expect(report.actions.discarded.map((entry) => entry.actionId)).toEqual([
      'a2',
    ]);
    expect(report.dailyEvolution).toHaveLength(1);
    expect(report.dailyEvolution[0]).toMatchObject({
      dateIso: day,
      source: 'ai',
      energyLevel: 4,
      timeboxSeconds: 1800,
      blockersReported: true,
      actionsApplied: 1,
      actionsDiscarded: 1,
    });
    expect(JSON.stringify(report)).not.toContain('Bloqueo previo');
  });

  it('filtra entradas heredadas por created_at y no por date_iso', () => {
    const project = makeProject();
    const task = makeTask(project.id, 'Tarea del sprint');
    const sprint = createSprint({
      name: 'Sprint ventana',
      goal: 'Filtrar por creación',
      startDate: '2026-12-01',
      endDate: '2026-12-10',
      taskIds: [task.id],
    });

    const today = new Date().toISOString().slice(0, 10);
    const previa = createDailyCheckin({
      projectId: project.id,
      dateIso: today,
      didYesterday: 'Daily previa al sprint el mismo día',
      doingToday: 'Nada',
      blockers: '',
      energyLevel: 2,
      timeboxSeconds: 600,
      smSummary: 'Resumen previo',
      proposedActions: [],
      source: 'fallback',
    });

    const activated = activateSprint(sprint.id);
    const day = (activated.activatedAt ?? '').slice(0, 10);
    const beforeActivation = new Date(
      Date.parse(activated.activatedAt ?? '') - 60000
    ).toISOString();
    getDb()
      .prepare(
        'UPDATE daily_checkins SET created_at = ?, sprint_id = NULL, sprint_association_recorded = NULL WHERE id = ?'
      )
      .run(beforeActivation, previa.id);
    const durante = createDailyCheckin({
      projectId: project.id,
      dateIso: previousDay(day),
      didYesterday: 'Daily durante el sprint con fecha declarada anterior',
      doingToday: 'Seguir',
      blockers: '',
      energyLevel: 3,
      timeboxSeconds: 900,
      smSummary: 'Resumen durante',
      proposedActions: [],
      source: 'fallback',
    });
    const futura = createDailyCheckin({
      projectId: project.id,
      dateIso: addDays(day, 3),
      didYesterday: 'Daily futura sin relación',
      doingToday: 'Nada',
      blockers: '',
      energyLevel: 5,
      timeboxSeconds: 300,
      smSummary: 'Resumen futuro',
      proposedActions: [],
      source: 'fallback',
    });
    getDb()
      .prepare(
        'UPDATE daily_checkins SET created_at = ?, sprint_id = NULL, sprint_association_recorded = NULL WHERE id = ?'
      )
      .run('2099-01-01T00:00:00.000Z', futura.id);

    const result = closeSprint(sprint.id);
    const snapshot = result.sprint.report?.dailySnapshot;
    expect(snapshot?.checkins.map((checkin) => checkin.checkinId)).toEqual([
      durante.id,
    ]);
    expect(snapshot?.checkins[0].dateIso).toBe(previousDay(day));
    expect(snapshot?.checkins[0].sprintId).toBe(sprint.id);
    expect(snapshot?.checkins[0].association).toBe('directa');
    expect(snapshot?.checkins.some((checkin) => checkin.checkinId === previa.id)).toBe(
      false
    );
    expect(snapshot?.checkins.some((checkin) => checkin.checkinId === futura.id)).toBe(
      false
    );
    expect(snapshot?.intervalStart).toBe(activated.activatedAt);
    expect(snapshot?.intervalEnd).toBe(result.sprint.closedAt);
    expect(snapshot?.associationNote).toContain(
      'creados entre activated_at y closed_at'
    );
    expect(JSON.stringify(result.sprint.report)).not.toContain(
      'Daily previa al sprint el mismo día'
    );
    expect(JSON.stringify(result.sprint.report)).not.toContain(
      'Daily futura sin relación'
    );
  });
});

describe('sprint report: procedencia de dailies', () => {
  beforeEach(() => {
    resetDbForTests(':memory:');
  });

  afterEach(() => {
    closeDb();
  });

  it('registra la asociación sin sprint activo y no la vincula a ningún sprint', () => {
    const project = makeProject();
    const task = makeTask(project.id, 'Tarea sin sprint');
    const daily = createDailyCheckin({
      projectId: project.id,
      dateIso: '2026-12-01',
      didYesterday: 'Sin sprint',
      doingToday: 'Nada',
      blockers: '',
      energyLevel: 3,
      timeboxSeconds: 600,
      smSummary: 'Resumen sin sprint',
      proposedActions: [],
      source: 'fallback',
    });
    expect(daily.sprintId).toBeNull();
    expect(daily.sprintAssociationRecorded).toBe(true);

    const sprint = createSprint({
      name: 'Sprint posterior',
      goal: 'No asociar dailies previas',
      startDate: '2026-12-01',
      endDate: '2026-12-05',
      taskIds: [task.id],
    });
    const activated = activateSprint(sprint.id);
    getDb()
      .prepare('UPDATE daily_checkins SET created_at = ? WHERE id = ?')
      .run(activated.activatedAt, daily.id);
    const report = closeSprint(sprint.id).sprint.report;
    expect(report?.dailySnapshot.checkins).toHaveLength(0);
    expect(JSON.stringify(report)).not.toContain('Resumen sin sprint');
  });

  it('vincula la daily al sprint activo en el momento de guardar', () => {
    const project = makeProject();
    const task = makeTask(project.id, 'Tarea vinculada');
    const sprint = createSprint({
      name: 'Sprint vinculado',
      goal: 'Asociación directa',
      startDate: '2026-12-01',
      endDate: '2026-12-05',
      taskIds: [task.id],
    });
    const activated = activateSprint(sprint.id);
    const day = (activated.activatedAt ?? '').slice(0, 10);
    const daily = createDailyCheckin({
      projectId: project.id,
      dateIso: day,
      didYesterday: 'Trabajo del sprint',
      doingToday: 'Seguir',
      blockers: '',
      energyLevel: 4,
      timeboxSeconds: 900,
      smSummary: 'Resumen directo',
      proposedActions: [],
      source: 'ai',
    });
    expect(daily.sprintId).toBe(sprint.id);
    expect(daily.sprintAssociationRecorded).toBe(true);

    const report = closeSprint(sprint.id).sprint.report;
    expect(report?.dailySnapshot.checkins.map((c) => c.checkinId)).toEqual([
      daily.id,
    ]);
    expect(report?.dailySnapshot.checkins[0].association).toBe('directa');
    expect(report?.dailySnapshot.checkins[0].sprintId).toBe(sprint.id);
  });

  it('no asocia dailies de otro sprint aunque las fechas coincidan', () => {
    const project = makeProject();
    const task = makeTask(project.id, 'Tarea compartida');
    const first = createSprint({
      name: 'Sprint A',
      goal: 'Primero',
      startDate: '2026-12-01',
      endDate: '2026-12-05',
      taskIds: [task.id],
    });
    const firstActivated = activateSprint(first.id);
    const day = (firstActivated.activatedAt ?? '').slice(0, 10);
    const dailyFirst = createDailyCheckin({
      projectId: project.id,
      dateIso: day,
      didYesterday: 'Daily del sprint A',
      doingToday: 'Seguir',
      blockers: '',
      energyLevel: 3,
      timeboxSeconds: 600,
      smSummary: 'Resumen A',
      proposedActions: [],
      source: 'fallback',
    });
    const firstReport = closeSprint(first.id).sprint.report;

    const second = createSprint({
      name: 'Sprint B',
      goal: 'Segundo',
      startDate: '2026-12-06',
      endDate: '2026-12-10',
      taskIds: [task.id],
    });
    activateSprint(second.id);
    const dailySecond = createDailyCheckin({
      projectId: project.id,
      dateIso: day,
      didYesterday: 'Daily del sprint B',
      doingToday: 'Seguir',
      blockers: '',
      energyLevel: 3,
      timeboxSeconds: 600,
      smSummary: 'Resumen B',
      proposedActions: [],
      source: 'fallback',
    });
    const secondReport = closeSprint(second.id).sprint.report;

    expect(dailyFirst.sprintId).toBe(first.id);
    expect(dailySecond.sprintId).toBe(second.id);
    expect(firstReport?.dailySnapshot.checkins.map((c) => c.checkinId)).toEqual([
      dailyFirst.id,
    ]);
    expect(secondReport?.dailySnapshot.checkins.map((c) => c.checkinId)).toEqual([
      dailySecond.id,
    ]);
  });

});

describe('sprint report: procedencia de dailies en cierre y mezcla', () => {
  beforeEach(() => {
    resetDbForTests(':memory:');
  });

  afterEach(() => {
    closeDb();
  });

  it('asigna al nuevo sprint cuando cierre y activación comparten timestamp', () => {
    const project = makeProject();
    const task = makeTask(project.id, 'Tarea reutilizada');
    const first = createSprint({
      name: 'Sprint inmediato A',
      goal: 'Cerrar',
      startDate: '2026-12-01',
      endDate: '2026-12-05',
      taskIds: [task.id],
    });
    activateSprint(first.id);
    const firstClosed = closeSprint(first.id);
    const second = createSprint({
      name: 'Sprint inmediato B',
      goal: 'Activar',
      startDate: '2026-12-06',
      endDate: '2026-12-10',
      taskIds: [task.id],
    });
    activateSprint(second.id);
    getDb()
      .prepare('UPDATE sprints SET activated_at = ? WHERE id = ?')
      .run(firstClosed.sprint.closedAt, second.id);

    const daily = createDailyCheckin({
      projectId: project.id,
      dateIso: '2026-12-06',
      didYesterday: 'Daily del sprint inmediato',
      doingToday: 'Seguir',
      blockers: '',
      energyLevel: 3,
      timeboxSeconds: 600,
      smSummary: 'Resumen inmediato',
      proposedActions: [],
      source: 'fallback',
    });
    expect(daily.sprintId).toBe(second.id);

    const secondReport = closeSprint(second.id).sprint.report;
    expect(secondReport?.dailySnapshot.checkins.map((c) => c.checkinId)).toEqual([
      daily.id,
    ]);
    expect(secondReport?.dailySnapshot.checkins[0].association).toBe('directa');
    expect(getSprintReport(first.id)?.dailySnapshot.checkins).toHaveLength(0);
  });

  it('no incluye dailies guardadas tras el cierre ni reescribe el reporte', () => {
    const project = makeProject();
    const task = makeTask(project.id, 'Tarea cerrada');
    const sprint = createSprint({
      name: 'Sprint cerrado',
      goal: 'Congelar reporte',
      startDate: '2026-12-01',
      endDate: '2026-12-05',
      taskIds: [task.id],
    });
    const activated = activateSprint(sprint.id);
    const day = (activated.activatedAt ?? '').slice(0, 10);
    const during = createDailyCheckin({
      projectId: project.id,
      dateIso: day,
      didYesterday: 'Daily durante el sprint',
      doingToday: 'Seguir',
      blockers: '',
      energyLevel: 3,
      timeboxSeconds: 600,
      smSummary: 'Resumen durante',
      proposedActions: [],
      source: 'fallback',
    });
    closeSprint(sprint.id);
    const stored = getSprintReport(sprint.id);

    const after = createDailyCheckin({
      projectId: project.id,
      dateIso: day,
      didYesterday: 'Daily posterior al cierre',
      doingToday: 'Nada',
      blockers: '',
      energyLevel: 3,
      timeboxSeconds: 600,
      smSummary: 'Resumen posterior al cierre',
      proposedActions: [],
      source: 'fallback',
    });
    expect(after.sprintId).toBeNull();
    expect(after.sprintAssociationRecorded).toBe(true);
    expect(getSprintReport(sprint.id)).toEqual(stored);
    expect(stored?.dailySnapshot.checkins.map((c) => c.checkinId)).toEqual([
      during.id,
    ]);
    expect(JSON.stringify(stored)).not.toContain('Resumen posterior al cierre');
  });

  it('distingue procedencia directa y aproximada en el mismo reporte', () => {
    const project = makeProject();
    const task = makeTask(project.id, 'Tarea mixta');
    const sprint = createSprint({
      name: 'Sprint mixto',
      goal: 'Mezclar procedencias',
      startDate: '2026-12-01',
      endDate: '2026-12-05',
      taskIds: [task.id],
    });
    const activated = activateSprint(sprint.id);
    const day = (activated.activatedAt ?? '').slice(0, 10);
    const legacy = createDailyCheckin({
      projectId: project.id,
      dateIso: day,
      didYesterday: 'Entrada heredada',
      doingToday: 'Seguir',
      blockers: '',
      energyLevel: 3,
      timeboxSeconds: 600,
      smSummary: 'Resumen heredado',
      proposedActions: [],
      source: 'fallback',
    });
    getDb()
      .prepare(
        'UPDATE daily_checkins SET created_at = ?, sprint_id = NULL, sprint_association_recorded = NULL WHERE id = ?'
      )
      .run(activated.activatedAt ?? '', legacy.id);
    const direct = createDailyCheckin({
      projectId: project.id,
      dateIso: day,
      didYesterday: 'Entrada directa',
      doingToday: 'Seguir',
      blockers: '',
      energyLevel: 3,
      timeboxSeconds: 600,
      smSummary: 'Resumen directo',
      proposedActions: [],
      source: 'fallback',
    });

    const report = closeSprint(sprint.id).sprint.report;
    expect(report?.dailySnapshot.checkins.map((c) => c.checkinId)).toEqual([
      legacy.id,
      direct.id,
    ]);
    expect(report?.dailySnapshot.checkins.map((c) => c.association)).toEqual([
      'temporal_aproximada',
      'directa',
    ]);
    expect(report?.dailySnapshot.checkins[0].sprintId).toBeNull();
    expect(report?.dailySnapshot.checkins[1].sprintId).toBe(sprint.id);
    expect(report?.dailySnapshot.associationNote).toContain('directa');
    expect(report?.dailySnapshot.associationNote).toContain('aproximada');
  });

});

describe('sprint report: migración de dailies heredadas', () => {
  beforeEach(() => {
    resetDbForTests(':memory:');
  });

  afterEach(() => {
    closeDb();
  });

  it('migra una base antigua sin columnas de asociación', () => {
    const legacyDb = new DatabaseSync(':memory:');
    legacyDb.exec('PRAGMA foreign_keys = OFF;');
    legacyDb.exec(`
      CREATE TABLE daily_checkins (
        id TEXT PRIMARY KEY,
        project_id TEXT REFERENCES projects(id) ON DELETE SET NULL,
        date_iso TEXT NOT NULL,
        did_yesterday TEXT NOT NULL,
        doing_today TEXT NOT NULL,
        blockers TEXT NOT NULL,
        energy_level INTEGER NOT NULL,
        timebox_seconds INTEGER NOT NULL,
        timebox_measured INTEGER,
        sm_summary TEXT NOT NULL,
        proposed_actions_json TEXT NOT NULL,
        source TEXT NOT NULL DEFAULT 'fallback',
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );
    `);
    legacyDb
      .prepare(`
        INSERT INTO daily_checkins (
          id, project_id, date_iso, did_yesterday, doing_today, blockers,
          energy_level, timebox_seconds, timebox_measured, sm_summary,
          proposed_actions_json, source, created_at, updated_at
        ) VALUES (?, NULL, ?, ?, ?, ?, ?, ?, NULL, ?, ?, ?, ?, ?)
      `)
      .run(
        'daily_legacy',
        '2026-12-01',
        'Heredada',
        'Seguir',
        '',
        3,
        600,
        'Resumen heredado',
        '[]',
        'fallback',
        '2026-11-30T00:00:00.000Z',
        '2026-11-30T00:00:00.000Z'
      );
    ensureSchema(legacyDb);
    ensureSchema(legacyDb);

    const columns = legacyDb
      .prepare('PRAGMA table_info(daily_checkins)')
      .all()
      .map((row) => String((row as Record<string, unknown>).name));
    expect(columns).toContain('sprint_id');
    expect(columns).toContain('sprint_association_recorded');

    const legacyRow = legacyDb
      .prepare(
        'SELECT date_iso, did_yesterday, sm_summary, sprint_id, sprint_association_recorded FROM daily_checkins WHERE id = ?'
      )
      .get('daily_legacy') as {
      date_iso: string;
      did_yesterday: string;
      sm_summary: string;
      sprint_id: string | null;
      sprint_association_recorded: number | null;
    };
    expect(legacyRow.date_iso).toBe('2026-12-01');
    expect(legacyRow.did_yesterday).toBe('Heredada');
    expect(legacyRow.sm_summary).toBe('Resumen heredado');
    expect(legacyRow.sprint_id).toBeNull();
    expect(legacyRow.sprint_association_recorded).toBeNull();

    legacyDb
      .prepare(
        `INSERT INTO sprints (id, name, goal, status, start_date, end_date, created_at, updated_at)
         VALUES ('sprint_migrado', 'Sprint migrado', 'Asociar', 'active', '2026-12-01', '2026-12-05', '2026-11-30T00:00:00.000Z', '2026-11-30T00:00:00.000Z')`
      )
      .run();
    legacyDb
      .prepare(
        `UPDATE daily_checkins
         SET sprint_id = (SELECT id FROM sprints WHERE status = 'active' LIMIT 1),
             sprint_association_recorded = 1
         WHERE id = ?`
      )
      .run('daily_legacy');
    const associated = legacyDb
      .prepare(
        'SELECT sprint_id, sprint_association_recorded FROM daily_checkins WHERE id = ?'
      )
      .get('daily_legacy') as {
      sprint_id: string | null;
      sprint_association_recorded: number | null;
    };
    expect(associated.sprint_id).toBe('sprint_migrado');
    expect(associated.sprint_association_recorded).toBe(1);

    legacyDb.close();
  });
});

describe('sprint report: retro y métricas deterministas', () => {
  beforeEach(() => {
    resetDbForTests(':memory:');
  });

  afterEach(() => {
    closeDb();
  });

  it('etiqueta indicios sin causalidad y no ejecuta acciones', () => {
    const project = makeProject();
    const done = makeTask(project.id, 'Terminada');
    const pending = makeTask(project.id, 'Sin terminar');
    const sprint = createSprint({
      name: 'Sprint retro',
      goal: 'Retro determinista',
      startDate: '2026-12-01',
      endDate: '2026-12-10',
      taskIds: [done.id, pending.id],
    });
    const activated = activateSprint(sprint.id);
    const day = (activated.activatedAt ?? '').slice(0, 10);
    createDailyCheckin({
      projectId: project.id,
      dateIso: day,
      didYesterday: 'Revisé el tablero',
      doingToday: 'Cerrar',
      blockers: 'Dependencia externa',
      energyLevel: 3,
      timeboxSeconds: 900,
      smSummary: 'Resumen',
      proposedActions: [],
      source: 'fallback',
    });
    updateTaskWithReorder(done.id, { status: 'done' });

    const result = closeSprint(sprint.id);
    const report = result.sprint.report;
    expect(report).not.toBeNull();
    if (!report) return;

    expect(report.retro.signals.map((signal) => signal.kind)).toEqual([
      'reported_blocker',
      'unfinished_task',
    ]);
    expect(report.retro.signals[0].label).toBe('Dependencia externa');
    expect(report.retro.signals[1].label).toBe('Sin terminar');
    expect(report.retro.signals[1].source).toBe(`sprint_task:${pending.id}`);
    expect(report.retro.note).toContain('sin causalidad');
    expect(report.retro.note).toContain(
      'pueden convertirse en tareas de backlog tras elegir proyecto y confirmar'
    );
    expect(report.retro.note).toContain('fuera de este snapshot');
    expect(report.retro.oneClickImprovement).toBeUndefined();
    expect(report.retro.proposals.map((item) => item.id)).toEqual([
      'retro-blockers',
      'retro-unfinished',
    ]);
    expect(
      report.retro.proposals.some((item) => item.id === 'retro-one-click')
    ).toBe(false);
    expect(report.retro.proposals.every((item) => item.executable === false)).toBe(
      true
    );
    expect(report.retro.proposals.every((item) => item.editable === true)).toBe(
      true
    );
    expect(
      report.retro.proposals.every((item) => item.status === 'proposed')
    ).toBe(true);
    expect(
      report.pending.some((item) => item.includes('Mejora en un clic'))
    ).toBe(false);
    expect(report.pending).toContain(
      'Reentrenamiento del modelo fast pendiente: sin salvaguardas de calidad e historial.'
    );
    expect(
      result.sprint.tasks.find((task) => task.taskId === pending.id)?.statusAtClose
    ).toBe('todo');
  });

  it('calcula velocidad, serie y estados desconocidos', () => {
    const project = makeProject();
    const done = makeTask(project.id, 'Hecha', 'todo', 3);
    const open = makeTask(project.id, 'Abierta', 'todo', 3);
    const first = createSprint({
      name: 'Sprint uno',
      goal: 'Velocidad',
      startDate: '2026-12-01',
      endDate: '2026-12-07',
      taskIds: [done.id, open.id],
    });
    activateSprint(first.id);
    updateTaskWithReorder(done.id, { status: 'done' });
    const firstReport = closeSprint(first.id).sprint.report;
    expect(firstReport?.metrics.velocity).toMatchObject({
      state: 'known',
      committedStoryPoints: 6,
      completedStoryPoints: 3,
      unknownTasks: 0,
    });
    expect(firstReport?.metrics.weeklyCapacity.state).toBe('approximation');
    expect(firstReport?.metrics.weeklyCapacity.value).toBeGreaterThan(0);
    expect(firstReport?.metrics.burndown).toMatchObject({
      state: 'known',
      value: 3,
    });
    expect(firstReport?.metrics.burndownSeries.at(-1)).toMatchObject({
      state: 'known',
      pendingStoryPoints: 3,
      completedStoryPoints: 3,
    });
    expect(firstReport?.metrics.timebox.state).toBe('unknown');
    expect(firstReport?.metrics.lifeBalance.state).toBe('unknown');

    const vanished = makeTask(project.id, 'Desaparece');
    const second = createSprint({
      name: 'Sprint dos',
      goal: 'Desconocido',
      startDate: '2026-12-08',
      endDate: '2026-12-14',
      taskIds: [vanished.id],
    });
    activateSprint(second.id);
    hardDeleteTask(vanished.id);
    const secondReport = closeSprint(second.id).sprint.report;
    expect(secondReport?.metrics.velocity).toMatchObject({
      state: 'unknown',
      unknownTasks: 1,
    });
    expect(secondReport?.metrics.burndown.state).toBe('unknown');
    expect(secondReport?.metrics.velocitySeries).toHaveLength(2);
    expect(secondReport?.metrics.velocitySeries[0]).toMatchObject({
      sprintId: first.id,
      completedStoryPoints: 3,
      state: 'known',
    });
    expect(secondReport?.metrics.velocitySeries[1]).toMatchObject({
      sprintId: second.id,
      state: 'unknown',
    });
  });
});

describe('sprint report: persistencia y contrato HTTP', () => {
  beforeEach(() => {
    resetDbForTests(':memory:');
  });

  afterEach(() => {
    closeDb();
  });

  it('conserva el reporte tras cambios y responde 200, 404 y 409', async () => {
    const project = makeProject();
    const task = makeTask(project.id, 'Persistente');
    const sprint = createSprint({
      name: 'Sprint persistente',
      goal: 'Conservar reporte',
      startDate: '2026-12-01',
      endDate: '2026-12-07',
      taskIds: [task.id],
    });
    const activated = activateSprint(sprint.id);
    const day = (activated.activatedAt ?? '').slice(0, 10);
    const daily = createDailyCheckin({
      projectId: project.id,
      dateIso: day,
      didYesterday: 'Declarado al cierre',
      doingToday: 'Seguir',
      blockers: '',
      energyLevel: 5,
      timeboxSeconds: 1200,
      smSummary: 'Resumen original',
      proposedActions: [makeAction('a1', 'pending')],
      source: 'fallback',
    });

    const closed = closeSprint(sprint.id);
    const stored = getSprintReport(sprint.id);
    expect(stored).not.toBeNull();
    expect(stored).toEqual(closed.sprint.report);

    updateDailyCheckinActions(daily.id, [makeAction('a1', 'applied')]);
    expect(getSprintReport(sprint.id)).toEqual(stored);
    expect(getSprintReport(sprint.id)?.actions.applied).toHaveLength(0);

    const ok = await getReportRoute(
      new NextRequest(`http://localhost/api/sprints/${sprint.id}/report`),
      { params: Promise.resolve({ id: sprint.id }) }
    );
    expect(ok.status).toBe(200);
    const payload = (await ok.json()) as { report: { sprintId: string } };
    expect(payload.report.sprintId).toBe(sprint.id);

    const missing = await getReportRoute(
      new NextRequest('http://localhost/api/sprints/inexistente/report'),
      { params: Promise.resolve({ id: 'inexistente' }) }
    );
    expect(missing.status).toBe(404);

    const active = createSprint({
      name: 'Sprint activo',
      goal: 'Sin reporte',
      startDate: '2026-12-08',
      endDate: '2026-12-14',
      taskIds: [task.id],
    });
    activateSprint(active.id);
    expectSprintError(
      () => getSprintReport(active.id),
      'SPRINT_NOT_CLOSED',
      409
    );
    const notClosed = await getReportRoute(
      new NextRequest(`http://localhost/api/sprints/${active.id}/report`),
      { params: Promise.resolve({ id: active.id }) }
    );
    expect(notClosed.status).toBe(409);
    const notClosedBody = (await notClosed.json()) as { code: string };
    expect(notClosedBody.code).toBe('SPRINT_NOT_CLOSED');
  });

  it('devuelve sin alterar un reporte congelado con la propuesta ficticia antigua', () => {
    const project = makeProject();
    const task = makeTask(project.id, 'Tarea congelada');
    const sprint = createSprint({
      name: 'Sprint congelado',
      goal: 'Conservar reporte antiguo',
      startDate: '2026-12-01',
      endDate: '2026-12-07',
      taskIds: [task.id],
    });
    activateSprint(sprint.id);
    const closed = closeSprint(sprint.id);
    const report = closed.sprint.report;
    if (!report) throw new Error('Reporte esperado');
    const legacy = {
      ...report,
      retro: {
        ...report.retro,
        proposals: [
          ...report.retro.proposals,
          {
            id: 'retro-one-click',
            title: 'Mejora en un clic',
            instruction:
              'Pendiente: no hay ejecución automática no destructiva disponible en este incremento.',
            editable: true,
            executable: false as const,
            status: 'pending' as const,
          },
        ],
        oneClickImprovement: 'pending' as const,
      },
    };
    getDb()
      .prepare('UPDATE sprints SET report_json = ? WHERE id = ?')
      .run(JSON.stringify(legacy), sprint.id);

    const stored = getSprintReport(sprint.id);
    expect(stored).toEqual(legacy);
    expect(stored?.retro.oneClickImprovement).toBe('pending');
    expect(stored?.retro.proposals.map((item) => item.id)).toContain(
      'retro-one-click'
    );
  });
});

function countTasks(): number {
  const row = getDb()
    .prepare('SELECT COUNT(*) AS count FROM tasks')
    .get() as { count?: number } | undefined;
  return Number(row?.count ?? 0);
}

function makeClosedSprintWithBlocker() {
  const project = makeProject();
  const task = makeTask(project.id, 'Tarea del sprint');
  const sprint = createSprint({
    name: 'Sprint mejora',
    goal: 'Aplicar mejora',
    startDate: '2026-12-01',
    endDate: '2026-12-10',
    taskIds: [task.id],
  });
  const activated = activateSprint(sprint.id);
  const day = (activated.activatedAt ?? '').slice(0, 10);
  createDailyCheckin({
    projectId: project.id,
    dateIso: day,
    didYesterday: 'Revisé el tablero',
    doingToday: 'Cerrar',
    blockers: 'Dependencia externa',
    energyLevel: 3,
    timeboxSeconds: 900,
    smSummary: 'Resumen',
    proposedActions: [],
    source: 'fallback',
  });
  const closed = closeSprint(sprint.id);
  return { project, task, sprint: closed.sprint };
}

describe('sprint improvements: aplicación con confirmación', () => {
  beforeEach(() => {
    resetDbForTests(':memory:');
  });

  afterEach(() => {
    closeDb();
  });

  it('crea la tarea de backlog y conserva el snapshot original', () => {
    const { project, sprint } = makeClosedSprintWithBlocker();
    const before = countTasks();
    const snapshot = sprint.report;
    expect(snapshot?.retro.proposals.map((item) => item.id)).toContain(
      'retro-blockers'
    );

    const result = applySprintImprovement(sprint.id, {
      proposalId: 'retro-blockers',
      projectId: project.id,
      title: '  Revisar dependencia externa  ',
    });

    expect(result.created).toBe(true);
    expect(result.application.proposalId).toBe('retro-blockers');
    expect(result.application.proposalTitle).toBe('Revisar bloqueos reportados');
    expect(result.application.projectId).toBe(project.id);
    expect(result.application.projectName).toBe(project.name);
    expect(result.application.taskTitle).toBe('Revisar dependencia externa');
    expect(result.application.taskCode).toMatch(/^T-\d+$/);

    const task = getTaskById(result.application.taskId);
    expect(task).not.toBeNull();
    expect(task?.status).toBe('backlog');
    expect(task?.title).toBe('Revisar dependencia externa');
    expect(task?.projectId).toBe(project.id);
    expect(countTasks()).toBe(before + 1);
    expect(getSprintReport(sprint.id)).toEqual(snapshot);
    expect(listSprintImprovements(sprint.id)).toEqual([result.application]);
  });

  it('responde con el resultado existente ante reintentos sin duplicar', () => {
    const { project, sprint } = makeClosedSprintWithBlocker();
    const before = countTasks();
    const first = applySprintImprovement(sprint.id, {
      proposalId: 'retro-blockers',
      projectId: project.id,
      title: 'Revisar dependencia externa',
    });
    const second = applySprintImprovement(sprint.id, {
      proposalId: 'retro-blockers',
      projectId: project.id,
      title: 'Otro título distinto',
    });

    expect(second.created).toBe(false);
    expect(second.application).toEqual(first.application);
    expect(countTasks()).toBe(before + 1);

    const other = applySprintImprovement(sprint.id, {
      proposalId: 'retro-unfinished',
      projectId: project.id,
      title: 'Replanificar tarea pendiente',
    });
    expect(other.created).toBe(true);
    expect(other.application.taskId).not.toBe(first.application.taskId);
    expect(countTasks()).toBe(before + 2);
    expect(listSprintImprovements(sprint.id)).toHaveLength(2);
  });
});

describe('sprint improvements: validación y rollback', () => {
  beforeEach(() => {
    resetDbForTests(':memory:');
  });

  afterEach(() => {
    closeDb();
  });

  it('exige sprint cerrado, propuesta existente, proyecto no archivado y texto', () => {
    const { project, sprint } = makeClosedSprintWithBlocker();
    const archived = createProject({
      name: 'Proyecto archivado',
      description: 'Archivado',
      contextTag: 'empresa',
      status: 'archived',
    });
    const before = countTasks();

    expectSprintError(
      () =>
        applySprintImprovement(sprint.id, {
          proposalId: 'retro-blockers',
          projectId: project.id,
          title: '  a  ',
        }),
      'INVALID_TITLE',
      400
    );
    expectSprintError(
      () =>
        applySprintImprovement(sprint.id, {
          proposalId: 'retro-inexistente',
          projectId: project.id,
          title: 'Título válido',
        }),
      'PROPOSAL_NOT_FOUND',
      400
    );
    expectSprintError(
      () =>
        applySprintImprovement(sprint.id, {
          proposalId: 'retro-blockers',
          projectId: archived.id,
          title: 'Título válido',
        }),
      'PROJECT_ARCHIVED',
      409
    );
    expectSprintError(
      () =>
        applySprintImprovement(sprint.id, {
          proposalId: 'retro-blockers',
          projectId: 'proj_inexistente',
          title: 'Título válido',
        }),
      'PROJECT_NOT_FOUND',
      400
    );
    expectSprintError(
      () =>
        applySprintImprovement('sprint_inexistente', {
          proposalId: 'retro-blockers',
          projectId: project.id,
          title: 'Título válido',
        }),
      'SPRINT_NOT_FOUND',
      404
    );

    const draft = createSprint({
      name: 'Sprint borrador',
      goal: 'Sin cerrar',
      startDate: '2026-12-11',
      endDate: '2026-12-17',
      taskIds: [],
    });
    expectSprintError(
      () =>
        applySprintImprovement(draft.id, {
          proposalId: 'retro-blockers',
          projectId: project.id,
          title: 'Título válido',
        }),
      'SPRINT_NOT_CLOSED',
      409
    );
    expect(countTasks()).toBe(before);
    expect(listSprintImprovements(sprint.id)).toHaveLength(0);
  });

  it('revierte la tarea si falla el registro de aplicación', () => {
    const { project, sprint } = makeClosedSprintWithBlocker();
    const before = countTasks();
    getDb().exec(
      "CREATE TRIGGER fail_improvement BEFORE INSERT ON sprint_improvement_applications BEGIN SELECT RAISE(ABORT, 'forced'); END;"
    );
    expect(() =>
      applySprintImprovement(sprint.id, {
        proposalId: 'retro-blockers',
        projectId: project.id,
        title: 'Revisar dependencia externa',
      })
    ).toThrow();
    getDb().exec('DROP TRIGGER fail_improvement');

    expect(countTasks()).toBe(before);
    expect(listSprintImprovements(sprint.id)).toHaveLength(0);

    const retry = applySprintImprovement(sprint.id, {
      proposalId: 'retro-blockers',
      projectId: project.id,
      title: 'Revisar dependencia externa',
    });
    expect(retry.created).toBe(true);
    expect(countTasks()).toBe(before + 1);
  });
});

describe('sprint improvements: contrato HTTP', () => {
  beforeEach(() => {
    resetDbForTests(':memory:');
  });

  afterEach(() => {
    closeDb();
  });

  it('responde 201, 200 en reintento, 400, 409 y lista aplicaciones', async () => {
    const { project, sprint } = makeClosedSprintWithBlocker();
    const archived = createProject({
      name: 'Proyecto archivado HTTP',
      description: 'Archivado',
      contextTag: 'empresa',
      status: 'archived',
    });
    const url = `http://localhost/api/sprints/${sprint.id}/improvements`;
    const post = (body: unknown) =>
      postImprovementRoute(
        new NextRequest(url, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(body),
        }),
        { params: Promise.resolve({ id: sprint.id }) }
      );

    const created = await post({
      proposalId: 'retro-blockers',
      projectId: project.id,
      title: 'Revisar dependencia externa',
    });
    expect(created.status).toBe(201);
    const createdBody = (await created.json()) as {
      application: { taskId: string; taskCode: string };
      created: boolean;
    };
    expect(createdBody.created).toBe(true);

    const retry = await post({
      proposalId: 'retro-blockers',
      projectId: project.id,
      title: 'Revisar dependencia externa',
    });
    expect(retry.status).toBe(200);
    const retryBody = (await retry.json()) as {
      application: { taskId: string };
      created: boolean;
    };
    expect(retryBody.created).toBe(false);
    expect(retryBody.application.taskId).toBe(createdBody.application.taskId);

    const invalid = await post({
      proposalId: 'retro-blockers',
      title: 'Sin proyecto',
    });
    expect(invalid.status).toBe(400);
    const invalidBody = (await invalid.json()) as { code: string };
    expect(invalidBody.code).toBe('VALIDATION_ERROR');

    const archivedRes = await post({
      proposalId: 'retro-unfinished',
      projectId: archived.id,
      title: 'Revisar dependencia externa',
    });
    expect(archivedRes.status).toBe(409);
    const archivedBody = (await archivedRes.json()) as { code: string };
    expect(archivedBody.code).toBe('PROJECT_ARCHIVED');

    const list = await getImprovementsRoute(new NextRequest(url), {
      params: Promise.resolve({ id: sprint.id }),
    });
    expect(list.status).toBe(200);
    const listBody = (await list.json()) as {
      applications: Array<{ taskId: string }>;
    };
    expect(listBody.applications).toHaveLength(1);
    expect(listBody.applications[0].taskId).toBe(
      createdBody.application.taskId
    );

    const missing = await getImprovementsRoute(
      new NextRequest('http://localhost/api/sprints/inexistente/improvements'),
      { params: Promise.resolve({ id: 'inexistente' }) }
    );
    expect(missing.status).toBe(404);
  });
});
