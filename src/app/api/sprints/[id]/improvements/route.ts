import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { handleApiError } from '@/lib/api/http';
import {
  SprintError,
  applySprintImprovement,
  listSprintImprovements,
} from '@/lib/db/sprints';

type RouteContext = {
  params: Promise<{ id: string }>;
};

const ApplyImprovementSchema = z.object({
  proposalId: z.string().trim().min(1, 'Indica la propuesta.'),
  projectId: z.string().trim().min(1, 'Indica el proyecto.'),
  title: z
    .string()
    .trim()
    .min(3, 'El título necesita al menos 3 caracteres.')
    .max(160),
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
    return NextResponse.json({ applications: listSprintImprovements(id) });
  } catch (error) {
    return sprintErrorResponse(error) ?? handleApiError(error);
  }
}

export async function POST(
  request: NextRequest,
  context: RouteContext
): Promise<NextResponse> {
  try {
    const { id } = await context.params;
    const body = await request.json();
    const parsed = ApplyImprovementSchema.parse(body);
    const result = applySprintImprovement(id, parsed);
    return NextResponse.json(result, { status: result.created ? 201 : 200 });
  } catch (error) {
    return sprintErrorResponse(error) ?? handleApiError(error);
  }
}
