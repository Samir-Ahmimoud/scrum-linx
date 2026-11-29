'use client';

import {
  AlertCircle,
  ArrowRight,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  FileText,
  FolderPlus,
  Loader2,
  Sparkles,
  Trash2,
  UploadCloud,
} from 'lucide-react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  useEffect,
  useRef,
  useState,
  type ChangeEvent,
  type DragEvent,
  type FormEvent,
} from 'react';
import { useToast } from '@/components/ToastProvider';
import {
  CONTEXT_TAG_META,
  PRIORITY_META,
  formatBytes,
} from '@/lib/ui/labels';
import type {
  AppSettings,
  GrillMode,
  Priority,
  Project,
  ProjectContextTag,
  ProjectDocument,
} from '@/types/scrum';

const MAX_FILE_BYTES = 10 * 1024 * 1024;
const ALLOWED_EXTENSIONS = ['.md', '.txt', '.pdf'];

function isSupportedFile(file: File): boolean {
  const lower = file.name.toLowerCase();
  return ALLOWED_EXTENSIONS.some((ext) => lower.endsWith(ext));
}

export default function NewProjectPage() {
  const router = useRouter();
  const { showToast } = useToast();
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [contextTag, setContextTag] = useState<ProjectContextTag>('empresa');
  const [priority, setPriority] = useState<Priority>('high');
  const [wipLimit, setWipLimit] = useState<number>(3);
  const [grillMode, setGrillMode] = useState<GrillMode>('fast');
  const [files, setFiles] = useState<File[]>([]);
  const [dragOver, setDragOver] = useState(false);

  const [submitting, setSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [createdResult, setCreatedResult] = useState<{
    project: Project;
    documents: ProjectDocument[];
  } | null>(null);
  const [expandedDocs, setExpandedDocs] = useState<Record<string, boolean>>({});

  useEffect(() => {
    let active = true;
    async function loadWipDefault(): Promise<void> {
      try {
        const res = await fetch('/api/settings', { cache: 'no-store' });
        if (!res.ok) return;
        const data = (await res.json()) as AppSettings;
        if (active && data.aiConfig?.defaultWipLimit) {
          setWipLimit(data.aiConfig.defaultWipLimit);
        }
      } catch {
        // Keep default 3
      }
    }
    void loadWipDefault();
    return () => {
      active = false;
    };
  }, []);

  const addFiles = (incoming: FileList | File[]) => {
    const list = Array.from(incoming);
    const errors: string[] = [];
    const accepted: File[] = [];

    for (const file of list) {
      if (!isSupportedFile(file)) {
        errors.push(`"${file.name}": formato no admitido (usa .md, .txt o .pdf).`);
        continue;
      }
      if (file.size > MAX_FILE_BYTES) {
        errors.push(`"${file.name}": supera el límite de 10 MB.`);
        continue;
      }
      const alreadyExists = files.some(
        (existing) =>
          existing.name === file.name && existing.size === file.size
      );
      if (!alreadyExists) {
        accepted.push(file);
      }
    }

    if (errors.length > 0) {
      setErrorMessage(errors.join(' '));
    } else {
      setErrorMessage(null);
    }

    if (accepted.length > 0) {
      setFiles((prev) => [...prev, ...accepted]);
    }
  };

  const handleFileInput = (event: ChangeEvent<HTMLInputElement>) => {
    if (event.target.files && event.target.files.length > 0) {
      addFiles(event.target.files);
      event.target.value = '';
    }
  };

  const handleDrop = (event: DragEvent<HTMLDivElement>) => {
    event.preventDefault();
    setDragOver(false);
    if (event.dataTransfer.files && event.dataTransfer.files.length > 0) {
      addFiles(event.dataTransfer.files);
    }
  };

  const removeFile = (index: number) => {
    setFiles((prev) => prev.filter((_, idx) => idx !== index));
  };

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault();
    setErrorMessage(null);

    if (name.trim().length < 2) {
      setErrorMessage('El nombre del proyecto debe tener al menos 2 caracteres.');
      return;
    }
    if (description.trim().length < 5) {
      setErrorMessage(
        'Describe brevemente la idea del proyecto (al menos 5 caracteres).'
      );
      return;
    }

    setSubmitting(true);
    try {
      const formData = new FormData();
      formData.append('name', name.trim());
      formData.append('description', description.trim());
      formData.append('contextTag', contextTag);
      formData.append('priority', priority);
      formData.append('wipLimit', String(wipLimit));
      for (const file of files) {
        formData.append('files', file);
      }

      const res = await fetch('/api/projects', {
        method: 'POST',
        body: formData,
      });

      const payload = (await res.json()) as {
        project?: Project;
        documents?: ProjectDocument[];
        error?: string;
      };

      if (!res.ok || !payload.project) {
        setErrorMessage(
          payload.error ?? 'No se pudo crear el proyecto en el servidor.'
        );
        return;
      }

      const docs = payload.documents ?? [];
      showToast({
        type: 'success',
        title: `Proyecto "${payload.project.name}" creado`,
        message:
          docs.length > 0
            ? `${docs.length} documento(s) extraído(s).`
            : 'Entrando al PO Grill-Me...',
      });
      if (docs.length === 0) {
        router.push(`/projects/${payload.project.id}/grill?mode=${grillMode}`);
        return;
      }

      setCreatedResult({ project: payload.project, documents: docs });
      setExpandedDocs({ [docs[0].id]: true });
    } catch {
      setErrorMessage('Error de red al enviar el proyecto.');
    } finally {
      setSubmitting(false);
    }
  };

  if (createdResult) {
    const grillHref = `/projects/${createdResult.project.id}/grill?mode=${grillMode}`;
    return (
      <div className="space-y-6">
        <section className="brutal-card-lg bg-[var(--accent-lime)] p-6 text-[#0D0D0D]">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div className="flex items-start gap-3">
              <CheckCircle2 className="mt-1 h-7 w-7 shrink-0" strokeWidth={2.5} />
              <div>
                <span className="brutal-badge bg-[#0D0D0D] text-[#A3E635]">
                  PROYECTO CREADO · {createdResult.documents.length} DOC
                  {createdResult.documents.length === 1 ? '' : 'S'} EXTRAÍDO
                  {createdResult.documents.length === 1 ? '' : 'S'}
                </span>
                <h1 className="mt-2 text-2xl font-bold">
                  {createdResult.project.name}
                </h1>
                <p className="mt-1 text-sm font-medium">
                  Revisa abajo el texto extraído de tus documentos y pasa al
                  Agente Product Owner para comenzar el PO Grill-Me.
                </p>
              </div>
            </div>

            <Link
              href={grillHref}
              className="brutal-btn bg-[#FFE500] text-[#0D0D0D] px-5 py-3 text-base"
            >
              <Sparkles className="h-5 w-5" />
              <span>Ir al PO Grill-Me →</span>
            </Link>
          </div>
        </section>

        <section className="space-y-3">
          <h2 className="text-lg font-bold">
            Vista previa de documentos procesados
          </h2>
          {createdResult.documents.map((doc) => {
            const isOpen = Boolean(expandedDocs[doc.id]);
            return (
              <div key={doc.id} className="brutal-card p-4">
                <button
                  type="button"
                  onClick={() =>
                    setExpandedDocs((prev) => ({
                      ...prev,
                      [doc.id]: !isOpen,
                    }))
                  }
                  className="flex w-full items-center justify-between gap-3 text-left"
                >
                  <div className="flex items-center gap-2.5">
                    <FileText className="h-5 w-5 shrink-0" />
                    <div>
                      <p className="font-mono text-sm font-bold">
                        {doc.filename}
                      </p>
                      <p className="font-mono text-xs brutal-text-muted">
                        {formatBytes(doc.sizeBytes)} ·{' '}
                        {doc.extractedText.length} caracteres extraídos
                      </p>
                    </div>
                  </div>
                  <span className="brutal-badge bg-[var(--bg-surface-muted)]">
                    {isOpen ? (
                      <>
                        <span>Ocultar</span>
                        <ChevronUp className="h-3.5 w-3.5" />
                      </>
                    ) : (
                      <>
                        <span>Ver texto</span>
                        <ChevronDown className="h-3.5 w-3.5" />
                      </>
                    )}
                  </span>
                </button>

                {isOpen && (
                  <pre className="mt-3 max-h-72 overflow-auto whitespace-pre-wrap border-2 border-[var(--border-color)] bg-[var(--bg-surface-muted)] p-3 font-mono text-xs leading-relaxed">
                    {doc.extractedText || '(Documento sin texto extraíble)'}
                  </pre>
                )}
              </div>
            );
          })}
        </section>

        <div className="flex flex-wrap items-center justify-between gap-3">
          <Link href="/" className="brutal-btn brutal-btn-secondary text-sm">
            Volver al Dashboard
          </Link>
          <Link href={grillHref} className="brutal-btn brutal-btn-primary px-6 py-3 text-base">
            <span>Entrar al PO Grill-Me</span>
            <ArrowRight className="h-5 w-5" />
          </Link>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <section className="brutal-card-lg bg-[var(--accent-yellow)] p-5 text-[#0D0D0D] sm:p-6">
        <span className="brutal-badge bg-[#0D0D0D] text-[#FFE500]">
          US-03 · INGESTA DE IDEA + DOCUMENTOS
        </span>
        <h1 className="mt-2 text-2xl font-bold sm:text-3xl">
          Nuevo Proyecto e Ingesta de Contexto
        </h1>
        <p className="mt-1 text-sm font-medium text-[#0D0D0D]/85">
          Cuéntale tu idea al Agente Product Owner y adjunta especificaciones en{' '}
          <code className="font-mono font-bold">.md</code>,{' '}
          <code className="font-mono font-bold">.txt</code> o{' '}
          <code className="font-mono font-bold">.pdf</code> (máx. 10 MB por
          archivo).
        </p>
      </section>

      {errorMessage && (
        <div
          role="alert"
          className="brutal-card flex items-start gap-3 bg-[var(--accent-coral)] p-4 text-[#0D0D0D]"
        >
          <AlertCircle className="mt-0.5 h-5 w-5 shrink-0" />
          <div className="text-sm font-bold">{errorMessage}</div>
        </div>
      )}

      <form onSubmit={handleSubmit} className="space-y-6">
        <section className="brutal-card space-y-5 p-5 sm:p-6">
          <div>
            <label
              htmlFor="project-name"
              className="mb-1.5 block font-mono text-xs font-bold uppercase"
            >
              Nombre del proyecto *
            </label>
            <input
              id="project-name"
              type="text"
              required
              minLength={2}
              maxLength={120}
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Ej. Plataforma de Inventario Local con QR"
              className="brutal-input text-base font-semibold"
            />
          </div>

          <div>
            <label
              htmlFor="project-description"
              className="mb-1.5 block font-mono text-xs font-bold uppercase"
            >
              Descripción / Idea libre *
            </label>
            <textarea
              id="project-description"
              required
              rows={5}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Describe el problema, usuarios objetivo, restricciones de tiempo, integraciones necesarias o criterios de éxito..."
              className="brutal-input min-h-[130px] resize-y"
            />
          </div>

          <div className="grid gap-5 md:grid-cols-3">
            <div>
              <label
                htmlFor="project-context"
                className="mb-1.5 block font-mono text-xs font-bold uppercase"
              >
                Contexto horario
              </label>
              <select
                id="project-context"
                value={contextTag}
                onChange={(e) =>
                  setContextTag(e.target.value as ProjectContextTag)
                }
                className="brutal-input font-semibold"
              >
                {(
                  Object.keys(CONTEXT_TAG_META) as Array<ProjectContextTag>
                ).map((tag) => (
                  <option key={tag} value={tag}>
                    {CONTEXT_TAG_META[tag].label} —{' '}
                    {CONTEXT_TAG_META[tag].description}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label
                htmlFor="project-priority"
                className="mb-1.5 block font-mono text-xs font-bold uppercase"
              >
                Prioridad inicial
              </label>
              <select
                id="project-priority"
                value={priority}
                onChange={(e) => setPriority(e.target.value as Priority)}
                className="brutal-input font-semibold"
              >
                {(Object.keys(PRIORITY_META) as Array<Priority>).map((key) => (
                  <option key={key} value={key}>
                    {PRIORITY_META[key].label}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label
                htmlFor="project-wip"
                className="mb-1.5 block font-mono text-xs font-bold uppercase"
              >
                Límite WIP del proyecto (1–25)
              </label>
              <input
                id="project-wip"
                type="number"
                min={1}
                max={25}
                value={wipLimit}
                onChange={(e) =>
                  setWipLimit(
                    Math.min(25, Math.max(1, Number(e.target.value) || 1))
                  )
                }
                className="brutal-input font-mono font-bold"
              />
            </div>
          </div>
        </section>

        {/* Grill mode selector */}
        <section className="brutal-card space-y-3 p-5 sm:p-6">
          <h2 className="text-lg font-bold">
            Rigor inicial del PO Grill-Me
          </h2>
          <div className="grid gap-3 sm:grid-cols-2">
            <button
              type="button"
              onClick={() => setGrillMode('fast')}
              className={`brutal-btn flex-col items-start p-4 text-left ${
                grillMode === 'fast'
                  ? 'bg-[var(--accent-cyan)] text-[#0D0D0D]'
                  : 'brutal-btn-secondary'
              }`}
            >
              <div className="flex w-full items-center justify-between">
                <span className="font-bold">Rápido (1–2 rondas)</span>
                <span className="brutal-badge bg-[#FFFFFF] text-[#0D0D0D]">
                  ÁGIL
                </span>
              </div>
              <span className="text-xs opacity-85">
                Ideal cuando ya tienes clara la idea o adjuntas un brief sólido.
              </span>
            </button>

            <button
              type="button"
              onClick={() => setGrillMode('exhaustive')}
              className={`brutal-btn flex-col items-start p-4 text-left ${
                grillMode === 'exhaustive'
                  ? 'bg-[var(--accent-violet)] text-[#0D0D0D]'
                  : 'brutal-btn-secondary'
              }`}
            >
              <div className="flex w-full items-center justify-between">
                <span className="font-bold">Exhaustivo (hasta 6 rondas)</span>
                <span className="brutal-badge bg-[#FFFFFF] text-[#0D0D0D]">
                  PROFUNDO
                </span>
              </div>
              <span className="text-xs opacity-85">
                El PO cuestiona supuestos, casos límite, riesgos y arquitectura.
              </span>
            </button>
          </div>
        </section>

        {/* Drag & Drop upload */}
        <section className="brutal-card space-y-4 p-5 sm:p-6">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-lg font-bold">
              Documentos adjuntos (.md, .txt, .pdf)
            </h2>
            <span className="brutal-badge bg-[var(--bg-surface-muted)]">
              OPCIONAL · MÁX 10 MB/ARCHIVO
            </span>
          </div>

          <div
            onDragOver={(e) => {
              e.preventDefault();
              setDragOver(true);
            }}
            onDragLeave={() => setDragOver(false)}
            onDrop={handleDrop}
            onClick={() => fileInputRef.current?.click()}
            role="button"
            tabIndex={0}
            onKeyDown={(e) => {
              if (e.key === 'Enter' || e.key === ' ') {
                e.preventDefault();
                fileInputRef.current?.click();
              }
            }}
            className={`cursor-pointer border-[3px] border-dashed border-[var(--border-color)] p-8 text-center transition-colors ${
              dragOver
                ? 'bg-[var(--accent-cyan)] text-[#0D0D0D]'
                : 'bg-[var(--bg-surface-muted)] hover:bg-[var(--accent-yellow)] hover:text-[#0D0D0D]'
            }`}
          >
            <input
              ref={fileInputRef}
              type="file"
              multiple
              accept=".md,.txt,.pdf,text/markdown,text/plain,application/pdf"
              onChange={handleFileInput}
              className="hidden"
            />
            <UploadCloud className="mx-auto h-10 w-10" strokeWidth={2.5} />
            <p className="mt-2 font-bold">
              Arrastra archivos aquí o haz clic para seleccionar
            </p>
            <p className="mt-1 font-mono text-xs opacity-80">
              Soporta Markdown (.md), Texto (.txt) y PDF (.pdf) con extracción
              local vía unpdf
            </p>
          </div>

          {files.length > 0 && (
            <ul className="space-y-2">
              {files.map((file, index) => (
                <li
                  key={`${file.name}-${file.size}-${index}`}
                  className="flex items-center justify-between gap-3 border-2 border-[var(--border-color)] bg-[var(--bg-surface-muted)] px-3.5 py-2.5"
                >
                  <div className="flex min-w-0 items-center gap-2.5">
                    <FileText className="h-4 w-4 shrink-0" />
                    <span className="truncate font-mono text-sm font-bold">
                      {file.name}
                    </span>
                    <span className="brutal-badge shrink-0 bg-[var(--bg-surface)]">
                      {formatBytes(file.size)}
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() => removeFile(index)}
                    className="brutal-btn brutal-btn-danger px-2.5 py-1 text-xs"
                    aria-label={`Quitar ${file.name}`}
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                    <span>Quitar</span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </section>

        <div className="flex flex-wrap items-center justify-between gap-3">
          <Link href="/" className="brutal-btn brutal-btn-secondary text-sm">
            Cancelar
          </Link>
          <button
            type="submit"
            disabled={submitting}
            className="brutal-btn brutal-btn-primary px-6 py-3 text-base"
          >
            {submitting ? (
              <>
                <Loader2 className="h-5 w-5 animate-spin" />
                <span>Procesando proyecto y documentos...</span>
              </>
            ) : (
              <>
                <FolderPlus className="h-5 w-5" />
                <span>Crear proyecto e ir al PO Grill-Me →</span>
              </>
            )}
          </button>
        </div>
      </form>
    </div>
  );
}
