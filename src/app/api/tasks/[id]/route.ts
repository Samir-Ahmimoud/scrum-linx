import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { recordFastModelSample } from '@/lib/ai/fast-classifier';
import { PrioritySchema, TaskStatusSchema } from '@/lib/ai/po-agent';
import { handleApiError } from '@/lib/api/http';
import {
  getWipSummary,
  hardDeleteTask,
  softDeleteTask,
  updateTaskWithReorder,
} from '@/lib/db/repositories';

type RouteContext = {
  params: Promise<{ id: string }>;
};

const UpdateTaskSchema = z.object({
  title: z.string().trim().min(1).max(200).optional(),
  description: z.string().max(10000).optional(),
  status: TaskStatusSchema.optional(),
  columnId: z.string().min(1).nullable().optional(),
  priority: PrioritySchema.optional(),
  storyPoints: z.number().int().min(0).max(100).optional(),
  estimatedHours: z.number().min(0.25).max(200).optional(),
  estimatedMinutes: z.number().int().min(5).max(12000).optional(),
  position: z.number().int().min(0).optional(),
  epicId: z.string().min(1).nullable().optional(),
  storyId: z.string().min(1).nullable().optional(),
  aiDecisionMeta: z
    .object({
      tier: z.enum(['large', 'fast', 'manual', 'mcp']),
      model: z.string().optional(),
      confidence: z.number().optional(),
      rationale: z.string().optional(),
      classifiedAt: z.string().optional(),
      sourceConnectorId: z.string().optional(),
      sourceItemId: z.string().optional(),
      userOverride: z.boolean().optional(),
    })
    .nullable()
    .optional(),
});

function effortBandFromHours(hours: number): string {
  if (hours <= 1.5) return 'quick_1h';
  if (hours <= 4) return 'medium_3h';
  return 'large_6h';
}

export async function PATCH(
  request: NextRequest,
  context: RouteContext
): Promise<NextResponse> {
  try {
    const { id } = await context.params;
    const body = await request.json();
    const parsed = UpdateTaskSchema.parse(body);

    const task = updateTaskWithReorder(id, parsed);
    if (!task) {
      return NextResponse.json(
        { error: 'Tarea no encontrada.', code: 'NOT_FOUND' },
        { status: 404 }
      );
    }

    const sampleText = `${task.title} ${task.description}`.trim();
    if (sampleText) {
      if (parsed.priority !== undefined) {
        recordFastModelSample({
          modelKey: 'task_priority',
          text: sampleText,
          label: task.priority,
          source: 'user_override',
        });
      }
      if (
        parsed.estimatedHours !== undefined ||
        parsed.estimatedMinutes !== undefined
      ) {
        recordFastModelSample({
          modelKey: 'task_effort_band',
          text: sampleText,
          label: effortBandFromHours(task.estimatedHours),
          source: 'user_override',
        });
      }
    }

    const wipSummary = getWipSummary(task.projectId);
    return NextResponse.json({
      task,
      wipSummary,
      wipExceeded: wipSummary.exceeded,
    });
  } catch (error) {
    return handleApiError(error);
  }
}

export async function DELETE(
  request: NextRequest,
  context: RouteContext
): Promise<NextResponse> {
  try {
    const { id } = await context.params;
    const isHard = request.nextUrl.searchParams.get('hard') === 'true';
    const deleted = isHard ? hardDeleteTask(id) : softDeleteTask(id);
    if (!deleted) {
      return NextResponse.json(
        { error: 'Tarea no encontrada.', code: 'NOT_FOUND' },
        { status: 404 }
      );
    }

    return NextResponse.json({ deleted: true, soft: !isHard, id });
  } catch (error) {
    return handleApiError(error);
  }
}
