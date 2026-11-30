import { afterAll, afterEach, beforeEach, describe, expect, it } from 'vitest';
import { NextRequest } from 'next/server';
import {
  GET as getSprintsRoute,
  POST as postSprintRoute,
} from '@/app/api/sprints/route';
import { GET as getSprintRoute } from '@/app/api/sprints/[id]/route';
import { POST as activateSprintRoute } from '@/app/api/sprints/[id]/activate/route';
import { closeDb, resetDbForTests } from '@/lib/db';
import {
  createProject,
  createScheduleBlock,
  createTask,
  deleteProject,
  getTaskById,
  hardDeleteTask,
  softDeleteTask,
  updateTaskWithReorder,
} from '@/lib/db/repositories';
import {
  SprintError,
  activateSprint,
  closeSprint,
  createSprint,
  getSprintById,
  listSprints,
  updateSprint,
} from '@/lib/db/sprints';
import type { ProjectContextTag, ProjectStatus, TaskStatus } from '@/types/scrum';

const originalDatabasePath = process.env.DATABASE_PATH;

function makeProject(
  contextTag: ProjectContextTag = 'empresa',
  status: ProjectStatus = 'active'
) {
  return createProject({
    name: `Proyecto ${contextTag} ${status}`,
    description: 'Proyecto de prueba',
    contextTag,
    status,
  });
}

function makeTask(
  projectId: string,
  title: string,
  hours: number,
  status: TaskStatus = 'todo'
) {
  return createTask({
    projectId,
    title,
    status,
    storyPoints: 3,
    estimatedHours: hours,
  });
}

function expectSprintError(
  fn: () => unknown,
  code: string,
  statusCode: number
): void {
  try {
    fn();
  } catch (error) {
    expect(error).toBeInstanceOf(SprintError);
    const sprintError = error as SprintError;
    expect(sprintError.code).toBe(code);
    expect(sprintError.statusCode).toBe(statusCode);
    return;
  }
  throw new Error(`Se esperaba SprintError ${code}`);
}

describe('sprints: creación y validación', () => {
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

  it('crea un borrador sin duplicar taskIds', () => {
    const project = makeProject();
    const task = makeTask(project.id, 'Tarea A', 2);

    const sprint = createSprint({
      name: 'Sprint 1',
      goal: 'Entregar la primera etapa',
      startDate: '2026-12-01',
      endDate: '2026-12-14',
      taskIds: [task.id, task.id, '  '],
    });

    expect(sprint.status).toBe('draft');
    expect(sprint.tasks).toHaveLength(1);
    expect(sprint.tasks[0].taskId).toBe(task.id);
    expect(sprint.capacitySnapshot).toBeNull();
    expect(sprint.commitment).toBeNull();
    expect(listSprints()).toHaveLength(1);
  });

  it('rechaza fechas inválidas, rangos invertidos y tareas inexistentes', () => {
    const project = makeProject();
    const task = makeTask(project.id, 'Tarea', 1);

    expectSprintError(
      () =>
        createSprint({
          name: 'Sprint inválido',
          goal: 'Objetivo',
          startDate: '2026-13-01',
          endDate: '2026-12-14',
          taskIds: [task.id],
        }),
      'INVALID_DATE',
      400
    );

    expectSprintError(
      () =>
        createSprint({
          name: 'Sprint invertido',
          goal: 'Objetivo',
          startDate: '2026-12-14',
          endDate: '2026-12-01',
          taskIds: [task.id],
        }),
      'INVALID_DATE_RANGE',
      400
    );

    expectSprintError(
      () =>
        createSprint({
          name: 'Sprint sin tarea',
          goal: 'Objetivo',
          startDate: '2026-12-01',
          endDate: '2026-12-14',
          taskIds: ['task_inexistente'],
        }),
      'TASK_NOT_FOUND',
      400
    );

    expect(listSprints()).toHaveLength(0);
  });

  it('solo permite editar un sprint en borrador', () => {
    const project = makeProject();
    const first = makeTask(project.id, 'Primera', 1);
    const second = makeTask(project.id, 'Segunda', 1);

    const sprint = createSprint({
      name: 'Sprint editable',
      goal: 'Objetivo',
      startDate: '2026-12-01',
      endDate: '2026-12-07',
      taskIds: [first.id],
    });

    const updated = updateSprint(sprint.id, {
      name: 'Sprint renombrado',
      taskIds: [second.id],
    });
    expect(updated.name).toBe('Sprint renombrado');
    expect(updated.tasks.map((task) => task.taskId)).toEqual([second.id]);

    activateSprint(sprint.id);
    expectSprintError(
      () => updateSprint(sprint.id, { name: 'Tarde' }),
      'SPRINT_NOT_DRAFT',
      409
    );
  });
});

describe('sprints: activación', () => {
  beforeEach(() => {
    resetDbForTests(':memory:');
  });

  afterEach(() => {
    closeDb();
  });

  it('activa un único sprint global con snapshot y compromiso semanal', () => {
    const project = makeProject('empresa');
    const first = makeTask(project.id, 'Primera', 2);
    const second = makeTask(project.id, 'Segunda', 3);

    const sprint = createSprint({
      name: 'Sprint activo',
      goal: 'Objetivo',
      startDate: '2026-12-01',
      endDate: '2026-12-14',
      taskIds: [first.id, second.id],
    });

    const activated = activateSprint(sprint.id);
    expect(activated.status).toBe('active');
    expect(activated.activatedAt).not.toBeNull();
    expect(activated.capacitySnapshot?.label).toBe('weekly');
    expect(activated.capacitySnapshot?.note).toContain('semanal');
    expect(activated.capacitySnapshot?.totalWeeklyAvailableHours).toBeGreaterThan(0);
    expect(activated.commitment?.totalEstimatedHours).toBe(5);
    expect(activated.commitment?.hoursByContext.empresa).toBe(5);
    expect(activated.commitment?.totalStoryPoints).toBe(6);
    expect(activated.commitment?.overCapacity).toBeNull();
    expect(activated.commitment?.weeklyReference.totalWeeklyAvailableHours).toBe(
      activated.capacitySnapshot?.totalWeeklyAvailableHours
    );
    expect(activated.commitment?.weeklyReference.sprintDays).toBe(14);
    expect(
      activated.commitment?.weeklyReference.periodCapacityHoursByContext.empresa
    ).toBe(80);
    expect(
      activated.commitment?.weeklyReference.periodCapacityHoursByContext.personal
    ).toBe(15);
    expect(
      activated.commitment?.weeklyReference.periodCapacityHoursByContext
        .fin_de_semana
    ).toBe(16);
    expect(activated.commitment?.weeklyReference.totalPeriodCapacityHours).toBe(
      111
    );
    expect(activated.commitment?.weeklyReference.exceedsWeeklyReference).toBe(
      false
    );
    expect(activated.commitment?.weeklyReference.note).toContain(
      'referencia semanal'
    );
    expect(activated.tasks.map((task) => task.statusAtActivation)).toEqual([
      'todo',
      'todo',
    ]);

    const other = createSprint({
      name: 'Sprint segundo',
      goal: 'Objetivo',
      startDate: '2026-12-15',
      endDate: '2026-12-21',
      taskIds: [first.id],
    });
    expectSprintError(
      () => activateSprint(other.id),
      'SPRINT_ALREADY_ACTIVE',
      409
    );
    expect(getSprintById(other.id)?.status).toBe('draft');
  });

  it('rechaza tareas completadas, borradas y proyectos archivados', () => {
    const project = makeProject('empresa');
    const done = makeTask(project.id, 'Hecha', 1, 'done');
    const sprintDone = createSprint({
      name: 'Sprint con hecha',
      goal: 'Objetivo',
      startDate: '2026-12-01',
      endDate: '2026-12-07',
      taskIds: [done.id],
    });
    expectSprintError(
      () => activateSprint(sprintDone.id),
      'TASK_COMPLETED',
      409
    );
    expect(getSprintById(sprintDone.id)?.status).toBe('draft');

    const deleted = makeTask(project.id, 'Borrada', 1);
    const sprintDeleted = createSprint({
      name: 'Sprint con borrada',
      goal: 'Objetivo',
      startDate: '2026-12-01',
      endDate: '2026-12-07',
      taskIds: [deleted.id],
    });
    softDeleteTask(deleted.id);
    expectSprintError(
      () => activateSprint(sprintDeleted.id),
      'TASK_DELETED',
      409
    );

    const archivedProject = makeProject('personal', 'archived');
    const archivedTask = makeTask(archivedProject.id, 'Archivada', 1);
    const sprintArchived = createSprint({
      name: 'Sprint archivado',
      goal: 'Objetivo',
      startDate: '2026-12-01',
      endDate: '2026-12-07',
      taskIds: [archivedTask.id],
    });
    expectSprintError(
      () => activateSprint(sprintArchived.id),
      'PROJECT_ARCHIVED',
      409
    );
  });

  it('no bloquea la activación y expone la comparación sólo como referencia semanal', () => {
    const project = makeProject('empresa');
    const big = makeTask(project.id, 'Tarea grande', 45);

    const sprint = createSprint({
      name: 'Sprint sobrecomprometido',
      goal: 'Objetivo',
      startDate: '2026-12-01',
      endDate: '2026-12-14',
      taskIds: [big.id],
    });

    const activated = activateSprint(sprint.id);
    expect(activated.status).toBe('active');
    expect(activated.activatedAt).not.toBeNull();
    expect(activated.commitment?.overCapacity).toBeNull();
    expect(activated.commitment?.overCapacityByContext.empresa).toBeNull();
    expect(activated.commitment?.hoursByContext.empresa).toBe(45);
    expect(activated.commitment?.weeklyReference.exceedsWeeklyReference).toBe(
      true
    );
    expect(
      activated.commitment?.weeklyReference.exceedsWeeklyReferenceByContext
        .empresa
    ).toBe(true);
    expect(activated.commitment?.weeklyReference.totalPeriodCapacityHours).toBe(
      111
    );
    expect(activated.commitment?.weeklyReference.note).toContain('solapan');
    expect(activated.commitment?.weeklyReference.note).toContain(
      'no se afirma sobrecapacidad del periodo'
    );
    expect(listSprints().filter((item) => item.status === 'active')).toHaveLength(
      1
    );
  });

  it('expone overCapacity desconocido como null en la respuesta JSON y en la persistencia', async () => {
    const project = makeProject('empresa');
    const task = makeTask(project.id, 'Tarea sin solapamiento conocido', 2);

    const sprint = createSprint({
      name: 'Sprint desconocido',
      goal: 'Objetivo',
      startDate: '2026-12-01',
      endDate: '2026-12-07',
      taskIds: [task.id],
    });

    const response = await activateSprintRoute(
      new NextRequest(
        `http://localhost/api/sprints/${sprint.id}/activate`,
        { method: 'POST' }
      ),
      { params: Promise.resolve({ id: sprint.id }) }
    );
    expect(response.status).toBe(200);
    const payload = (await response.json()) as {
      overCapacity: boolean | null;
      commitment: {
        overCapacity: boolean | null;
        overCapacityByContext: Record<ProjectContextTag, boolean | null>;
      };
    };
    expect(payload.overCapacity).toBeNull();
    expect(payload.commitment.overCapacity).toBeNull();
    expect(payload.commitment.overCapacityByContext.empresa).toBeNull();
    expect(payload.commitment.overCapacityByContext.personal).toBeNull();
    expect(payload.commitment.overCapacityByContext.fin_de_semana).toBeNull();
    expect(payload.commitment.overCapacityByContext.flexible).toBeNull();

    const persisted = getSprintById(sprint.id);
    expect(persisted?.commitment?.overCapacity).toBeNull();
    expect(persisted?.commitment?.overCapacityByContext.empresa).toBeNull();
    expect(persisted?.commitment?.overCapacityByContext.personal).toBeNull();
    expect(
      persisted?.commitment?.overCapacityByContext.flexible
    ).toBeNull();
  });

  it('cuenta solo el tramo del lunes en un periodo de un solo día', () => {
    createScheduleBlock({
      dayOfWeek: 0,
      startTime: '23:00',
      endTime: '02:00',
      blockType: 'flexible',
      label: 'Turno nocturno',
      isProtected: false,
    });
    const project = makeProject('empresa');
    const task = makeTask(project.id, 'Tarea nocturna', 1);

    const sprint = createSprint({
      name: 'Sprint de un día',
      goal: 'Objetivo',
      startDate: '2026-12-07',
      endDate: '2026-12-07',
      taskIds: [task.id],
    });
    const activated = activateSprint(sprint.id);
    expect(activated.commitment?.weeklyReference.sprintDays).toBe(1);
    expect(
      activated.commitment?.weeklyReference.periodCapacityHoursByContext.flexible
    ).toBe(1);
  });

  it('cuenta el tramo del domingo anterior al inicio del rango', () => {
    createScheduleBlock({
      dayOfWeek: 6,
      startTime: '23:00',
      endTime: '02:00',
      blockType: 'flexible',
      label: 'Turno dominical',
      isProtected: false,
    });
    const project = makeProject('empresa');
    const task = makeTask(project.id, 'Tarea nocturna', 1);

    const sprint = createSprint({
      name: 'Sprint de lunes',
      goal: 'Objetivo',
      startDate: '2026-12-07',
      endDate: '2026-12-07',
      taskIds: [task.id],
    });
    const activated = activateSprint(sprint.id);
    expect(
      activated.commitment?.weeklyReference.periodCapacityHoursByContext.flexible
    ).toBe(2);
  });

  it('reparte el tramo nocturno entre los dos días del rango', () => {
    createScheduleBlock({
      dayOfWeek: 0,
      startTime: '23:00',
      endTime: '02:00',
      blockType: 'flexible',
      label: 'Turno nocturno',
      isProtected: false,
    });
    const project = makeProject('empresa');
    const task = makeTask(project.id, 'Tarea nocturna', 1);

    const sprint = createSprint({
      name: 'Sprint de dos días',
      goal: 'Objetivo',
      startDate: '2026-12-07',
      endDate: '2026-12-08',
      taskIds: [task.id],
    });
    const activated = activateSprint(sprint.id);
    expect(activated.commitment?.weeklyReference.sprintDays).toBe(2);
    expect(
      activated.commitment?.weeklyReference.periodCapacityHoursByContext.flexible
    ).toBe(3);
  });
});

describe('sprints: cierre, rollover y snapshots', () => {
  beforeEach(() => {
    resetDbForTests(':memory:');
  });

  afterEach(() => {
    closeDb();
  });

  it('cierra guardando estados y crea rollover solo con pendientes', () => {
    const project = makeProject('empresa');
    const done = makeTask(project.id, 'Terminada', 2);
    const pending = makeTask(project.id, 'Pendiente', 3);

    const sprint = createSprint({
      name: 'Sprint cierre',
      goal: 'Cerrar con rollover',
      startDate: '2026-12-01',
      endDate: '2026-12-10',
      taskIds: [done.id, pending.id],
    });
    activateSprint(sprint.id);
    updateTaskWithReorder(done.id, { status: 'done' });
    const columnBefore = getTaskById(pending.id)?.columnId;

    const result = closeSprint(sprint.id, { rollover: true });
    expect(result.sprint.status).toBe('closed');
    expect(result.sprint.closedAt).not.toBeNull();
    expect(
      result.sprint.tasks.find((task) => task.taskId === done.id)?.statusAtClose
    ).toBe('done');
    expect(
      result.sprint.tasks.find((task) => task.taskId === pending.id)?.statusAtClose
    ).toBe('todo');

    expect(result.rolloverSprint?.status).toBe('draft');
    expect(result.rolloverSprint?.tasks.map((task) => task.taskId)).toEqual([
      pending.id,
    ]);
    expect(result.rolloverSprint?.startDate).toBe('2026-12-11');
    expect(result.rolloverSprint?.endDate).toBe('2026-12-20');
    expect(result.sprint.rolloverSprintId).toBe(result.rolloverSprint?.id);

    expect(getTaskById(pending.id)?.status).toBe('todo');
    expect(getTaskById(pending.id)?.columnId).toBe(columnBefore);
    expectSprintError(() => closeSprint(sprint.id), 'SPRINT_NOT_ACTIVE', 409);
  });

  it('conserva snapshots históricos al borrar tarea y proyecto', () => {
    const project = makeProject('empresa');
    const task = makeTask(project.id, 'Histórica', 4);

    const sprint = createSprint({
      name: 'Sprint histórico',
      goal: 'Preservar historia',
      startDate: '2026-12-01',
      endDate: '2026-12-07',
      taskIds: [task.id],
    });
    activateSprint(sprint.id);
    hardDeleteTask(task.id);

    const afterTaskDelete = getSprintById(sprint.id);
    expect(afterTaskDelete?.tasks).toHaveLength(1);
    expect(afterTaskDelete?.tasks[0].title).toBe('Histórica');
    expect(afterTaskDelete?.tasks[0].estimatedHours).toBe(4);

    deleteProject(project.id);
    const afterProjectDelete = getSprintById(sprint.id);
    expect(afterProjectDelete?.tasks[0].projectName).toBe(project.name);
    expect(afterProjectDelete?.commitment?.totalEstimatedHours).toBe(4);
  });

  it('expone el contrato HTTP con 201, 400, 404 y 409', async () => {
    const project = makeProject('empresa');
    const task = makeTask(project.id, 'Ruta', 1);
    const body = {
      name: 'Sprint HTTP',
      goal: 'Contrato',
      startDate: '2026-12-01',
      endDate: '2026-12-07',
      taskIds: [task.id],
    };

    const created = await postSprintRoute(
      new NextRequest('http://localhost/api/sprints', {
        method: 'POST',
        body: JSON.stringify(body),
        headers: { 'content-type': 'application/json' },
      })
    );
    expect(created.status).toBe(201);
    const createdData = (await created.json()) as { sprint: { id: string } };

    const invalid = await postSprintRoute(
      new NextRequest('http://localhost/api/sprints', {
        method: 'POST',
        body: JSON.stringify({ ...body, startDate: '01-12-2026' }),
        headers: { 'content-type': 'application/json' },
      })
    );
    expect(invalid.status).toBe(400);

    const listed = await getSprintsRoute();
    const listedData = (await listed.json()) as { sprints: unknown[] };
    expect(listedData.sprints).toHaveLength(1);

    const missing = await getSprintRoute(
      new NextRequest('http://localhost/api/sprints/inexistente'),
      { params: Promise.resolve({ id: 'inexistente' }) }
    );
    expect(missing.status).toBe(404);

    const activated = await activateSprintRoute(
      new NextRequest(
        `http://localhost/api/sprints/${createdData.sprint.id}/activate`,
        { method: 'POST' }
      ),
      { params: Promise.resolve({ id: createdData.sprint.id }) }
    );
    expect(activated.status).toBe(200);

    const reactivated = await activateSprintRoute(
      new NextRequest(
        `http://localhost/api/sprints/${createdData.sprint.id}/activate`,
        { method: 'POST' }
      ),
      { params: Promise.resolve({ id: createdData.sprint.id }) }
    );
    expect(reactivated.status).toBe(409);
  });
});
