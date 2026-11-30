import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { handleApiError } from '@/lib/api/http';
import { SprintError, getSprintById, updateSprint } from '@/lib/db/sprints';

type RouteContext = {
  params: Promise<{ id: string }>;
};

const DateSchema = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, 'Formato YYYY-MM-DD requerido.');

const UpdateSprintSchema = z.object({
  name: z.string().trim().min(2).max(120).optional(),
  goal: z.string().trim().min(2).max(500).optional(),
  startDate: DateSchema.optional(),
  endDate: DateSchema.optional(),
  taskIds: z.array(z.string().min(1)).optional(),
});

function sprintErrorResponse(error: unknown): NextResponse | null {
  if (error instanceof SprintError) {
    return NextResponse.json(
      { error: error.message, code: error.code, ...(error.details ?? {}) },
      { status: error.statusCode }
    );
  }
  return null;
}

export async function GET(
  _request: NextRequest,
  context: RouteContext
): Promise<NextResponse> {
  try {
    const { id } = await context.params;
    const sprint = getSprintById(id);
    if (!sprint) {
      return NextResponse.json(
        { error: 'Sprint no encontrado.', code: 'NOT_FOUND' },
        { status: 404 }
      );
    }
    return NextResponse.json({ sprint });
  } catch (error) {
    return sprintErrorResponse(error) ?? handleApiError(error);
  }
}

export async function PATCH(
  request: NextRequest,
  context: RouteContext
): Promise<NextResponse> {
  try {
    const { id } = await context.params;
    const body = await request.json();
    const parsed = UpdateSprintSchema.parse(body);
    const sprint = updateSprint(id, parsed);
    return NextResponse.json({ sprint });
  } catch (error) {
    return sprintErrorResponse(error) ?? handleApiError(error);
  }
}
