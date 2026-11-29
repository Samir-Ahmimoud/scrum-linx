import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { generateGrillRound, getMaxRoundsForMode } from '@/lib/ai/po-agent';
import { handleApiError } from '@/lib/api/http';
import {
  createGrillSession,
  getLatestGrillSession,
  getProjectById,
  getSettings,
  listProjectDocuments,
} from '@/lib/db/repositories';

type RouteContext = {
  params: Promise<{ id: string }>;
};

const StartGrillSchema = z.object({
  mode: z.enum(['fast', 'exhaustive']).default('fast'),
  useFallback: z.boolean().optional().default(false),
  reset: z.boolean().optional().default(false),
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
    const { mode, useFallback, reset } = StartGrillSchema.parse(rawBody);

    if (!reset) {
      const existing = getLatestGrillSession(id);
      if (
        existing &&
        existing.status !== 'committed' &&
        existing.mode === mode &&
        existing.messages.length > 0
      ) {
        return NextResponse.json({ session: existing });
      }
    }

    const { aiConfig } = getSettings();
    const documents = listProjectDocuments(id);

    const initialRound = await generateGrillRound({
      config: aiConfig,
      project,
      documents,
      mode,
      previousRounds: [],
      roundNumber: 1,
      useFallback,
    });

    const session = createGrillSession({
      projectId: id,
      mode,
      maxRounds: getMaxRoundsForMode(mode),
      initialRound,
    });

    return NextResponse.json({ session }, { status: 201 });
  } catch (error) {
    return handleApiError(error);
  }
}
