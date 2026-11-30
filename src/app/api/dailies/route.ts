import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { generateDailySmAnalysis } from '@/lib/ai/sm-agent';
import { handleApiError } from '@/lib/api/http';
import {
  createDailyCheckin,
  getScheduleCapacitySummary,
  getSettings,
  getWipSummary,
  listDailyCheckins,
  listProjects,
  listScheduleBlocks,
  listTasks,
} from '@/lib/db/repositories';

const CreateDailySchema = z.object({
  projectId: z.string().min(1).nullable().optional(),
  dateIso: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/)
    .optional(),
  didYesterday: z.string().max(4000).optional().default(''),
  doingToday: z.string().max(4000).optional().default(''),
  blockers: z.string().max(4000).optional().default(''),
  energyLevel: z.number().int().min(1).max(5).optional().default(3),
  timeboxSeconds: z.number().int().min(0).max(3600).optional().default(0),
  timeboxMeasured: z.boolean().optional(),
  useFallback: z.boolean().optional().default(false),
});

export async function GET(request: NextRequest): Promise<NextResponse> {
  try {
    const sp = request.nextUrl.searchParams;
    const projectId = sp.get('projectId') || null;
    const limitRaw = sp.get('limit');
    const limit = limitRaw
      ? Math.min(100, Math.max(1, Number(limitRaw) || 20))
      : 20;

    const checkins = listDailyCheckins(limit, projectId);
    const wipSummary = getWipSummary(projectId ?? undefined);
    const capacitySummary = getScheduleCapacitySummary();

    return NextResponse.json({
      checkins,
      wipSummary,
      capacitySummary,
    });
  } catch (error) {
    return handleApiError(error);
  }
}

export async function POST(request: NextRequest): Promise<NextResponse> {
  try {
    const body = await request.json();
    const parsed = CreateDailySchema.parse(body);

    const projectId = parsed.projectId ?? null;
    const dateIso = parsed.dateIso ?? new Date().toISOString().slice(0, 10);

    const { aiConfig } = getSettings();
    const projects = listProjects().filter((p) => p.status !== 'archived');
    const tasks = listTasks(projectId ? { projectId } : undefined);
    const wipSummary = getWipSummary(projectId ?? undefined);
    const scheduleBlocks = listScheduleBlocks();
    const capacitySummary = getScheduleCapacitySummary();

    const analysis = await generateDailySmAnalysis({
      config: aiConfig,
      projectId,
      projects,
      tasks,
      wipSummary,
      scheduleBlocks,
      capacitySummary,
      didYesterday: parsed.didYesterday,
      doingToday: parsed.doingToday,
      blockers: parsed.blockers,
      energyLevel: parsed.energyLevel,
      useFallback: parsed.useFallback,
    });

    const checkin = createDailyCheckin({
      projectId,
      dateIso,
      didYesterday: parsed.didYesterday,
      doingToday: parsed.doingToday,
      blockers: parsed.blockers,
      energyLevel: parsed.energyLevel,
      timeboxSeconds: parsed.timeboxSeconds,
      timeboxMeasured: parsed.timeboxMeasured ?? null,
      smSummary: analysis.smSummary,
      proposedActions: analysis.proposedActions,
      source: analysis.source,
    });

    return NextResponse.json(
      {
        checkin,
        wipSummary,
        capacitySummary,
      },
      { status: 201 }
    );
  } catch (error) {
    return handleApiError(error);
  }
}
