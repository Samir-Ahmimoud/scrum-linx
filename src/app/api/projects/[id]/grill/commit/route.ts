import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { CommitBacklogDraftSchema } from '@/lib/ai/po-agent';
import { handleApiError } from '@/lib/api/http';
import { commitBacklogDraft, getProjectById } from '@/lib/db/repositories';

type RouteContext = {
  params: Promise<{ id: string }>;
};

const CommitBodySchema = z.object({
  sessionId: z.string().min(1).optional(),
  draft: CommitBacklogDraftSchema,
});

export async function POST(
  request: NextRequest,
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

    const body = await request.json();
    const { sessionId, draft } = CommitBodySchema.parse(body);

    const committed = commitBacklogDraft({
      projectId: id,
      sessionId,
      draft,
    });

    return NextResponse.json(committed, { status: 201 });
  } catch (error) {
    return handleApiError(error);
  }
}
