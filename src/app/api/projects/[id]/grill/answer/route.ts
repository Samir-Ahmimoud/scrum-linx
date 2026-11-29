import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { generateGrillRound } from '@/lib/ai/po-agent';
import { handleApiError } from '@/lib/api/http';
import {
  getGrillSessionById,
  getProjectById,
  getSettings,
  listProjectDocuments,
  updateGrillSession,
} from '@/lib/db/repositories';

type RouteContext = {
  params: Promise<{ id: string }>;
};

const AnswerGrillSchema = z.object({
  sessionId: z.string().min(1),
  answers: z
    .array(
      z.object({
        questionId: z.string().min(1),
        question: z.string().min(1),
        answer: z.string().trim().min(1),
      })
    )
    .min(1),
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

    const body = await request.json();
    const { sessionId, answers, useFallback } = AnswerGrillSchema.parse(body);

    const session = getGrillSessionById(sessionId);
    if (!session || session.projectId !== id) {
      return NextResponse.json(
        { error: 'Sesión Grill-Me no encontrada.', code: 'NOT_FOUND' },
        { status: 404 }
      );
    }

    const updatedMessages = session.messages.map((entry, idx) =>
      idx === session.messages.length - 1 ? { ...entry, answers } : entry
    );

    // Save answers before invoking AI so user responses are preserved on 503 retry/fallback
    const savedSession = updateGrillSession(sessionId, {
      messages: updatedMessages,
    });

    if (!savedSession) {
      return NextResponse.json(
        { error: 'No se pudo actualizar la sesión Grill-Me.', code: 'INTERNAL_ERROR' },
        { status: 500 }
      );
    }

    if (session.currentRound >= session.maxRounds) {
      const finalized = updateGrillSession(sessionId, {
        status: 'ready',
      });
      return NextResponse.json({ session: finalized ?? savedSession });
    }

    const { aiConfig } = getSettings();
    const documents = listProjectDocuments(id);

    const nextRound = await generateGrillRound({
      config: aiConfig,
      project,
      documents,
      mode: session.mode,
      previousRounds: updatedMessages,
      roundNumber: session.currentRound + 1,
      useFallback,
    });

    const allMessages = [...updatedMessages, nextRound];
    const updated = updateGrillSession(sessionId, {
      messages: allMessages,
      currentRound: nextRound.round,
      status: nextRound.readyForBacklog ? 'ready' : 'in_progress',
    });

    return NextResponse.json({ session: updated });
  } catch (error) {
    return handleApiError(error);
  }
}
