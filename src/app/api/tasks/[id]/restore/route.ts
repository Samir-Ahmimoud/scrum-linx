import { NextRequest, NextResponse } from 'next/server';
import { handleApiError } from '@/lib/api/http';
import { getWipSummary, restoreTask } from '@/lib/db/repositories';

type RouteContext = {
  params: Promise<{ id: string }>;
};

export async function POST(
  _request: NextRequest,
  context: RouteContext
): Promise<NextResponse> {
  try {
    const { id } = await context.params;
    const restored = restoreTask(id);
    if (!restored) {
      return NextResponse.json(
        {
          error: 'Tarea eliminada no encontrada en la papelera.',
          code: 'NOT_FOUND',
        },
        { status: 404 }
      );
    }

    const wipSummary = getWipSummary(restored.task.projectId);
    return NextResponse.json({
      task: restored.task,
      restoredToTodo: restored.restoredToTodo,
      wipSummary,
    });
  } catch (error) {
    return handleApiError(error);
  }
}
