import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { handleApiError } from '@/lib/api/http';
import {
  createScheduleBlock,
  getScheduleCapacitySummary,
  listScheduleBlocks,
  replaceScheduleBlocks,
  updateScheduleBlock,
} from '@/lib/db/repositories';

const ScheduleBlockTypeSchema = z.enum([
  'sleep',
  'meal',
  'free_time',
  'empresa',
  'personal',
  'fin_de_semana',
  'flexible',
]);

const TimeStringSchema = z
  .string()
  .regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'Formato HH:MM inválido.');

const CreateScheduleBlockSchema = z.object({
  dayOfWeek: z.number().int().min(0).max(6),
  startTime: TimeStringSchema,
  endTime: TimeStringSchema,
  blockType: ScheduleBlockTypeSchema,
  label: z.string().trim().min(1).max(120),
  isProtected: z.boolean().optional(),
});

const UpdateSingleBlockSchema = z.object({
  id: z.string().min(1),
  dayOfWeek: z.number().int().min(0).max(6).optional(),
  startTime: TimeStringSchema.optional(),
  endTime: TimeStringSchema.optional(),
  blockType: ScheduleBlockTypeSchema.optional(),
  label: z.string().trim().min(1).max(120).optional(),
  isProtected: z.boolean().optional(),
});

const ReplaceScheduleSchema = z.object({
  blocks: z.array(
    z.object({
      id: z.string().min(1).optional(),
      dayOfWeek: z.number().int().min(0).max(6),
      startTime: TimeStringSchema,
      endTime: TimeStringSchema,
      blockType: ScheduleBlockTypeSchema,
      label: z.string().trim().min(1).max(120),
      isProtected: z.boolean().default(false),
    })
  ),
});

export async function GET(): Promise<NextResponse> {
  try {
    const blocks = listScheduleBlocks();
    const capacitySummary = getScheduleCapacitySummary();
    return NextResponse.json({ blocks, capacitySummary });
  } catch (error) {
    return handleApiError(error);
  }
}

export async function POST(request: NextRequest): Promise<NextResponse> {
  try {
    const body = await request.json();
    const parsed = CreateScheduleBlockSchema.parse(body);
    const block = createScheduleBlock(parsed);
    const blocks = listScheduleBlocks();
    const capacitySummary = getScheduleCapacitySummary();

    return NextResponse.json(
      { block, blocks, capacitySummary },
      { status: 201 }
    );
  } catch (error) {
    return handleApiError(error);
  }
}

export async function PUT(request: NextRequest): Promise<NextResponse> {
  try {
    const body = await request.json();

    if (body && typeof body === 'object' && Array.isArray(body.blocks)) {
      const parsed = ReplaceScheduleSchema.parse(body);
      const blocks = replaceScheduleBlocks(parsed.blocks);
      const capacitySummary = getScheduleCapacitySummary();
      return NextResponse.json({ blocks, capacitySummary });
    }

    const parsed = UpdateSingleBlockSchema.parse(body);
    const { id, ...patch } = parsed;
    const block = updateScheduleBlock(id, patch);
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
