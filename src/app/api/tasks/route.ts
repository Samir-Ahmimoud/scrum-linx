import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { recordFastModelSample } from '@/lib/ai/fast-classifier';
import { PrioritySchema, TaskStatusSchema } from '@/lib/ai/po-agent';
import { handleApiError } from '@/lib/api/http';
import {
  createTask,
  getProjectById,
  getWipSummary,
  listTasks,
} from '@/lib/db/repositories';

const ListTasksQuerySchema = z.object({
  projectId: z.string().min(1).optional(),
  epicId: z.string().min(1).optional(),
  status: TaskStatusSchema.optional(),
  priority: PrioritySchema.optional(),
  columnId: z.string().min(1).optional(),
});

const CreateTaskSchema = z.object({
  projectId: z.string().min(1),
  epicId: z.string().min(1).nullable().optional(),
  storyId: z.string().min(1).nullable().optional(),
  columnId: z.string().min(1).nullable().optional(),
  title: z
    .string()
    .trim()
    .min(2, 'El título debe tener al menos 2 caracteres.')
    .max(200),
  description: z.string().max(10000).optional().default(''),
  status: TaskStatusSchema.optional().default('backlog'),
  priority: PrioritySchema.optional().default('medium'),
  storyPoints: z.number().int().min(0).max(100).optional().default(2),
  estimatedHours: z.number().min(0.25).max(200).optional(),
  estimatedMinutes: z.number().int().min(5).max(12000).optional(),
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

export async function GET(request: NextRequest): Promise<NextResponse> {
  try {
    const sp = request.nextUrl.searchParams;
    const filters = ListTasksQuerySchema.parse({
      projectId: sp.get('projectId') || undefined,
      epicId: sp.get('epicId') || undefined,
      status: sp.get('status') || undefined,
      priority: sp.get('priority') || undefined,
      columnId: sp.get('columnId') || undefined,
    });

    const tasks = listTasks(filters);
    const wipSummary = getWipSummary(filters.projectId);

    return NextResponse.json({ tasks, wipSummary });
  } catch (error) {
    return handleApiError(error);
  }
}

export async function POST(request: NextRequest): Promise<NextResponse> {
  try {
    const body = await request.json();
    const parsed = CreateTaskSchema.parse(body);

    const project = getProjectById(parsed.projectId);
    if (!project) {
      return NextResponse.json(
        { error: 'Proyecto no encontrado.', code: 'NOT_FOUND' },
        { status: 404 }
      );
    }

    const task = createTask({
      ...parsed,
      aiDecisionMeta: parsed.aiDecisionMeta ?? {
        tier: 'manual',
        classifiedAt: new Date().toISOString(),
      },
    });

    const sampleText = `${task.title} ${task.description}`.trim();
    if (sampleText) {
      recordFastModelSample({
        modelKey: 'task_priority',
        text: sampleText,
        label: task.priority,
        source: 'task_create',
      });
      recordFastModelSample({
        modelKey: 'task_effort_band',
        text: sampleText,
        label: effortBandFromHours(task.estimatedHours),
        source: 'task_create',
      });
    }

    const wipSummary = getWipSummary(task.projectId);

    return NextResponse.json(
      {
        task,
        wipSummary,
        wipExceeded: wipSummary.exceeded,
      },
      { status: 201 }
    );
  } catch (error) {
    return handleApiError(error);
  }
}
