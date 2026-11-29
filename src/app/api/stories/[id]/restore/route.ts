import { NextRequest, NextResponse } from 'next/server';
import { handleApiError } from '@/lib/api/http';
import { getWipSummary, restoreUserStory } from '@/lib/db/repositories';

type RouteContext = {
  params: Promise<{ id: string }>;
};

export async function POST(
  _request: NextRequest,
  context: RouteContext
): Promise<NextResponse> {
  try {
    const { id } = await context.params;
    const restored = restoreUserStory(id);
    if (!restored) {
      return NextResponse.json(
        {
          error: 'Historia eliminada no encontrada en la papelera.',
          code: 'NOT_FOUND',
        },
        { status: 404 }
      );
    }

    const wipSummary = getWipSummary(restored.userStory.projectId);
    return NextResponse.json({
      ...restored,
      wipSummary,
    });
  } catch (error) {
    return handleApiError(error);
  }
}
