import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import {
  extractUploadedFiles,
  handleApiError,
  type UploadLike,
} from '@/lib/api/http';
import {
  addProjectDocument,
  createProject,
  getProjectById,
  listProjects,
} from '@/lib/db/repositories';
import { parseUploadedDocument, type ParsedDocument } from '@/lib/docs/parser';

const CreateProjectSchema = z.object({
  name: z.string().trim().min(2, 'El nombre debe tener al menos 2 caracteres.').max(120),
  description: z
    .string()
    .trim()
    .min(5, 'Describe brevemente la idea del proyecto.')
    .max(50000),
  contextTag: z
    .enum(['empresa', 'personal', 'fin_de_semana', 'flexible'])
    .optional(),
  priority: z.enum(['low', 'medium', 'high', 'critical']).optional(),
  wipLimit: z.coerce.number().int().min(1).max(25).optional(),
});

export async function GET(): Promise<NextResponse> {
  try {
    const projects = listProjects();
    return NextResponse.json({ projects });
  } catch (error) {
    return handleApiError(error);
  }
}

export async function POST(request: NextRequest): Promise<NextResponse> {
  try {
    const contentType = request.headers.get('content-type') ?? '';
    let rawPayload: Record<string, unknown>;
    let uploadedFiles: UploadLike[] = [];

    if (contentType.includes('multipart/form-data')) {
      const formData = await request.formData();
      rawPayload = {
        name: formData.get('name'),
        description: formData.get('description'),
        contextTag: formData.get('contextTag') || undefined,
        priority: formData.get('priority') || undefined,
        wipLimit: formData.get('wipLimit') || undefined,
      };
      uploadedFiles = extractUploadedFiles(formData);
    } else {
      rawPayload = (await request.json()) as Record<string, unknown>;
    }

    const parsedInput = CreateProjectSchema.parse(rawPayload);

    // Parse all documents before writing project so validation errors leave DB clean
    const parsedDocs: ParsedDocument[] = [];
    for (const file of uploadedFiles) {
      const buffer = Buffer.from(await file.arrayBuffer());
      const doc = await parseUploadedDocument(file.name, buffer);
      parsedDocs.push(doc);
    }

    const created = createProject(parsedInput);
    const savedDocuments = parsedDocs.map((doc) =>
      addProjectDocument({
        projectId: created.id,
        filename: doc.filename,
        mimeType: doc.mimeType,
        sizeBytes: doc.sizeBytes,
        extractedText: doc.extractedText,
      })
    );

    const project = getProjectById(created.id);
    return NextResponse.json(
      { project, documents: savedDocuments },
      { status: 201 }
    );
  } catch (error) {
    return handleApiError(error);
  }
}
