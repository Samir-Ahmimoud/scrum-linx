import { NextRequest, NextResponse } from 'next/server';
import { handleApiError } from '@/lib/api/http';
import { SprintError, getSprintReport } from '@/lib/db/sprints';

type RouteContext = {
  params: Promise<{ id: string }>;
};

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
    const report = getSprintReport(id);
    if (!report) {
      return NextResponse.json(
        { error: 'Sprint no encontrado.', code: 'NOT_FOUND' },
        { status: 404 }
      );
    }
    return NextResponse.json({ report });
  } catch (error) {
    return sprintErrorResponse(error) ?? handleApiError(error);
  }
}
