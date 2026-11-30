import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { NextRequest } from 'next/server';
import {
  DELETE as deleteProjectRoute,
  PATCH as patchProjectRoute,
} from '@/app/api/projects/[id]/route';
import { PATCH as patchScheduleRoute } from '@/app/api/schedule/[id]/route';
import { closeDb, resetDbForTests } from '@/lib/db';
import {
  addProjectDocument,
  createProject,
  createScheduleBlock,
  getProjectById,
  listProjectDocuments,
  listScheduleBlocks,
} from '@/lib/db/repositories';

function jsonRequest(
  url: string,
  method: 'PATCH' | 'DELETE',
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
