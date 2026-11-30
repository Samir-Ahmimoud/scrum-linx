import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { handleApiError } from '@/lib/api/http';
import { SprintError, createSprint, listSprints } from '@/lib/db/sprints';

const DateSchema = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, 'Formato YYYY-MM-DD requerido.');

const CreateSprintSchema = z.object({
  name: z.string().trim().min(2).max(120),
  goal: z.string().trim().min(2).max(500),
  startDate: DateSchema,
  endDate: DateSchema,
  taskIds: z.array(z.string().min(1)).optional().default([]),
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

export async function GET(): Promise<NextResponse> {
  try {
    return NextResponse.json({ sprints: listSprints() });
  } catch (error) {
    return sprintErrorResponse(error) ?? handleApiError(error);
  }
}

export async function POST(request: NextRequest): Promise<NextResponse> {
  try {
    const body = await request.json();
    const parsed = CreateSprintSchema.parse(body);
    const sprint = createSprint(parsed);
    return NextResponse.json({ sprint }, { status: 201 });
  } catch (error) {
    return sprintErrorResponse(error) ?? handleApiError(error);
  }
}
