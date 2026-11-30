import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { NextRequest } from 'next/server';
import {
  DELETE as deleteProjectRoute,
  PATCH as patchProjectRoute,
} from '@/app/api/projects/[id]/route';
import { PATCH as patchScheduleRoute } from '@/app/api/schedule/[id]/route';
import { POST as cutScheduleRoute } from '@/app/api/schedule/cut/route';
import { POST as commitBacklogRoute } from '@/app/api/projects/[id]/grill/commit/route';
import { closeDb, resetDbForTests } from '@/lib/db';
import {
  addProjectDocument,
  createProject,
  createScheduleBlock,
  getProjectById,
  listProjectDocuments,
  listScheduleBlocks,
  listTasks,
  listUserStories,
} from '@/lib/db/repositories';

function jsonRequest(
  url: string,
  method: 'PATCH' | 'DELETE' | 'POST',
  body?: unknown
): NextRequest {
  return new NextRequest(url, {
    method,
    ...(body === undefined
      ? {}
      : {
          body: JSON.stringify(body),
          headers: { 'content-type': 'application/json' },
        }),
  });
}

function ctx(id: string): { params: Promise<{ id: string }> } {
  return { params: Promise.resolve({ id }) };
}

describe('API routes: schedule PATCH & project DELETE confirmation', () => {
  beforeEach(() => {
    resetDbForTests(':memory:');
  });

  afterEach(() => {
    closeDb();
  });

  it('PATCH /api/schedule/[id] edits a block in place and returns the calendar', async () => {
    const created = createScheduleBlock({
      dayOfWeek: 4,
      startTime: '08:00',
      endTime: '09:00',
      blockType: 'flexible',
      label: 'Editable',
    });

    const res = await patchScheduleRoute(
      jsonRequest(`http://localhost/api/schedule/${created.id}`, 'PATCH', {
        label: 'Editado',
        endTime: '10:00',
        isProtected: true,
      }),
      ctx(created.id)
    );
    const data = (await res.json()) as {
      block: { id: string; label: string; endTime: string; isProtected: boolean };
      blocks: unknown[];
      capacitySummary: { weeklyProtectedHours: number };
    };

    expect(res.status).toBe(200);
    expect(data.block.id).toBe(created.id);
    expect(data.block.label).toBe('Editado');
    expect(data.block.endTime).toBe('10:00');
    expect(data.block.isProtected).toBe(true);
    expect(data.blocks.length).toBe(listScheduleBlocks().length);
    expect(data.capacitySummary.weeklyProtectedHours).toBeGreaterThan(0);
  });

  it('PATCH /api/schedule/[id] returns 409 on protected overlap and 400 on invalid intervals', async () => {
    const created = createScheduleBlock({
      dayOfWeek: 1,
      startTime: '10:00',
      endTime: '11:00',
      blockType: 'flexible',
      label: 'Franja libre',
    });
    const snapshot = listScheduleBlocks()
      .map((b) => `${b.id}:${b.startTime}-${b.endTime}:${b.updatedAt}`)
      .sort();

    const conflict = await patchScheduleRoute(
      jsonRequest(`http://localhost/api/schedule/${created.id}`, 'PATCH', {
        startTime: '13:30',
        endTime: '15:30',
      }),
      ctx(created.id)
    );
    expect(conflict.status).toBe(409);
    expect(await conflict.json()).toMatchObject({
      code: 'PROTECTED_BLOCK_OVERLAP',
    });

    const invalidInterval = await patchScheduleRoute(
      jsonRequest(`http://localhost/api/schedule/${created.id}`, 'PATCH', {
        startTime: '11:00',
        endTime: '11:00',
      }),
      ctx(created.id)
    );
    expect(invalidInterval.status).toBe(400);
    expect(await invalidInterval.json()).toMatchObject({
      code: 'INVALID_SCHEDULE_INTERVAL',
    });

    const invalidStart = await patchScheduleRoute(
      jsonRequest(`http://localhost/api/schedule/${created.id}`, 'PATCH', {
        startTime: '24:00',
      }),
      ctx(created.id)
    );
    expect(invalidStart.status).toBe(400);

    const missing = await patchScheduleRoute(
      jsonRequest('http://localhost/api/schedule/sched-missing', 'PATCH', {
        label: 'x',
      }),
      ctx('sched-missing')
    );
    expect(missing.status).toBe(404);

    expect(
      listScheduleBlocks()
        .map((b) => `${b.id}:${b.startTime}-${b.endTime}:${b.updatedAt}`)
        .sort()
    ).toEqual(snapshot);
  });
  it('PATCH /api/schedule/[id] allows metadata edits on a block that already overlaps a protected block', async () => {
    const created = createScheduleBlock({
      dayOfWeek: 3,
      startTime: '22:30',
      endTime: '06:30',
      blockType: 'flexible',
      label: 'Bloque nocturno',
    });

    const res = await patchScheduleRoute(
      jsonRequest(`http://localhost/api/schedule/${created.id}`, 'PATCH', {
        label: 'Nocturno renombrado',
        blockType: 'personal',
        isProtected: true,
      }),
      ctx(created.id)
    );
    const data = (await res.json()) as {
      block: {
        id: string;
        label: string;
        blockType: string;
        isProtected: boolean;
        startTime: string;
        endTime: string;
      };
    };

    expect(res.status).toBe(200);
    expect(data.block.id).toBe(created.id);
    expect(data.block.label).toBe('Nocturno renombrado');
    expect(data.block.blockType).toBe('personal');
    expect(data.block.isProtected).toBe(true);
    expect(data.block.startTime).toBe('22:30');
    expect(data.block.endTime).toBe('06:30');

    const moved = await patchScheduleRoute(
      jsonRequest(`http://localhost/api/schedule/${created.id}`, 'PATCH', {
        startTime: '22:00',
      }),
      ctx(created.id)
    );
    expect(moved.status).toBe(409);
    expect(await moved.json()).toMatchObject({
      code: 'PROTECTED_BLOCK_OVERLAP',
    });
  });
});

describe('API routes: POST /api/schedule/cut focused by blockId', () => {
  beforeEach(() => {
    resetDbForTests(':memory:');
  });

  afterEach(() => {
    closeDb();
  });

  function seedOvernightPair(): { targetId: string; twinId: string } {
    const target = createScheduleBlock({
      dayOfWeek: 2,
      startTime: '22:00',
      endTime: '06:00',
      blockType: 'sleep',
      label: 'Sueño A',
    });
    const twin = createScheduleBlock({
      dayOfWeek: 2,
      startTime: '23:00',
      endTime: '07:00',
      blockType: 'sleep',
      label: 'Sueño B',
    });
    return { targetId: target.id, twinId: twin.id };
  }

  it('cuts only the requested block and keeps the overlapping twin identical', async () => {
    const { targetId, twinId } = seedOvernightPair();
    const twinBefore = listScheduleBlocks().find((b) => b.id === twinId);

    const res = await cutScheduleRoute(
      jsonRequest('http://localhost/api/schedule/cut', 'POST', {
        days: [3],
        startTime: '00:00',
        endTime: '06:00',
        blockTypes: ['sleep'],
        blockId: targetId,
      })
    );
    const data = (await res.json()) as {
      affectedCount: number;
      blocks: { id: string; startTime: string; endTime: string }[];
    };

    expect(res.status).toBe(200);
    expect(data.affectedCount).toBe(1);
    expect(data.blocks.find((b) => b.id === targetId)?.endTime).toBe('24:00');
    expect(data.blocks.find((b) => b.id === twinId)).toEqual(twinBefore);
  });

});

describe('API routes: POST /api/schedule/cut sin filtro de bloque', () => {
  beforeEach(() => {
    resetDbForTests(':memory:');
  });

  afterEach(() => {
    closeDb();
  });

  function seedOvernightPair(): { targetId: string; twinId: string } {
    const target = createScheduleBlock({
      dayOfWeek: 2,
      startTime: '22:00',
      endTime: '06:00',
      blockType: 'sleep',
      label: 'Sueño A',
    });
    const twin = createScheduleBlock({
      dayOfWeek: 2,
      startTime: '23:00',
      endTime: '07:00',
      blockType: 'sleep',
      label: 'Sueño B',
    });
    return { targetId: target.id, twinId: twin.id };
  }

  it('keeps the unfiltered contract when blockId is absent', async () => {
    const { targetId, twinId } = seedOvernightPair();

    const res = await cutScheduleRoute(
      jsonRequest('http://localhost/api/schedule/cut', 'POST', {
        days: [3],
        startTime: '00:00',
        endTime: '06:00',
        blockTypes: ['sleep'],
      })
    );
    const data = (await res.json()) as {
      affectedCount: number;
      blocks: { id: string; endTime: string }[];
    };

    expect(res.status).toBe(200);
    expect(data.affectedCount).toBe(3);
    expect(data.blocks.find((b) => b.id === targetId)?.endTime).toBe('24:00');
    expect(data.blocks.find((b) => b.id === twinId)?.endTime).toBe('24:00');
    expect(data.blocks.find((b) => b.id === 'sched-sleep-d2')?.endTime).toBe(
      '24:00'
    );
  });

  it('leaves every block untouched for an unknown blockId and rejects an empty one', async () => {
    const { targetId, twinId } = seedOvernightPair();
    const snapshot = listScheduleBlocks()
      .map((b) => `${b.id}:${b.startTime}-${b.endTime}:${b.updatedAt}`)
      .sort();

    const unknown = await cutScheduleRoute(
      jsonRequest('http://localhost/api/schedule/cut', 'POST', {
        days: [3],
        startTime: '00:00',
        endTime: '06:00',
        blockTypes: ['sleep'],
        blockId: 'sched-missing',
      })
    );
    const data = (await unknown.json()) as { affectedCount: number };

    expect(unknown.status).toBe(200);
    expect(data.affectedCount).toBe(0);
    expect(
      listScheduleBlocks()
        .map((b) => `${b.id}:${b.startTime}-${b.endTime}:${b.updatedAt}`)
        .sort()
    ).toEqual(snapshot);
    expect(listScheduleBlocks().find((b) => b.id === targetId)?.endTime).toBe(
      '06:00'
    );
    expect(listScheduleBlocks().find((b) => b.id === twinId)?.endTime).toBe(
      '07:00'
    );

    const empty = await cutScheduleRoute(
      jsonRequest('http://localhost/api/schedule/cut', 'POST', {
        days: [3],
        startTime: '00:00',
        endTime: '06:00',
        blockId: '   ',
      })
    );
    expect(empty.status).toBe(400);
  });
});

describe('API routes: project DELETE requires exact confirmation', () => {
  beforeEach(() => {
    resetDbForTests(':memory:');
  });

  afterEach(() => {
    closeDb();
  });

  function seedProject(): { id: string; name: string } {
    const project = createProject({
      name: 'Proyecto Borrado Seguro',
      description: 'Validar confirmación explícita en DELETE.',
    });
    addProjectDocument({
      projectId: project.id,
      filename: 'nota.md',
      mimeType: 'text/markdown',
      sizeBytes: 10,
      extractedText: 'nota',
    });
    return { id: project.id, name: project.name };
  }

  it('rejects missing or wrong confirmation without mutating the project', async () => {
    const project = seedProject();

    const noBody = await deleteProjectRoute(
      jsonRequest(`http://localhost/api/projects/${project.id}`, 'DELETE'),
      ctx(project.id)
    );
    expect(noBody.status).toBe(400);
    expect(await noBody.json()).toMatchObject({ code: 'CONFIRMATION_REQUIRED' });

    const notConfirmed = await deleteProjectRoute(
      jsonRequest(`http://localhost/api/projects/${project.id}`, 'DELETE', {
        confirmed: false,
        confirmName: project.name,
      }),
      ctx(project.id)
    );
    expect(notConfirmed.status).toBe(400);

    const wrongName = await deleteProjectRoute(
      jsonRequest(`http://localhost/api/projects/${project.id}`, 'DELETE', {
        confirmed: true,
        confirmName: 'proyecto borrado seguro',
      }),
      ctx(project.id)
    );
    expect(wrongName.status).toBe(409);
    expect(await wrongName.json()).toMatchObject({
      code: 'CONFIRMATION_MISMATCH',
    });

    expect(getProjectById(project.id)?.name).toBe(project.name);
    expect(listProjectDocuments(project.id)).toHaveLength(1);
  });

  it('deletes with exact confirmation, cascades and keeps PATCH contract unchanged', async () => {
    const project = seedProject();

    const patched = await patchProjectRoute(
      jsonRequest(`http://localhost/api/projects/${project.id}`, 'PATCH', {
        status: 'archived',
      }),
      ctx(project.id)
    );
    expect(patched.status).toBe(200);
    expect(getProjectById(project.id)?.status).toBe('archived');

    const missing = await deleteProjectRoute(
      jsonRequest('http://localhost/api/projects/proj-missing', 'DELETE', {
        confirmed: true,
        confirmName: 'Proyecto Borrado Seguro',
      }),
      ctx('proj-missing')
    );
    expect(missing.status).toBe(404);

    const ok = await deleteProjectRoute(
      jsonRequest(`http://localhost/api/projects/${project.id}`, 'DELETE', {
        confirmed: true,
        confirmName: project.name,
      }),
      ctx(project.id)
    );
    expect(ok.status).toBe(200);
    expect(await ok.json()).toEqual({ deleted: true, id: project.id });
    expect(getProjectById(project.id)).toBeNull();
    expect(listProjectDocuments(project.id)).toHaveLength(0);
  });
});

describe('API routes: POST /api/projects/[id]/grill/commit con tasks opcionales', () => {
  beforeEach(() => {
    resetDbForTests(':memory:');
  });

  afterEach(() => {
    closeDb();
  });

  function draftWithTasks(tasks: unknown[]): unknown {
    return {
      sprintGoal: 'Entregar historias con tasks opcionales.',
      epics: [
        {
          tempId: 'ep-1',
          title: 'Épica con tasks opcionales',
          description: 'Validar commit de historias sin tasks.',
          color: '#FFDE59',
          userStories: [
            {
              tempId: 'us-1',
              title: 'Historia con tasks opcionales',
              description: 'Persistir historia aunque no tenga tasks.',
              acceptanceCriteria: ['La historia se persiste'],
              storyPoints: 3,
              priority: 'high',
              tasks,
            },
          ],
        },
      ],
    };
  }

  it('persists a story with tasks: [] and creates no tasks', async () => {
    const project = createProject({
      name: 'Commit Tasks Opcionales',
      description: 'Historia sin tasks debe persistirse.',
    });

    const res = await commitBacklogRoute(
      jsonRequest(
        `http://localhost/api/projects/${project.id}/grill/commit`,
        'POST',
        { draft: draftWithTasks([]) }
      ),
      ctx(project.id)
    );
    const data = (await res.json()) as {
      project: { storyCount: number; taskCount: number };
      userStories: { title: string }[];
      tasks: unknown[];
    };

    expect(res.status).toBe(201);
    expect(data.project.storyCount).toBe(1);
    expect(data.project.taskCount).toBe(0);
    expect(data.userStories).toHaveLength(1);
    expect(data.tasks).toHaveLength(0);
    expect(listUserStories(project.id)).toHaveLength(1);
    expect(listTasks({ projectId: project.id })).toHaveLength(0);
  });

  it('persists a story with one valid task', async () => {
    const project = createProject({
      name: 'Commit Con Task',
      description: 'Historia con una task válida debe persistirse.',
    });

    const res = await commitBacklogRoute(
      jsonRequest(
        `http://localhost/api/projects/${project.id}/grill/commit`,
        'POST',
        {
          draft: draftWithTasks([
            {
              tempId: 't-1',
              title: 'Task válida',
              description: 'Detalle',
              priority: 'medium',
              storyPoints: 2,
              estimatedHours: 1,
            },
          ]),
        }
      ),
      ctx(project.id)
    );
    const data = (await res.json()) as {
      project: { taskCount: number };
      tasks: { title: string }[];
    };

    expect(res.status).toBe(201);
    expect(data.project.taskCount).toBe(1);
    expect(data.tasks.map((t) => t.title)).toEqual(['Task válida']);
    expect(listTasks({ projectId: project.id })).toHaveLength(1);
  });

  it('rejects an invalid task without persisting the backlog', async () => {
    const project = createProject({
      name: 'Commit Task Inválida',
      description: 'Story Points inválidos deben rechazarse.',
    });

    const res = await commitBacklogRoute(
      jsonRequest(
        `http://localhost/api/projects/${project.id}/grill/commit`,
        'POST',
        {
          draft: draftWithTasks([
            {
              tempId: 't-1',
              title: 'Task inválida',
              description: 'Story Points 0 no es válido.',
              priority: 'medium',
              storyPoints: 0,
            },
          ]),
        }
      ),
      ctx(project.id)
    );
    const data = (await res.json()) as { code: string };

    expect(res.status).toBe(400);
    expect(data.code).toBe('VALIDATION_ERROR');
    expect(listUserStories(project.id)).toHaveLength(0);
    expect(listTasks({ projectId: project.id })).toHaveLength(0);
  });
});
