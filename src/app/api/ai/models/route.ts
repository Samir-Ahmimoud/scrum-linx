import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { listLocalModels } from '@/lib/ai/client';
import { handleApiError } from '@/lib/api/http';
import { getSettings } from '@/lib/db/repositories';

const ProbeModelsSchema = z.object({
  provider: z.enum(['ollama', 'lmstudio']),
  baseUrl: z.string().default(''),
});

export async function GET(): Promise<NextResponse> {
  try {
    const { aiConfig } = getSettings();
    const result = await listLocalModels({
      provider: aiConfig.provider,
      baseUrl: aiConfig.baseUrl,
    });
    return NextResponse.json(result);
  } catch (error) {
    return handleApiError(error);
  }
}

export async function POST(request: NextRequest): Promise<NextResponse> {
  try {
    const body = await request.json();
    const parsed = ProbeModelsSchema.parse(body);
    const result = await listLocalModels(parsed);
    return NextResponse.json(result);
  } catch (error) {
    return handleApiError(error);
  }
}
