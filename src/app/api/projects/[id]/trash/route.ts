import { NextRequest, NextResponse } from 'next/server';
import { handleApiError } from '@/lib/api/http';
import { getProjectById, listProjectTrash } from '@/lib/db/repositories';

type RouteContext = {
  params: Promise<{ id: string }>;
};

export async function GET(
  _request: NextRequest,
  context: RouteContext
): Promise<NextResponse> {
  try {
    const { id } = await context.params;
    const project = getProjectById(id);
    if (!project) {
      return NextResponse.json(
        { error: 'Proyecto no encontrado.', code: 'NOT_FOUND' },
        { status: 404 }
      );
    }

    const trash = listProjectTrash(id);
    return NextResponse.json(trash);
  } catch (error) {
    return handleApiError(error);
  }
}
