import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { TaskStatusSchema } from '@/lib/ai/po-agent';
import { handleApiError } from '@/lib/api/http';
import {
  getKanbanColumnTree,
  listKanbanColumns,
  saveKanbanColumns,
} from '@/lib/db/repositories';
import type { KanbanColumnInput } from '@/types/scrum';

const KanbanColumnInputSchema: z.ZodType<
  KanbanColumnInput,
  z.ZodTypeDef,
  unknown
> = z.lazy(() =>
  z.object({
    id: z.string().min(1).optional(),
    parentId: z.string().min(1).nullable().optional(),
    key: z.string().trim().min(1).max(64),
    label: z.string().trim().min(1).max(80),
    category: TaskStatusSchema,
    accent: z
      .string()
      .regex(/^#[0-9a-fA-F]{6}$/)
      .default('#00E5FF'),
    wipLimit: z.number().int().min(1).max(50).nullable().optional(),
    sortOrder: z.number().int().min(0).optional(),
    children: z.array(KanbanColumnInputSchema).optional(),
  })
);

const SaveColumnsBodySchema = z.object({
  projectId: z.string().min(1).nullable().optional(),
  columns: z.array(KanbanColumnInputSchema).min(1),
});

export async function GET(request: NextRequest): Promise<NextResponse> {
  try {
    const projectId = request.nextUrl.searchParams.get('projectId') || undefined;
    const columns = getKanbanColumnTree(projectId);
    const flatColumns = listKanbanColumns(projectId);

    return NextResponse.json({
      projectId: projectId ?? null,
      columns,
      flatColumns,
    });
  } catch (error) {
    return handleApiError(error);
  }
}

export async function PUT(request: NextRequest): Promise<NextResponse> {
  try {
    const body = await request.json();
    const parsed = SaveColumnsBodySchema.parse(body);
    const projectId = parsed.projectId ?? null;

    const columns = saveKanbanColumns(projectId, parsed.columns);
    const flatColumns = listKanbanColumns(projectId ?? undefined);

    return NextResponse.json({
      projectId,
      columns,
      flatColumns,
    });
  } catch (error) {
    return handleApiError(error);
  }
}
