import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { handleApiError } from '@/lib/api/http';
import { SprintError, activateSprint } from '@/lib/db/sprints';

type RouteContext = {
  params: Promise<{ id: string }>;
};

const ActivateSprintSchema = z.object({});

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
    ActivateSprintSchema.parse(body ?? {});
    const sprint = activateSprint(id);

    return NextResponse.json({
      sprint,
      capacitySnapshot: sprint.capacitySnapshot,
      commitment: sprint.commitment,
      overCapacity: sprint.commitment?.overCapacity ?? null,
    });
  } catch (error) {
    return sprintErrorResponse(error) ?? handleApiError(error);
  }
}
