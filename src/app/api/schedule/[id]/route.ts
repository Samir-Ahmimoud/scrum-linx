import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { handleApiError } from '@/lib/api/http';
import {
  deleteScheduleBlock,
  getScheduleCapacitySummary,
  listScheduleBlocks,
  updateScheduleBlock,
} from '@/lib/db/repositories';

type RouteContext = {
  params: Promise<{ id: string }>;
};

const ScheduleBlockTypeSchema = z.enum([
  'sleep',
  'meal',
  'free_time',
  'empresa',
  'personal',
  'fin_de_semana',
  'flexible',
]);

const StartTimeSchema = z
  .string()
  .regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'Formato HH:MM inválido.');

const EndTimeSchema = z
  .string()
  .regex(/^(([01]\d|2[0-3]):[0-5]\d|24:00)$/, 'Formato HH:MM inválido.');

const PatchScheduleSchema = z.object({
  dayOfWeek: z.number().int().min(0).max(6).optional(),
  startTime: StartTimeSchema.optional(),
  endTime: EndTimeSchema.optional(),
  blockType: ScheduleBlockTypeSchema.optional(),
  label: z.string().trim().min(1).max(120).optional(),
  isProtected: z.boolean().optional(),
});

export async function PATCH(
  request: NextRequest,
  context: RouteContext
): Promise<NextResponse> {
  try {
    const { id } = await context.params;
    const body = await request.json();
    const parsed = PatchScheduleSchema.parse(body);

    const block = updateScheduleBlock(id, parsed);
    if (!block) {
      return NextResponse.json(
        { error: 'Bloque horario no encontrado.', code: 'NOT_FOUND' },
        { status: 404 }
      );
    }

    const blocks = listScheduleBlocks();
    const capacitySummary = getScheduleCapacitySummary();
    return NextResponse.json({ block, blocks, capacitySummary });
  } catch (error) {
    return handleApiError(error);
  }
}

export async function DELETE(
  _request: NextRequest,
  context: RouteContext
): Promise<NextResponse> {
  try {
    const { id } = await context.params;
    const deleted = deleteScheduleBlock(id);
    if (!deleted) {
      return NextResponse.json(
        { error: 'Bloque horario no encontrado.', code: 'NOT_FOUND' },
        { status: 404 }
      );
    }

    const blocks = listScheduleBlocks();
    const capacitySummary = getScheduleCapacitySummary();
    return NextResponse.json({ deleted: true, id, blocks, capacitySummary });
  } catch (error) {
    return handleApiError(error);
  }
}
