import { NextRequest, NextResponse } from 'next/server';
import { handleApiError } from '@/lib/api/http';
import { softDeleteUserStory } from '@/lib/db/repositories';

type RouteContext = {
  params: Promise<{ id: string }>;
};

export async function DELETE(
  _request: NextRequest,
  context: RouteContext
): Promise<NextResponse> {
  try {
    const { id } = await context.params;
    const deleted = softDeleteUserStory(id);
    if (!deleted) {
      return NextResponse.json(
        { error: 'Historia de usuario no encontrada.', code: 'NOT_FOUND' },
        { status: 404 }
      );
    }

    return NextResponse.json({ deleted: true, soft: true, id });
  } catch (error) {
    return handleApiError(error);
  }
}
