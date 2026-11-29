import { describe, expect, it } from 'vitest';
import {
  DocumentParseError,
  MAX_DOCUMENT_BYTES,
  parseUploadedDocument,
} from '@/lib/docs/parser';

function buildMinimalPdfBuffer(text: string): Buffer {
  const escapedText = text
    .replace(/\\/g, '\\\\')
    .replace(/\(/g, '\\(')
    .replace(/\)/g, '\\)');
  const streamContent = `BT /F1 12 Tf 72 720 Td (${escapedText}) Tj ET`;
  const objects = [
    '1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n',
    '2 0 obj\n<< /Type /Pages /Kids [3 0 R] /Count 1 >>\nendobj\n',
    '3 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >>\nendobj\n',
    `4 0 obj\n<< /Length ${Buffer.byteLength(streamContent, 'ascii')} >>\nstream\n${streamContent}\nendstream\nendobj\n`,
    '5 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>\nendobj\n',
  ];

  const header = '%PDF-1.4\n';
  const chunks: string[] = [header];
  const offsets: number[] = [0];
  let currentOffset = Buffer.byteLength(header, 'ascii');

  for (const obj of objects) {
    offsets.push(currentOffset);
    chunks.push(obj);
    currentOffset += Buffer.byteLength(obj, 'ascii');
  }

  const xrefOffset = currentOffset;
  const xrefLines = [
    'xref',
    `0 ${objects.length + 1}`,
    '0000000000 65535 f ',
    ...offsets
      .slice(1)
      .map((off) => `${String(off).padStart(10, '0')} 00000 n `),
  ];
  const trailer = [
    'trailer',
    `<< /Size ${objects.length + 1} /Root 1 0 R >>`,
    'startxref',
    String(xrefOffset),
    '%%EOF',
    '',
  ];

  const fullPdf =
    chunks.join('') + xrefLines.join('\n') + '\n' + trailer.join('\n');
  return Buffer.from(fullPdf, 'ascii');
}

describe('Document parser (src/lib/docs/parser.ts)', () => {
  it('extracts UTF-8 text from .md and .markdown files and normalizes line endings', async () => {
    const rawMd = '# Planificación Sprint 1\r\n\r\n- Objetivo: Gestión ágil con ñ y tildes.\r\n';
    const buf = Buffer.from(rawMd, 'utf8');

    const parsed = await parseUploadedDocument('docs/roadmap.md', buf);
    expect(parsed).toEqual({
      filename: 'roadmap.md',
      mimeType: 'text/markdown',
      sizeBytes: buf.byteLength,
      extractedText: '# Planificación Sprint 1\n\n- Objetivo: Gestión ágil con ñ y tildes.',
    });

    const parsedLongExt = await parseUploadedDocument(
      'especificacion.MARKDOWN',
      Buffer.from('Contenido en Markdown', 'utf8')
    );
    expect(parsedLongExt.mimeType).toBe('text/markdown');
    expect(parsedLongExt.extractedText).toBe('Contenido en Markdown');
  });

  it('extracts UTF-8 text from .txt files and strips null bytes', async () => {
    const buf = Buffer.from('  Línea 1\u0000\r\nLínea 2  ', 'utf8');
    const parsed = await parseUploadedDocument('notas.txt', buf);

    expect(parsed.filename).toBe('notas.txt');
    expect(parsed.mimeType).toBe('text/plain');
    expect(parsed.sizeBytes).toBe(buf.byteLength);
    expect(parsed.extractedText).toBe('Línea 1\nLínea 2');
  });

  it('rejects unsupported extensions such as .exe, .docx or missing extension', async () => {
    const sampleBuf = Buffer.from('MZ binary or doc content', 'utf8');

    await expect(
      parseUploadedDocument('installer.exe', sampleBuf)
    ).rejects.toMatchObject({
      name: 'DocumentParseError',
      statusCode: 400,
    });

    await expect(
      parseUploadedDocument('especificacion.docx', sampleBuf)
    ).rejects.toBeInstanceOf(DocumentParseError);

    await expect(
      parseUploadedDocument('README', sampleBuf)
    ).rejects.toThrow(/Formato no soportado/i);
  });

  it('rejects empty or whitespace-only files', async () => {
    await expect(
      parseUploadedDocument('empty.md', Buffer.alloc(0))
    ).rejects.toThrow(/vacío/i);

    await expect(
      parseUploadedDocument('blank.txt', Buffer.from('   \r\n\t  ', 'utf8'))
    ).rejects.toThrow(/texto legible/i);
  });

  it('rejects files larger than 10 MB while accepting exactly 10 MB', async () => {
    const overLimit = Buffer.alloc(MAX_DOCUMENT_BYTES + 1, 'a');
    await expect(
      parseUploadedDocument('huge.txt', overLimit)
    ).rejects.toMatchObject({
      name: 'DocumentParseError',
      statusCode: 400,
      message: expect.stringMatching(/10 MB/i),
    });

    const exactLimit = Buffer.alloc(MAX_DOCUMENT_BYTES, 'b');
    const parsed = await parseUploadedDocument('exact.txt', exactLimit);
    expect(parsed.sizeBytes).toBe(MAX_DOCUMENT_BYTES);
    expect(parsed.extractedText.length).toBe(MAX_DOCUMENT_BYTES);
  });

  it('extracts text from a valid minimal PDF 1.4 buffer via unpdf', async () => {
    const pdfBuffer = buildMinimalPdfBuffer('Scrum Linx PDF Test');
    const parsed = await parseUploadedDocument('plan.pdf', pdfBuffer);

    expect(parsed.filename).toBe('plan.pdf');
    expect(parsed.mimeType).toBe('application/pdf');
    expect(parsed.sizeBytes).toBe(pdfBuffer.byteLength);
    expect(parsed.extractedText).toContain('Scrum Linx PDF Test');
  });
});
