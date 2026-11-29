import { NextRequest, NextResponse } from 'next/server';
import { extractUploadedFiles, handleApiError } from '@/lib/api/http';
import { addProjectDocument, getProjectById } from '@/lib/db/repositories';
import { parseUploadedDocument, type ParsedDocument } from '@/lib/docs/parser';

type RouteContext = {
  params: Promise<{ id: string }>;
};

export async function POST(
  request: NextRequest,
  context: RouteContext
): Promise<NextResponse> {
  try {
    const { id } = await context.params;
    const project = getProjectById(id);
    if (!project) {
      return NextResponse.json(
        { error: 'Proyecto no encontrado.', code: 'NOT_FOUND' },
        { status: 404 }
      );
    }

    const formData = await request.formData();
    const files = extractUploadedFiles(formData);

    if (files.length === 0) {
      return NextResponse.json(
        {
          error: 'Debes adjuntar al menos un archivo en el campo "file" o "files".',
          code: 'VALIDATION_ERROR',
        },
        { status: 400 }
      );
    }

    const parsedDocs: ParsedDocument[] = [];
    for (const file of files) {
      const buffer = Buffer.from(await file.arrayBuffer());
      const doc = await parseUploadedDocument(file.name, buffer);
      parsedDocs.push(doc);
    }

    const documents = parsedDocs.map((doc) =>
      addProjectDocument({
        projectId: id,
        filename: doc.filename,
        mimeType: doc.mimeType,
        sizeBytes: doc.sizeBytes,
        extractedText: doc.extractedText,
      })
    );

    return NextResponse.json({ documents }, { status: 201 });
  } catch (error) {
    return handleApiError(error);
  }
}
