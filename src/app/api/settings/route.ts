import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { handleApiError } from '@/lib/api/http';
import { getSettings, updateSettings } from '@/lib/db/repositories';

const UpdateSettingsSchema = z.object({
  aiConfig: z
    .object({
      provider: z.enum(['ollama', 'lmstudio']).optional(),
      baseUrl: z.string().optional(),
      largeModel: z.string().optional(),
      fastModel: z.string().optional(),
      fastModelEnabled: z.boolean().optional(),
      defaultWipLimit: z.number().int().min(1).max(25).optional(),
    })
    .optional(),
  uiConfig: z
    .object({
      theme: z.enum(['light', 'dark']).optional(),
    })
    .optional(),
});

export async function GET(): Promise<NextResponse> {
  try {
    return NextResponse.json(getSettings());
  } catch (error) {
    return handleApiError(error);
  }
}

export async function PUT(request: NextRequest): Promise<NextResponse> {
  try {
    const body = await request.json();
    const parsed = UpdateSettingsSchema.parse(body);
    const updated = updateSettings(parsed);
    return NextResponse.json(updated);
  } catch (error) {
    return handleApiError(error);
  }
}
