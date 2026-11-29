import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { handleApiError } from '@/lib/api/http';
import {
  createTask,
  getDailyCheckinById,
  getWipSummary,
  updateDailyCheckinActions,
  updateTaskWithReorder,
} from '@/lib/db/repositories';
import type { DailyProposedAction, Task } from '@/types/scrum';

type RouteContext = {
  params: Promise<{ id: string }>;
};

const ApplyDailyActionSchema = z.object({
  actionId: z.string().min(1),
  decision: z.enum(['apply', 'discard']),
});

export async function POST(
  request: NextRequest,
  context: RouteContext
): Promise<NextResponse> {
  try {
    const { id } = await context.params;
    const body = await request.json();
    const { actionId, decision } = ApplyDailyActionSchema.parse(body);

    const checkin = getDailyCheckinById(id);
    if (!checkin) {
      return NextResponse.json(
        { error: 'Daily check-in no encontrado.', code: 'NOT_FOUND' },
        { status: 404 }
      );
    }

    const actionIndex = checkin.proposedActions.findIndex(
      (a) => a.id === actionId
    );
    if (actionIndex === -1) {
      return NextResponse.json(
        { error: 'Acción propuesta no encontrada.', code: 'NOT_FOUND' },
        { status: 404 }
      );
    }

    const action = checkin.proposedActions[actionIndex];
    if (action.status !== 'pending') {
      return NextResponse.json(
        {
          error: `Esta acción ya fue marcada como "${action.status}".`,
          code: 'ACTION_ALREADY_PROCESSED',
        },
        { status: 400 }
      );
    }

    if (decision === 'discard') {
      const updatedActions: DailyProposedAction[] = checkin.proposedActions.map(
        (a) => (a.id === actionId ? { ...a, status: 'discarded' } : a)
      );
      const updatedCheckin = updateDailyCheckinActions(id, updatedActions);
      return NextResponse.json({
        checkin: updatedCheckin,
        action: updatedActions[actionIndex],
        applied: false,
      });
    }

    let affectedTask: Task | null = null;

    if (action.type === 'move_task') {
      if (!action.taskId || !action.targetStatus) {
        return NextResponse.json(
          {
            error: 'La acción move_task no contiene taskId o targetStatus válido.',
            code: 'INVALID_ACTION',
          },
          { status: 400 }
        );
      }
      affectedTask = updateTaskWithReorder(action.taskId, {
        status: action.targetStatus,
        ...(action.targetColumnId !== undefined
          ? { columnId: action.targetColumnId }
          : {}),
      });
      if (!affectedTask) {
        return NextResponse.json(
          { error: 'La tarea destino ya no existe.', code: 'NOT_FOUND' },
          { status: 404 }
        );
      }
    } else if (action.type === 'reprioritize') {
      if (!action.taskId) {
        return NextResponse.json(
          {
            error: 'La acción reprioritize no contiene taskId válido.',
            code: 'INVALID_ACTION',
          },
          { status: 400 }
        );
      }
      affectedTask = updateTaskWithReorder(action.taskId, {
        priority: action.targetPriority ?? 'high',
      });
      if (!affectedTask) {
        return NextResponse.json(
          { error: 'La tarea destino ya no existe.', code: 'NOT_FOUND' },
          { status: 404 }
        );
      }
    } else if (action.type === 'create_task' || action.type === 'split_task') {
      if (!action.newTask) {
        return NextResponse.json(
          {
            error: `La acción ${action.type} no incluye datos de nueva tarea.`,
            code: 'INVALID_ACTION',
          },
          { status: 400 }
        );
      }
      affectedTask = createTask({
        projectId: action.newTask.projectId,
        title: action.newTask.title,
        description: action.newTask.description,
        priority: action.newTask.priority,
        storyPoints: action.newTask.storyPoints,
        estimatedHours: action.newTask.estimatedHours,
        status: action.newTask.status,
        aiDecisionMeta: {
          tier: checkin.source === 'ai' ? 'large' : 'manual',
          rationale: action.rationale,
          classifiedAt: new Date().toISOString(),
        },
      });
    }

    const updatedActions: DailyProposedAction[] = checkin.proposedActions.map(
      (a) => (a.id === actionId ? { ...a, status: 'applied' } : a)
    );
    const updatedCheckin = updateDailyCheckinActions(id, updatedActions);
    const wipSummary = getWipSummary(
      affectedTask?.projectId ?? checkin.projectId ?? undefined
    );

    return NextResponse.json({
      checkin: updatedCheckin,
      action: updatedActions[actionIndex],
      applied: true,
      task: affectedTask,
      wipSummary,
    });
  } catch (error) {
    return handleApiError(error);
  }
}
