import path from 'node:path';
import { extractText } from 'unpdf';

export const MAX_DOCUMENT_BYTES = 10 * 1024 * 1024; // 10 MB

export class DocumentParseError extends Error {
  readonly statusCode: number;

  constructor(message: string, statusCode = 400) {
    super(message);
    this.name = 'DocumentParseError';
    this.statusCode = statusCode;
  }
}

export interface ParsedDocument {
  filename: string;
  mimeType: string;
  sizeBytes: number;
  extractedText: string;
}

const MIME_BY_EXT: Record<string, string> = {
  '.md': 'text/markdown',
  '.markdown': 'text/markdown',
  '.txt': 'text/plain',
  '.pdf': 'application/pdf',
};

function normalizeExtractedText(raw: string): string {
  return raw.replace(/\r\n/g, '\n').replace(/\u0000/g, '').trim();
}

export async function parseUploadedDocument(
  filename: string,
  buffer: Buffer
): Promise<ParsedDocument> {
  const safeName = path.basename(filename || '').trim();
  if (!safeName) {
    throw new DocumentParseError('Nombre de archivo inválido.');
  }

  const ext = path.extname(safeName).toLowerCase();
  const mimeType = MIME_BY_EXT[ext];
  if (!mimeType) {
    throw new DocumentParseError(
      `Formato no soportado (${ext || 'sin extensión'}). Solo se aceptan archivos .md, .txt y .pdf.`
    );
  }

  if (buffer.byteLength === 0) {
    throw new DocumentParseError(`El archivo "${safeName}" está vacío.`);
  }

  if (buffer.byteLength > MAX_DOCUMENT_BYTES) {
    throw new DocumentParseError(
      `El archivo "${safeName}" supera el límite máximo de 10 MB.`
    );
  }

  if (ext === '.pdf') {
    let extracted: string;
    try {
      const result = await extractText(new Uint8Array(buffer), {
        mergePages: true,
      });
      extracted = normalizeExtractedText(
        typeof result.text === 'string' ? result.text : ''
      );
    } catch (error) {
      const detail = error instanceof Error ? error.message : String(error);
      throw new DocumentParseError(
        `No se pudo extraer texto del PDF "${safeName}": ${detail}`
      );
    }

    if (!extracted) {
      throw new DocumentParseError(
        `El PDF "${safeName}" no contiene texto extraíble.`
      );
    }

    return {
      filename: safeName,
      mimeType,
      sizeBytes: buffer.byteLength,
      extractedText: extracted,
    };
  }

  const text = normalizeExtractedText(buffer.toString('utf8'));
  if (!text) {
    throw new DocumentParseError(
      `El archivo "${safeName}" no contiene texto legible.`
    );
  }

  return {
    filename: safeName,
    mimeType,
    sizeBytes: buffer.byteLength,
    extractedText: text,
  };
}
