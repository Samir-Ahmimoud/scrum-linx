import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { closeDb, resetDbForTests } from '@/lib/db';
import {
  createDailyCheckin,
  createProject,
  createTask,
} from '@/lib/db/repositories';
import { activateSprint, closeSprint, createSprint } from '@/lib/db/sprints';
import {
  clampTimeboxSeconds,
  createTimeboxState,
  elapsedSecondsAt,
  pauseTimebox,
  resetTimebox,
  startTimebox,
} from '@/lib/ui/timebox-clock';

function daily(
  projectId: string,
  dateIso: string,
  measured?: boolean | null,
  timeboxSeconds?: number
) {
  return createDailyCheckin({
    projectId,
    dateIso,
    didYesterday: 'Ayer',
    doingToday: 'Hoy',
    blockers: '',
    energyLevel: 3,
    timeboxSeconds: timeboxSeconds ?? (measured ? 300 : 0),
    timeboxMeasured: measured,
    smSummary: 'Resumen',
    proposedActions: [],
    source: 'fallback',
  });
}

function setup(name: string) {
  const project = createProject({
    name,
    description: 'Prueba',
    contextTag: 'empresa',
    status: 'active',
  });
  const task = createTask({
    projectId: project.id,
    title: 'Tarea',
    status: 'todo',
    storyPoints: 1,
    estimatedHours: 1,
  });
  const sprint = createSprint({
    name: `${name} sprint`,
    goal: 'Medir timebox',
    startDate: '2026-12-01',
    endDate: '2026-12-05',
    taskIds: [task.id],
  });
  const activated = activateSprint(sprint.id);
  return {
    project,
    sprint,
    day: (activated.activatedAt ?? '').slice(0, 10),
  };
}

describe('timebox medido en dailies nuevas', () => {
  beforeEach(() => resetDbForTests(':memory:'));
  afterEach(() => closeDb());

  it('reporta porcentaje con numerador y denominador', () => {
    const { project, sprint, day } = setup('Proyecto timebox');
    daily(project.id, day, true, 300);
    daily(project.id, day, true, 1200);
    daily(project.id, day, false);
    const legacy = daily(project.id, day, undefined);
    const report = closeSprint(sprint.id).sprint.report;
    expect(report?.metrics.timebox).toMatchObject({
      state: 'known',
      value: 50,
      numerator: 1,
      denominator: 2,
    });
    expect(report?.metrics.timebox.note).toContain('medición en falso');
    expect(report?.metrics.timebox.note).toContain('sin marca de medición');
    expect(
      report?.dailySnapshot.checkins.find((c) => c.checkinId === legacy.id)
        ?.timeboxMeasured
    ).toBeNull();
  });

  it('deja desconocido cuando ningún daily declara medición', () => {
    const { project, sprint, day } = setup('Proyecto sin medición');
    daily(project.id, day, undefined);
    const report = closeSprint(sprint.id).sprint.report;
    expect(report?.metrics.timebox).toMatchObject({
      state: 'unknown',
      value: null,
      numerator: 0,
      denominator: 0,
    });
  });
});

describe('cronómetro timebox por timestamps', () => {
  it('mide tiempo real aunque el navegador suspenda los ticks', () => {
    const started = startTimebox(createTimeboxState(), 1_000);
    expect(elapsedSecondsAt(started, 1_000)).toBe(0);
    expect(elapsedSecondsAt(started, 1_000 + 16 * 60_000)).toBe(960);
  });

  it('excluye el tiempo en pausa del acumulado', () => {
    const started = startTimebox(createTimeboxState(), 1_000);
    const paused = pauseTimebox(started, 61_000);
    expect(paused.running).toBe(false);
    expect(elapsedSecondsAt(paused, 61_000)).toBe(60);
    expect(elapsedSecondsAt(paused, 61_000 + 30 * 60_000)).toBe(60);
  });

  it('acumula al reanudar sin perder lo medido antes', () => {
    const started = startTimebox(createTimeboxState(), 1_000);
    const paused = pauseTimebox(started, 61_000);
    const resumed = startTimebox(paused, 200_000);
    expect(resumed.started).toBe(true);
    expect(elapsedSecondsAt(resumed, 230_000)).toBe(90);
  });

  it('envío inmediato registra 0 s medido y reset vuelve a sin inicio', () => {
    const started = startTimebox(createTimeboxState(), 5_000);
    expect(elapsedSecondsAt(started, 5_000)).toBe(0);
    expect(started.started).toBe(true);
    const reset = resetTimebox();
    expect(reset).toMatchObject({ started: false, running: false });
    expect(elapsedSecondsAt(reset, 999_999)).toBe(0);
  });

  it('limita el valor enviado a los límites de la API', () => {
    expect(clampTimeboxSeconds(12_345)).toBe(3600);
    expect(clampTimeboxSeconds(-5)).toBe(0);
    expect(clampTimeboxSeconds(Number.NaN)).toBe(0);
    expect(clampTimeboxSeconds(899.9)).toBe(899);
  });
});
