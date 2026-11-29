import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import {
  getFastModelsStatus,
  predictFast,
  recordFastModelSample,
  retrainFastModels,
} from '@/lib/ai/fast-classifier';
import { handleApiError } from '@/lib/api/http';

const FastModelKeySchema = z.enum([
  'chat_intent',
  'task_priority',
  'task_effort_band',
]);

const FastModelPostSchema = z.discriminatedUnion('action', [
  z.object({
    action: z.literal('retrain'),
  }),
  z.object({
    action: z.literal('predict'),
    text: z.string().trim().min(1),
    modelKey: FastModelKeySchema.optional(),
  }),
  z.object({
    action: z.literal('feedback'),
    modelKey: FastModelKeySchema,
    text: z.string().trim().min(1),
    label: z.string().trim().min(1),
  }),
]);

export async function GET(): Promise<NextResponse> {
  try {
    const models = getFastModelsStatus();
    return NextResponse.json({ models });
  } catch (error) {
    return handleApiError(error);
  }
}

export async function POST(request: NextRequest): Promise<NextResponse> {
  try {
    const body = await request.json();
    const parsed = FastModelPostSchema.parse(body);

    if (parsed.action === 'retrain') {
      const models = retrainFastModels();
      return NextResponse.json({ action: 'retrain', models });
    }

    if (parsed.action === 'feedback') {
      recordFastModelSample({
        modelKey: parsed.modelKey,
        text: parsed.text,
        label: parsed.label,
        source: 'manual_lab',
      });
      const models = retrainFastModels();
      return NextResponse.json({ action: 'feedback', models });
    }

    if (parsed.modelKey) {
      const prediction = predictFast(parsed.modelKey, parsed.text);
      return NextResponse.json({
        action: 'predict',
        prediction,
        predictions: [prediction],
      });
    }

    const predictions = [
      predictFast('task_priority', parsed.text),
      predictFast('task_effort_band', parsed.text),
      predictFast('chat_intent', parsed.text),
    ];

    return NextResponse.json({
      action: 'predict',
      prediction: predictions[0],
      predictions,
    });
  } catch (error) {
    return handleApiError(error);
  }
}
