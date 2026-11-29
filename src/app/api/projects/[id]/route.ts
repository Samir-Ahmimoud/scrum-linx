import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { handleApiError } from '@/lib/api/http';
import {
  deleteProject,
  getLatestGrillSession,
  getProjectById,
  getWipSummary,
  listEpics,
  listProjectDocuments,
  listTasks,
  listUserStories,
  updateProject,
} from '@/lib/db/repositories';

type RouteContext = {
  params: Promise<{ id: string }>;
};

const UpdateProjectSchema = z.object({
  name: z.string().trim().min(2).max(120).optional(),
  description: z.string().trim().min(1).max(50000).optional(),
  contextTag: z
    .enum(['empresa', 'personal', 'fin_de_semana', 'flexible'])
    .optional(),
  priority: z.enum(['low', 'medium', 'high', 'critical']).optional(),
  wipLimit: z.number().int().min(1).max(25).optional(),
  status: z.enum(['draft', 'active', 'paused', 'archived']).optional(),
  sprintGoal: z.string().nullable().optional(),
});

export async function GET(
  _request: NextRequest,
  context: RouteContext
): Promise<NextResponse> {
  try {
    const { id } = await context.params;
    const project = getProjectById(id);
    if (!project) {
      return NextResponse.json(
        { error: 'Proyecto no encontrado.', code: 'NOT_FOUND' },
        { status: 404 }
      );
    }

    const documents = listProjectDocuments(id);
    const epics = listEpics(id);
    const userStories = listUserStories(id);
    const tasks = listTasks({ projectId: id });
    const latestGrillSession = getLatestGrillSession(id);
    const wipSummary = getWipSummary(id);

    return NextResponse.json({
      project,
      documents,
      epics,
      userStories,
      tasks,
      latestGrillSession,
      wipSummary,
    });
  } catch (error) {
    return handleApiError(error);
  }
}

export async function PATCH(
  request: NextRequest,
  context: RouteContext
): Promise<NextResponse> {
  try {
    const { id } = await context.params;
    const body = await request.json();
    const parsed = UpdateProjectSchema.parse(body);

    const updated = updateProject(id, parsed);
    if (!updated) {
      return NextResponse.json(
        { error: 'Proyecto no encontrado.', code: 'NOT_FOUND' },
        { status: 404 }
      );
    }

    return NextResponse.json({ project: getProjectById(id) });
  } catch (error) {
    return handleApiError(error);
  }
}

export async function DELETE(
  _request: NextRequest,
  context: RouteContext
): Promise<NextResponse> {
  try {
    const { id } = await context.params;
    const deleted = deleteProject(id);
    if (!deleted) {
      return NextResponse.json(
        { error: 'Proyecto no encontrado.', code: 'NOT_FOUND' },
        { status: 404 }
      );
    }
    return NextResponse.json({ deleted: true, id });
  } catch (error) {
    return handleApiError(error);
  }
}
