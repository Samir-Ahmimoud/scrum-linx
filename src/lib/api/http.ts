import { NextResponse } from 'next/server';
import { ZodError } from 'zod';
import { AiOfflineError } from '@/lib/ai/client';
import {
  ProtectedBlockOverlapError,
  ScheduleIntervalError,
  WipLimitExceededError,
} from '@/lib/db/repositories';
import { DocumentParseError } from '@/lib/docs/parser';

export function handleApiError(error: unknown): NextResponse {
  if (error instanceof WipLimitExceededError) {
    return NextResponse.json(
      {
        error: error.message,
        code: 'WIP_LIMIT_REACHED',
        wipSummary: error.wipSummary,
      },
      { status: 409 }
    );
  }

  if (error instanceof ProtectedBlockOverlapError) {
    return NextResponse.json(
      {
        error: error.message,
        code: error.code,
      },
      { status: error.statusCode }
    );
  }

  if (error instanceof ScheduleIntervalError) {
    return NextResponse.json(
      {
        error: error.message,
        code: error.code,
      },
      { status: error.statusCode }
    );
  }

  if (error instanceof AiOfflineError) {
    return NextResponse.json(
      {
        error: error.message,
        code: 'AI_OFFLINE',
        provider: error.provider,
        baseUrl: error.baseUrl,
      },
      { status: 503 }
    );
  }

  if (error instanceof DocumentParseError) {
    return NextResponse.json(
      {
        error: error.message,
        code: 'DOCUMENT_PARSE_ERROR',
      },
      { status: error.statusCode }
    );
  }

  if (error instanceof ZodError) {
    return NextResponse.json(
      {
        error: 'Datos de entrada inválidos.',
        code: 'VALIDATION_ERROR',
        issues: error.issues.map((issue) => ({
          path: issue.path.join('.'),
          message: issue.message,
        })),
      },
      { status: 400 }
    );
  }

  const message =
    error instanceof Error ? error.message : 'Error interno inesperado.';
  return NextResponse.json(
    {
      error: message,
      code: 'INTERNAL_ERROR',
    },
    { status: 500 }
  );
}

export interface UploadLike {
  name: string;
  arrayBuffer(): Promise<ArrayBuffer>;
}

function isUploadLike(value: unknown): value is UploadLike {
  if (!value || typeof value !== 'object') return false;
  const candidate = value as Partial<UploadLike>;
  return (
    typeof candidate.name === 'string' &&
    candidate.name.trim().length > 0 &&
    typeof candidate.arrayBuffer === 'function'
  );
}

export function extractUploadedFiles(formData: FormData): UploadLike[] {
  const rawEntries = [
    ...formData.getAll('files'),
    ...formData.getAll('file'),
  ];
  const files: UploadLike[] = [];
  for (const entry of rawEntries) {
    if (isUploadLike(entry)) {
      files.push(entry);
    }
  }
  return files;
}
