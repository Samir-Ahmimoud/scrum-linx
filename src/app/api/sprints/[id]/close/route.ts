import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { handleApiError } from '@/lib/api/http';
import { SprintError, closeSprint } from '@/lib/db/sprints';

type RouteContext = {
  params: Promise<{ id: string }>;
};

const CloseSprintSchema = z.object({
  rollover: z.boolean().optional(),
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

export async function POST(
  request: NextRequest,
  context: RouteContext
): Promise<NextResponse> {
  try {
    const { id } = await context.params;
    const body = await request.json().catch(() => null);
    const parsed = CloseSprintSchema.parse(body ?? {});
    const result = closeSprint(id, parsed);

    return NextResponse.json({
      sprint: result.sprint,
      rolloverSprint: result.rolloverSprint,
    });
  } catch (error) {
    return sprintErrorResponse(error) ?? handleApiError(error);
  }
}
