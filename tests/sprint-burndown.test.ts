import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { closeDb, getDb, resetDbForTests } from '@/lib/db';
import {
  createProject,
  createTask,
  hardDeleteTask,
  updateTaskWithReorder,
} from '@/lib/db/repositories';
import { activateSprint, closeSprint, createSprint } from '@/lib/db/sprints';

function project() {
  return createProject({
    name: 'Proyecto burndown',
    description: 'Prueba',
    contextTag: 'empresa',
    status: 'active',
  });
}
function task(projectId: string, title: string, storyPoints: number) {
  return createTask({
    projectId,
    title,
    status: 'todo',
    storyPoints,
    estimatedHours: 1,
  });
}
function countEvents(sprintId: string): number {
  const row = getDb()
    .prepare('SELECT COUNT(*) AS count FROM sprint_task_events WHERE sprint_id = ?')
    .get(sprintId) as { count?: number } | undefined;
  return Number(row?.count ?? 0);
}
describe('burndown con historial real', () => {
  beforeEach(() => resetDbForTests(':memory:'));
  afterEach(() => closeDb());
  it('registra done y reapertura sin duplicar y refleja SP pendientes', () => {
    const p = project();
    const a = task(p.id, 'Tarea A', 3);
    const b = task(p.id, 'Tarea B', 5);
    const sprint = createSprint({
      name: 'Sprint eventos',
      goal: 'Historial real',
      startDate: '2026-12-01',
      endDate: '2026-12-05',
      taskIds: [a.id, b.id],
    });
    activateSprint(sprint.id);
    updateTaskWithReorder(a.id, { status: 'done' });
    updateTaskWithReorder(a.id, { status: 'done' });
    updateTaskWithReorder(a.id, { status: 'in_progress' });
    expect(countEvents(sprint.id)).toBe(2);
    const report = closeSprint(sprint.id).sprint.report;
    expect(report?.metrics.burndown).toMatchObject({ state: 'known', value: 8 });
    expect(report?.metrics.burndownSeries.at(-1)).toMatchObject({
      pendingStoryPoints: 8,
      completedStoryPoints: 0,
      events: 2,
    });
  });
  it('marca desconocido un sprint sin snapshot de activación', () => {
    const p = project();
    const a = task(p.id, 'Tarea legada', 3);
    const sprint = createSprint({
      name: 'Sprint legado',
      goal: 'Sin baseline',
      startDate: '2026-12-01',
      endDate: '2026-12-05',
      taskIds: [a.id],
    });
    activateSprint(sprint.id);
    getDb()
      .prepare('UPDATE sprints SET burndown_baseline_json = NULL WHERE id = ?')
      .run(sprint.id);
    const report = closeSprint(sprint.id).sprint.report;
    expect(report?.metrics.burndown).toMatchObject({
      state: 'unknown',
      value: null,
    });
    expect(report?.metrics.burndownSeries).toEqual([]);
  });
  it('preserva eventos y snapshots aunque la tarea desaparezca', () => {
    const p = project();
    const a = task(p.id, 'Tarea borrada', 3);
    const sprint = createSprint({
      name: 'Sprint borrado',
      goal: 'Preservar eventos',
      startDate: '2026-12-01',
      endDate: '2026-12-05',
      taskIds: [a.id],
    });
    activateSprint(sprint.id);
    updateTaskWithReorder(a.id, { status: 'done' });
    hardDeleteTask(a.id);
    const report = closeSprint(sprint.id).sprint.report;
    expect(countEvents(sprint.id)).toBe(1);
    expect(report?.metrics.burndown).toMatchObject({
      state: 'unknown',
      value: null,
    });
    expect(report?.metrics.velocity.state).toBe('unknown');
  });
  it('marca desconocido el burndown si la tarea movida se borra al cierre', () => {
    const p = project();
    const a = task(p.id, 'Tarea movida', 3);
    const b = task(p.id, 'Tarea estable', 2);
    const sprint = createSprint({
      name: 'Sprint movido',
      goal: 'Estado al cierre',
      startDate: '2026-12-01',
      endDate: '2026-12-05',
      taskIds: [a.id, b.id],
    });
    activateSprint(sprint.id);
    updateTaskWithReorder(a.id, { status: 'in_progress' });
    hardDeleteTask(a.id);
    const report = closeSprint(sprint.id).sprint.report;
    expect(countEvents(sprint.id)).toBe(1);
    expect(report?.metrics.burndown).toMatchObject({
      state: 'unknown',
      value: null,
    });
    expect(
      report?.metrics.burndownSeries.every((point) => point.state === 'unknown')
    ).toBe(true);
    expect(
      report?.metrics.burndownSeries.every(
        (point) => point.pendingStoryPoints === null
      )
    ).toBe(true);
    expect(report?.metrics.velocity.state).toBe('unknown');
  });
});
