import { NextRequest, NextResponse } from 'next/server';
import { handleApiError } from '@/lib/api/http';
import { getWipSummary, restoreEpic } from '@/lib/db/repositories';

type RouteContext = {
  params: Promise<{ id: string }>;
};

export async function POST(
  _request: NextRequest,
  context: RouteContext
): Promise<NextResponse> {
  try {
    const { id } = await context.params;
    const restored = restoreEpic(id);
    if (!restored) {
      return NextResponse.json(
        {
          error: 'Épica eliminada no encontrada en la papelera.',
          code: 'NOT_FOUND',
        },
        { status: 404 }
      );
    }

    const wipSummary = getWipSummary(restored.epic.projectId);
    return NextResponse.json({
      ...restored,
      wipSummary,
    });
  } catch (error) {
    return handleApiError(error);
  }
}
