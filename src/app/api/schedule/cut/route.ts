import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { handleApiError } from '@/lib/api/http';
import { cutScheduleRange } from '@/lib/db/repositories';

const StartTime = z
  .string()
  .regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'La hora de inicio debe estar entre 00:00 y 23:59.');
const EndTime = z
  .string()
  .regex(/^(([01]\d|2[0-3]):[0-5]\d|24:00)$/, 'Formato HH:MM inválido.');

function toMinutes(hhmm: string): number {
  const [h, m] = hhmm.split(':').map((n) => Number.parseInt(n, 10));
  return (h || 0) * 60 + (m || 0);
}

const BodySchema = z
  .object({
    days: z.array(z.number().int().min(0).max(6)).min(1),
    startTime: StartTime,
    endTime: EndTime,
    blockTypes: z
      .array(
        z.enum([
          'sleep',
          'meal',
          'free_time',
          'empresa',
          'personal',
          'fin_de_semana',
          'flexible',
        ])
      )
      .optional(),
    blockId: z.string().trim().min(1).optional(),
  })
  .refine((value) => toMinutes(value.startTime) < toMinutes(value.endTime), {
    message: 'La hora de fin debe ser posterior a la de inicio.',
    path: ['endTime'],
  });

export async function POST(request: NextRequest): Promise<NextResponse> {
  try {
    const parsed = BodySchema.parse(await request.json());
    return NextResponse.json(cutScheduleRange(parsed));
  } catch (error) {
    return handleApiError(error);
  }
}
