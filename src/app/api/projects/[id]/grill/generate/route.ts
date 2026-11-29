import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { generateBacklogDraft, getMaxRoundsForMode } from '@/lib/ai/po-agent';
import { handleApiError } from '@/lib/api/http';
import {
  createGrillSession,
  getGrillSessionById,
  getLatestGrillSession,
  getProjectById,
  getSettings,
  listProjectDocuments,
  updateGrillSession,
} from '@/lib/db/repositories';

type RouteContext = {
  params: Promise<{ id: string }>;
};

const GenerateBacklogSchema = z.object({
  sessionId: z.string().min(1).optional(),
  useFallback: z.boolean().optional().default(false),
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

    const rawBody = await request.json().catch(() => ({}));
    const { sessionId, useFallback } = GenerateBacklogSchema.parse(rawBody);

    let session = sessionId
      ? getGrillSessionById(sessionId)
      : getLatestGrillSession(id);

    if (sessionId && (!session || session.projectId !== id)) {
      return NextResponse.json(
        { error: 'Sesión Grill-Me no encontrada.', code: 'NOT_FOUND' },
        { status: 404 }
      );
    }

    if (!session) {
      session = createGrillSession({
        projectId: id,
        mode: 'fast',
        maxRounds: getMaxRoundsForMode('fast'),
      });
    }

    const { aiConfig } = getSettings();
    const documents = listProjectDocuments(id);

    const draft = await generateBacklogDraft({
      config: aiConfig,
      project,
      documents,
      session,
      useFallback,
    });

    const updatedSession = updateGrillSession(session.id, {
      status: 'ready',
      draftBacklog: draft,
    });

    return NextResponse.json({
      session: updatedSession ?? session,
      draft,
    });
  } catch (error) {
    return handleApiError(error);
  }
}
