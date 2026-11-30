'use client';

import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Clock,
  Cpu,
  FileText,
  History,
  Kanban,
  Layers,
  Loader2,
  Plus,
  RefreshCw,
  RotateCcw,
  Send,
  Sparkles,
  Trash2,
  Upload,
  WifiOff,
} from 'lucide-react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type ChangeEvent,
} from 'react';
import {
  BRUTAL_EPIC_COLORS,
  CONTEXT_TAG_META,
  PRIORITY_META,
  TASK_STATUS_LABEL,
  formatBytes,
  formatHours,
  getContrastInk,
} from '@/lib/ui/labels';
import {
  FIBONACCI_POINTS,
  type BacklogDraft,
  type BacklogDraftEpic,
  type BacklogDraftStory,
  type BacklogDraftTask,
  type Epic,
  type GrillAnswer,
  type GrillMode,
  type GrillSession,
  type Priority,
  type ProjectDocument,
  type ProjectTrashResponse,
  type ProjectWithCounts,
  type Task,
  type UserStory,
  type WipSummary,
} from '@/types/scrum';
import { useToast } from './ToastProvider';
import { BlurIconSwap } from './BlurIconSwap';
import { BrutalSkeleton } from './BrutalSkeleton';

interface ProjectDetailResponse {
  project: ProjectWithCounts;
  documents: ProjectDocument[];
  epics: Epic[];
  userStories: UserStory[];
  tasks: Task[];
  latestGrillSession: GrillSession | null;
  wipSummary: WipSummary;
}

type PendingAiAction =
  | { type: 'start'; mode: GrillMode; reset: boolean }
  | { type: 'answer'; sessionId: string; answers: GrillAnswer[] }
  | { type: 'generate'; sessionId?: string };

interface DraftTrashEntry {
  id: string;
  kind: 'epic' | 'story' | 'task';
  label: string;
  restore: () => void;
}

interface GrillWorkspaceProps {
  projectId: string;
  initialMode: GrillMode;
}

function makeTempId(prefix: string): string {
  return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
}

function getTaskDraftHours(task: BacklogDraftTask): number {
  if (typeof task.estimatedHours === 'number' && Number.isFinite(task.estimatedHours)) {
    return task.estimatedHours;
  }
  return Math.max(0.25, Math.round((task.estimatedMinutes / 60) * 4) / 4);
}

function removeOptionFromAnswer(currentText: string, option: string): string {
  const parts = currentText
    .split(/\s*\.\s+/)
    .map((part) => part.trim())
    .filter((part) => part.length > 0 && part !== option);
  if (parts.length > 0) {
    return parts.join('. ');
  }
  return currentText
    .replace(option, '')
    .replace(/^\s*\.\s*|\s*\.\s*$/g, '')
    .replace(/\s*\.\s*\.\s*/g, '. ')
    .trim();
}

export function GrillWorkspace({
  projectId,
  initialMode,
}: GrillWorkspaceProps) {
  const router = useRouter();
  const { showToast } = useToast();
  const extraDocInputRef = useRef<HTMLInputElement | null>(null);

  const [loadingPage, setLoadingPage] = useState(true);
  const [pageError, setPageError] = useState<string | null>(null);
  const [project, setProject] = useState<ProjectWithCounts | null>(null);
  const [documents, setDocuments] = useState<ProjectDocument[]>([]);
  const [savedEpics, setSavedEpics] = useState<Epic[]>([]);
  const [savedStories, setSavedStories] = useState<UserStory[]>([]);
  const [savedTasks, setSavedTasks] = useState<Task[]>([]);
  const [savedTrash, setSavedTrash] = useState<ProjectTrashResponse>({
    epics: [],
    userStories: [],
    tasks: [],
  });
  const [wipSummary, setWipSummary] = useState<WipSummary | null>(null);

  const [mode, setMode] = useState<GrillMode>(initialMode);
  const [session, setSession] = useState<GrillSession | null>(null);
  const [draft, setDraft] = useState<BacklogDraft | null>(null);
  const [answersByQuestion, setAnswersByQuestion] = useState<
    Record<string, string>
  >({});
  const [selectedOptionsByQuestion, setSelectedOptionsByQuestion] = useState<
    Record<string, string[]>
  >({});

  const [draftTrash, setDraftTrash] = useState<DraftTrashEntry[]>([]);
  const [draftTrashOpen, setDraftTrashOpen] = useState(false);
  const [savedBacklogOpen, setSavedBacklogOpen] = useState(true);
  const [savedBusyKey, setSavedBusyKey] = useState<string | null>(null);

  const [expandedDocs, setExpandedDocs] = useState<Record<string, boolean>>({});
  const [showHistory, setShowHistory] = useState(false);

  const [uploadingDocs, setUploadingDocs] = useState(false);
  const [aiLoadingLabel, setAiLoadingLabel] = useState<string | null>(null);
  const [committing, setCommitting] = useState(false);

  const [offlineBanner, setOfflineBanner] = useState<{
    message: string;
    pending: PendingAiAction;
  } | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [commitSuccessMessage, setCommitSuccessMessage] = useState<
    string | null
  >(null);

  const loadProject = useCallback(async () => {
    setLoadingPage(true);
    setPageError(null);
    try {
      const [projRes, trashRes] = await Promise.all([
        fetch(`/api/projects/${projectId}`, { cache: 'no-store' }),
        fetch(`/api/projects/${projectId}/trash`, { cache: 'no-store' }),
      ]);
      const data = (await projRes.json()) as ProjectDetailResponse & {
        error?: string;
      };
      if (!projRes.ok || !data.project) {
        setPageError(data.error ?? 'No se pudo cargar el proyecto.');
        return;
      }

      setProject(data.project);
      setDocuments(data.documents ?? []);
      setSavedEpics(data.epics ?? []);
      setSavedStories(data.userStories ?? []);
      setSavedTasks(data.tasks ?? []);
      setWipSummary(data.wipSummary ?? null);

      if (trashRes.ok) {
        const trashData = (await trashRes.json()) as ProjectTrashResponse;
        setSavedTrash({
          epics: trashData.epics ?? [],
          userStories: trashData.userStories ?? [],
          tasks: trashData.tasks ?? [],
        });
      }

      const latest = data.latestGrillSession;
      setSession(latest);
      if (latest) {
        setMode(latest.mode);
        if (latest.draftBacklog) {
          setDraft(latest.draftBacklog);
        }
      }
    } catch {
      setPageError('Error de red al cargar los datos del proyecto.');
    } finally {
      setLoadingPage(false);
    }
  }, [projectId]);

  useEffect(() => {
    void loadProject();
  }, [loadProject]);

  const handleUploadMoreDocs = async (event: ChangeEvent<HTMLInputElement>) => {
    const fileList = event.target.files;
    if (!fileList || fileList.length === 0) return;

    setUploadingDocs(true);
    setActionError(null);
    try {
      const formData = new FormData();
      Array.from(fileList).forEach((file) => formData.append('files', file));

      const res = await fetch(`/api/projects/${projectId}/documents`, {
        method: 'POST',
        body: formData,
      });
      const data = (await res.json()) as {
        documents?: ProjectDocument[];
        error?: string;
      };
      if (!res.ok) {
        setActionError(data.error ?? 'Error al subir documentos.');
        return;
      }

      if (data.documents) {
        setDocuments((prev) => [...prev, ...data.documents!]);
        showToast({
          type: 'success',
          title: 'Documentos adjuntados',
          message: `Se procesaron ${data.documents.length} documento(s).`,
        });
      }
    } catch {
      setActionError('Error de red al subir documentos.');
    } finally {
      setUploadingDocs(false);
      event.target.value = '';
    }
  };

  const runStartGrill = async (
    selectedMode: GrillMode,
    reset: boolean,
    useFallback = false
  ) => {
    setActionError(null);
    setOfflineBanner(null);
    setCommitSuccessMessage(null);
    setAiLoadingLabel(
      useFallback
        ? 'Preparando ronda con plantilla offline...'
        : 'El Agente PO está analizando tu idea y documentos... esto puede tardar 15–45s con modelos locales en CPU.'
    );

    try {
      const res = await fetch(`/api/projects/${projectId}/grill/start`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          mode: selectedMode,
          reset,
          useFallback,
        }),
      });
      const data = (await res.json()) as {
        session?: GrillSession;
        error?: string;
        code?: string;
      };

      if (res.status === 503 || data.code === 'AI_OFFLINE') {
        setOfflineBanner({
          message:
            data.error ??
            'El modelo local de Ollama/LM Studio está offline o no respondió.',
          pending: { type: 'start', mode: selectedMode, reset },
        });
        return;
      }

      if (!res.ok || !data.session) {
        setActionError(data.error ?? 'No se pudo iniciar la sesión Grill-Me.');
        return;
      }

      setSession(data.session);
      setDraft(data.session.draftBacklog);
      setAnswersByQuestion({});
      setSelectedOptionsByQuestion({});
      setDraftTrash([]);
    } catch {
      setActionError('Error de red al iniciar el PO Grill-Me.');
    } finally {
      setAiLoadingLabel(null);
    }
  };

  const runAnswerGrill = async (
    sessionId: string,
    answers: GrillAnswer[],
    useFallback = false
  ) => {
    setActionError(null);
    setOfflineBanner(null);
    setAiLoadingLabel(
      useFallback
        ? 'Procesando respuestas con plantilla offline...'
        : 'El Agente PO está evaluando tus respuestas... esto puede tardar 15–45s con modelos locales en CPU.'
    );

    try {
      const res = await fetch(`/api/projects/${projectId}/grill/answer`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          sessionId,
          answers,
          useFallback,
        }),
      });
      const data = (await res.json()) as {
        session?: GrillSession;
        error?: string;
        code?: string;
      };

      if (res.status === 503 || data.code === 'AI_OFFLINE') {
        setOfflineBanner({
          message:
            data.error ??
            'Tus respuestas quedaron guardadas, pero la IA local no respondió.',
          pending: { type: 'answer', sessionId, answers },
        });
        return;
      }

      if (!res.ok || !data.session) {
        setActionError(data.error ?? 'Error al enviar respuestas al PO.');
        return;
      }

      setSession(data.session);
      setAnswersByQuestion({});
      setSelectedOptionsByQuestion({});
    } catch {
      setActionError('Error de red al enviar las respuestas al PO.');
    } finally {
      setAiLoadingLabel(null);
    }
  };

  const runGenerateBacklog = async (
    sessionId?: string,
    useFallback = false
  ) => {
    setActionError(null);
    setOfflineBanner(null);
    setAiLoadingLabel(
      useFallback
        ? 'Generando Backlog borrador con plantilla offline...'
        : 'El Agente PO está sintetizando Épicas, User Stories y Tasks en horas... esto puede tardar 20–60s en CPU.'
    );

    try {
      const res = await fetch(`/api/projects/${projectId}/grill/generate`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          sessionId,
          useFallback,
        }),
      });
      const data = (await res.json()) as {
        session?: GrillSession;
        draft?: BacklogDraft;
        error?: string;
        code?: string;
      };

      if (res.status === 503 || data.code === 'AI_OFFLINE') {
        setOfflineBanner({
          message:
            data.error ??
            'No se pudo generar el Backlog porque el proveedor de IA local está offline.',
          pending: { type: 'generate', sessionId },
        });
        return;
      }

      if (!res.ok || !data.draft) {
        setActionError(data.error ?? 'Error al generar el Backlog.');
        return;
      }

      if (data.session) {
        setSession(data.session);
      }
      setDraft(data.draft);
      setDraftTrash([]);
      showToast({
        type: 'success',
        title: 'Borrador de Backlog listo',
        message: 'Ya puedes editar, eliminar o añadir épicas, historias y tasks.',
      });
    } catch {
      setActionError('Error de red al generar el Backlog.');
    } finally {
      setAiLoadingLabel(null);
    }
  };

  const handleRetryPending = async (useFallback: boolean) => {
    if (!offlineBanner) return;
    const { pending } = offlineBanner;
    if (pending.type === 'start') {
      await runStartGrill(pending.mode, pending.reset, useFallback);
    } else if (pending.type === 'answer') {
      await runAnswerGrill(pending.sessionId, pending.answers, useFallback);
    } else {
      await runGenerateBacklog(pending.sessionId, useFallback);
    }
  };

  const handleSubmitCurrentAnswers = async () => {
    if (!session || session.messages.length === 0) return;
    const latestRound = session.messages[session.messages.length - 1];
    const missing = latestRound.questions.filter(
      (q) => !(answersByQuestion[q.id] ?? '').trim()
    );
    if (missing.length > 0) {
      setActionError(
        `Responde todas las preguntas antes de continuar (faltan ${missing.length}). Puedes hacer clic en los chips sugeridos para rellenar más rápido.`
      );
      return;
    }

    const answers: GrillAnswer[] = latestRound.questions.map((q) => ({
      questionId: q.id,
      question: q.question,
      answer: (answersByQuestion[q.id] ?? '').trim(),
    }));

    await runAnswerGrill(session.id, answers, false);
  };

  const toggleSuggestedOption = (questionId: string, option: string) => {
    const currentSelected = selectedOptionsByQuestion[questionId] ?? [];
    const currentText = answersByQuestion[questionId] ?? '';
    const isAlreadySelected = currentSelected.includes(option);

    if (isAlreadySelected) {
      const nextSelected = currentSelected.filter((item) => item !== option);
      setSelectedOptionsByQuestion((prev) => ({
        ...prev,
        [questionId]: nextSelected,
      }));
      setAnswersByQuestion((prev) => ({
        ...prev,
        [questionId]: removeOptionFromAnswer(prev[questionId] ?? '', option),
      }));
      return;
    }

    setSelectedOptionsByQuestion((prev) => ({
      ...prev,
      [questionId]: [...currentSelected, option],
    }));
    const trimmed = currentText.trim();
    const nextText = !trimmed
      ? option
      : trimmed.includes(option)
        ? trimmed
        : `${trimmed}. ${option}`;
    setAnswersByQuestion((prev) => ({
      ...prev,
      [questionId]: nextText,
    }));
  };

  const clearQuestionAnswer = (questionId: string) => {
    setSelectedOptionsByQuestion((prev) => ({
      ...prev,
      [questionId]: [],
    }));
    setAnswersByQuestion((prev) => ({
      ...prev,
      [questionId]: '',
    }));
  };

  // --- Draft Backlog mutation & Trash helpers ---
  const pushDraftTrashEntry = (entry: DraftTrashEntry) => {
    setDraftTrash((prev) => [entry, ...prev]);
    showToast({
      type: 'warning',
      title: `Eliminado del borrador: ${entry.label}`,
      message: 'Puedes restaurarlo ahora o desde la Papelera del borrador.',
      action: {
        label: 'RESTAURAR',
        onClick: () => {
          entry.restore();
          setDraftTrash((prev) => prev.filter((item) => item.id !== entry.id));
          showToast({
            type: 'success',
            title: `Restaurado: ${entry.label}`,
          });
        },
      },
    });
  };

  const restoreFromDraftTrash = (trashId: string) => {
    const target = draftTrash.find((item) => item.id === trashId);
    if (!target) return;
    target.restore();
    setDraftTrash((prev) => prev.filter((item) => item.id !== trashId));
    showToast({
      type: 'success',
      title: `Restaurado: ${target.label}`,
    });
  };

  const updateEpic = (
    epicIndex: number,
    updater: (epic: BacklogDraftEpic) => BacklogDraftEpic
  ) => {
    setDraft((prev) => {
      if (!prev) return prev;
      return {
        ...prev,
        epics: prev.epics.map((ep, idx) =>
          idx === epicIndex ? updater(ep) : ep
        ),
      };
    });
  };

  const updateStory = (
    epicIndex: number,
    storyIndex: number,
    updater: (story: BacklogDraftStory) => BacklogDraftStory
  ) => {
    updateEpic(epicIndex, (epic) => ({
      ...epic,
      userStories: epic.userStories.map((st, idx) =>
        idx === storyIndex ? updater(st) : st
      ),
    }));
  };

  const updateTask = (
    epicIndex: number,
    storyIndex: number,
    taskIndex: number,
    updater: (task: BacklogDraftTask) => BacklogDraftTask
  ) => {
    updateStory(epicIndex, storyIndex, (story) => ({
      ...story,
      tasks: story.tasks.map((t, idx) => (idx === taskIndex ? updater(t) : t)),
    }));
  };

  const addEpicToDraft = () => {
    const nextIdx = (draft?.epics.length ?? 0) % BRUTAL_EPIC_COLORS.length;
    setDraft((prev) => {
      if (!prev) return prev;
      return {
        ...prev,
        epics: [
          ...prev.epics,
          {
            tempId: makeTempId('epic'),
            title: 'Nueva Épica',
            description: '',
            color: BRUTAL_EPIC_COLORS[nextIdx],
            userStories: [
              {
                tempId: makeTempId('story'),
                title: 'Nueva historia de usuario',
                description: '',
                acceptanceCriteria: ['Criterio de aceptación verificable'],
                storyPoints: 3,
                priority: 'medium',
                tasks: [
                  {
                    tempId: makeTempId('task'),
                    title: 'Implementar tarea inicial',
                    description: '',
                    priority: 'medium',
                    storyPoints: 2,
                    estimatedHours: 1,
                    estimatedMinutes: 60,
                    status: 'backlog',
                  },
                ],
              },
            ],
          },
        ],
      };
    });
  };

  const removeEpicFromDraft = (epicIndex: number) => {
    if (!draft) return;
    const removedEpic = draft.epics[epicIndex];
    if (!removedEpic) return;

    setDraft((prev) =>
      prev
        ? {
            ...prev,
            epics: prev.epics.filter((_, idx) => idx !== epicIndex),
          }
        : prev
    );

    const trashId = makeTempId('trash-epic');
    pushDraftTrashEntry({
      id: trashId,
      kind: 'epic',
      label: `Épica "${removedEpic.title || 'Sin título'}"`,
      restore: () => {
        setDraft((prev) => {
          if (!prev) return prev;
          if (prev.epics.some((ep) => ep.tempId === removedEpic.tempId)) {
            return prev;
          }
          const copy = [...prev.epics];
          const insertAt = Math.min(epicIndex, copy.length);
          copy.splice(insertAt, 0, removedEpic);
          return { ...prev, epics: copy };
        });
      },
    });
  };

  const addStoryToEpic = (epicIndex: number) => {
    updateEpic(epicIndex, (epic) => ({
      ...epic,
      userStories: [
        ...epic.userStories,
        {
          tempId: makeTempId('story'),
          title: 'Nueva historia de usuario',
          description: '',
          acceptanceCriteria: ['Criterio de aceptación verificable'],
          storyPoints: 3,
          priority: 'medium',
          tasks: [
            {
              tempId: makeTempId('task'),
              title: 'Implementar historia',
              description: '',
              priority: 'medium',
              storyPoints: 2,
              estimatedHours: 1,
              estimatedMinutes: 60,
              status: 'backlog',
            },
          ],
        },
      ],
    }));
  };

  const removeStoryFromEpic = (epicIndex: number, storyIndex: number) => {
    if (!draft) return;
    const parentEpic = draft.epics[epicIndex];
    const removedStory = parentEpic?.userStories[storyIndex];
    if (!parentEpic || !removedStory) return;

    setActionError(null);
    updateEpic(epicIndex, (epic) => ({
      ...epic,
      userStories: epic.userStories.filter((_, idx) => idx !== storyIndex),
    }));

    const trashId = makeTempId('trash-story');
    const parentEpicTempId = parentEpic.tempId;
    pushDraftTrashEntry({
      id: trashId,
      kind: 'story',
      label: `US "${removedStory.title || 'Sin título'}"`,
      restore: () => {
        setDraft((prev) => {
          if (!prev) return prev;
          const targetIdx = prev.epics.findIndex(
            (ep) => ep.tempId === parentEpicTempId
          );
          let nextEpics = [...prev.epics];
          if (targetIdx === -1) {
            // Re-create parent epic wrapper if epic was removed too
            const fallbackEpic: BacklogDraftEpic = {
              ...parentEpic,
              userStories: [removedStory],
            };
            nextEpics.push(fallbackEpic);
            return { ...prev, epics: nextEpics };
          }
          nextEpics = nextEpics.map((ep, idx) => {
            if (idx !== targetIdx) return ep;
            if (ep.userStories.some((s) => s.tempId === removedStory.tempId)) {
              return ep;
            }
            const nextStories = [...ep.userStories];
            nextStories.splice(
              Math.min(storyIndex, nextStories.length),
              0,
              removedStory
            );
            return { ...ep, userStories: nextStories };
          });
          return { ...prev, epics: nextEpics };
        });
      },
    });
  };

  const addTaskToStory = (epicIndex: number, storyIndex: number) => {
    updateStory(epicIndex, storyIndex, (story) => ({
      ...story,
      tasks: [
        ...story.tasks,
        {
          tempId: makeTempId('task'),
          title: 'Nueva tarea técnica',
          description: '',
          priority: story.priority,
          storyPoints: 2,
          estimatedHours: 0.5,
          estimatedMinutes: 30,
          status: 'backlog',
        },
      ],
    }));
  };

  const removeTaskFromStory = (
    epicIndex: number,
    storyIndex: number,
    taskIndex: number
  ) => {
    if (!draft) return;
    const parentEpic = draft.epics[epicIndex];
    const parentStory = parentEpic?.userStories[storyIndex];
    const removedTask = parentStory?.tasks[taskIndex];
    if (!parentEpic || !parentStory || !removedTask) return;

    setActionError(null);
    updateStory(epicIndex, storyIndex, (story) => ({
      ...story,
      tasks: story.tasks.filter((_, idx) => idx !== taskIndex),
    }));

    const trashId = makeTempId('trash-task');
    const parentEpicTempId = parentEpic.tempId;
    const parentStoryTempId = parentStory.tempId;
    pushDraftTrashEntry({
      id: trashId,
      kind: 'task',
      label: `Task "${removedTask.title || 'Sin título'}"`,
      restore: () => {
        setDraft((prev) => {
          if (!prev) return prev;
          const nextEpics = prev.epics.map((ep) => {
            if (ep.tempId !== parentEpicTempId) return ep;
            return {
              ...ep,
              userStories: ep.userStories.map((st) => {
                if (st.tempId !== parentStoryTempId) return st;
                if (st.tasks.some((t) => t.tempId === removedTask.tempId)) {
                  return st;
                }
                const nextTasks = [...st.tasks];
                nextTasks.splice(
                  Math.min(taskIndex, nextTasks.length),
                  0,
                  removedTask
                );
                return { ...st, tasks: nextTasks };
              }),
            };
          });
          return { ...prev, epics: nextEpics };
        });
      },
    });
  };

  // --- Saved SQLite Backlog Soft-Delete & Restore ---
  const handleRestoreSavedItem = async (
    kind: 'epic' | 'story' | 'task',
    id: string,
    label: string
  ) => {
    const endpoint =
      kind === 'epic'
        ? `/api/epics/${id}/restore`
        : kind === 'story'
          ? `/api/stories/${id}/restore`
          : `/api/tasks/${id}/restore`;
    setSavedBusyKey(`${kind}-${id}`);
    try {
      const res = await fetch(endpoint, { method: 'POST' });
      const data = (await res.json()) as {
        error?: string;
        restoredToTodo?: boolean;
      };
      if (!res.ok) {
        showToast({
          type: 'error',
          title: `No se pudo restaurar ${label}`,
          message: data.error,
        });
        return;
      }
      showToast({
        type: 'success',
        title: `Restaurado: ${label}`,
        message: data.restoredToTodo
          ? 'El WIP en progreso estaba lleno, por lo que se restauró en To Do.'
          : undefined,
      });
      await loadProject();
    } catch {
      showToast({
        type: 'error',
        title: 'Error de red al restaurar elemento',
      });
    } finally {
      setSavedBusyKey(null);
    }
  };

  const handleDeleteSavedItem = async (
    kind: 'epic' | 'story' | 'task',
    id: string,
    label: string
  ) => {
    const endpoint =
      kind === 'epic'
        ? `/api/epics/${id}`
        : kind === 'story'
          ? `/api/stories/${id}`
          : `/api/tasks/${id}`;
    setSavedBusyKey(`${kind}-${id}`);
    try {
      const res = await fetch(endpoint, { method: 'DELETE' });
      const data = (await res.json()) as { error?: string };
      if (!res.ok) {
        showToast({
          type: 'error',
          title: `No se pudo eliminar ${label}`,
          message: data.error,
        });
        return;
      }
      await loadProject();
      showToast({
        type: 'warning',
        title: `${label} movido a la papelera`,
        message: 'Puedes deshacer esta eliminación inmediatamente.',
        action: {
          label: 'RESTAURAR',
          onClick: () => handleRestoreSavedItem(kind, id, label),
        },
      });
    } catch {
      showToast({
        type: 'error',
        title: 'Error de red al eliminar elemento',
      });
    } finally {
      setSavedBusyKey(null);
    }
  };

  const handleCommitBacklog = async () => {
    if (!draft) return;
    setActionError(null);

    if (!draft.sprintGoal.trim()) {
      setActionError('El Sprint Goal no puede quedar vacío.');
      return;
    }

    if (draft.epics.length === 0) {
      setActionError(
        'Debes conservar o añadir al menos 1 Épica antes de enviar al Kanban.'
      );
      return;
    }

    for (const epic of draft.epics) {
      if (!epic.title.trim()) {
        setActionError('Todas las Épicas deben tener un título.');
        return;
      }
      if (epic.userStories.length === 0) {
        setActionError(
          `La épica "${epic.title}" necesita al menos 1 Historia de Usuario (o elimínala).`
        );
        return;
      }
      for (const story of epic.userStories) {
        if (!story.title.trim()) {
          setActionError('Todas las Historias de Usuario deben tener título.');
          return;
        }
        if (story.tasks.length === 0) {
          setActionError(
            `La historia "${story.title}" necesita al menos 1 Task (o elimínala).`
          );
          return;
        }
        for (const task of story.tasks) {
          if (!task.title.trim()) {
            setActionError('Todas las Tasks deben tener un título válido.');
            return;
          }
        }
      }
    }

    setCommitting(true);
    try {
      const normalizedDraft: BacklogDraft = {
        ...draft,
        epics: draft.epics.map((ep) => ({
          ...ep,
          userStories: ep.userStories.map((st) => ({
            ...st,
            tasks: st.tasks.map((t) => {
              const hours = getTaskDraftHours(t);
              return {
                ...t,
                estimatedHours: hours,
                estimatedMinutes: Math.max(5, Math.round(hours * 60)),
              };
            }),
          })),
        })),
      };

      const res = await fetch(`/api/projects/${projectId}/grill/commit`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          sessionId: session?.id,
          draft: normalizedDraft,
        }),
      });
      const data = (await res.json()) as {
        tasks?: Task[];
        error?: string;
      };
      if (!res.ok) {
        setActionError(
          data.error ?? 'No se pudo volcar el Backlog al Kanban.'
        );
        return;
      }

      const createdCount = data.tasks?.length ?? 0;
      setCommitSuccessMessage(
        `¡Backlog volcado! Se crearon ${createdCount} tareas. Abriendo Kanban...`
      );
      showToast({
        type: 'success',
        title: 'Backlog enviado al Kanban',
        message: `Se persistieron ${createdCount} tareas en SQLite.`,
      });
      router.push(`/kanban?projectId=${projectId}`);
    } catch {
      setActionError('Error de red al confirmar el Backlog.');
    } finally {
      setCommitting(false);
    }
  };

  if (loadingPage) {
    return (
      <div role="status" className="space-y-6">
        <span className="sr-only">
          Cargando proyecto y sesión PO Grill-Me...
        </span>
        <BrutalSkeleton variant="card" className="min-h-[200px]" />
        <BrutalSkeleton variant="card" className="min-h-[260px]" />
        <BrutalSkeleton variant="card" className="min-h-[360px]" />
      </div>
    );
  }

  if (pageError || !project) {
    return (
      <div className="brutal-card space-y-4 bg-[var(--accent-coral)] p-6 text-[#0D0D0D]">
        <h1 className="text-xl font-extrabold">
          {pageError ?? 'Proyecto no encontrado'}
        </h1>
        <Link href="/" className="brutal-btn bg-[#FFFFFF] text-sm text-[#0D0D0D]">
          Volver al Dashboard
        </Link>
      </div>
    );
  }

  const contextMeta = CONTEXT_TAG_META[project.contextTag];
  const priorityMeta = PRIORITY_META[project.priority];
  const latestRound =
    session && session.messages.length > 0
      ? session.messages[session.messages.length - 1]
      : null;
  const previousRounds =
    session && session.messages.length > 1
      ? session.messages.slice(0, -1)
      : [];
  const waitingForUserAnswers =
    Boolean(latestRound) &&
    latestRound!.questions.length > 0 &&
    latestRound!.answers.length === 0 &&
    session?.status !== 'committed';
  const isReadyToGenerate =
    session?.status === 'ready' || Boolean(latestRound?.readyForBacklog);

  const savedTrashCount =
    savedTrash.epics.length +
    savedTrash.userStories.length +
    savedTrash.tasks.length;
  const hasSavedSection =
    savedEpics.length > 0 ||
    savedStories.length > 0 ||
    savedTasks.length > 0 ||
    savedTrashCount > 0;

  return (
    <div className="space-y-6">
      {/* Top project summary */}
      <section className="brutal-card-lg p-5 sm:p-6">
        <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
          <div className="space-y-2">
            <div className="flex flex-wrap items-center gap-2">
              <span
                className="brutal-badge text-[#0D0D0D]"
                style={{ backgroundColor: contextMeta.color }}
              >
                {contextMeta.label}
              </span>
              <span
                className="brutal-badge text-[#0D0D0D]"
                style={{ backgroundColor: priorityMeta.color }}
              >
                Prioridad {priorityMeta.label}
              </span>
              <span className="brutal-badge bg-[var(--bg-surface-muted)]">
                WIP {wipSummary?.inProgressCount ?? project.inProgressCount} /{' '}
                {project.wipLimit}
              </span>
              {savedTasks.length > 0 && (
                <span className="brutal-badge bg-[var(--accent-lime)] text-[#0D0D0D]">
                  {savedTasks.length} tareas en Kanban
                </span>
              )}
            </div>
            <h1 className="text-2xl font-extrabold sm:text-3xl">
              {project.name}
            </h1>
            <p className="max-w-3xl text-sm brutal-text-muted">
              {project.description}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            {savedTasks.length > 0 && (
              <Link
                href={`/kanban?projectId=${project.id}`}
                className="brutal-btn brutal-btn-cyan text-sm"
              >
                <Kanban className="h-4 w-4" />
                <span>Abrir Kanban ({savedTasks.length})</span>
              </Link>
            )}
            <button
              type="button"
              onClick={() => extraDocInputRef.current?.click()}
              disabled={uploadingDocs}
              className="brutal-btn brutal-btn-secondary text-sm"
            >
              {uploadingDocs ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <Upload className="h-4 w-4" />
              )}
              <span>Subir más docs</span>
            </button>
            <input
              ref={extraDocInputRef}
              type="file"
              multiple
              accept=".md,.txt,.pdf,text/markdown,text/plain,application/pdf"
              onChange={handleUploadMoreDocs}
              className="hidden"
            />
          </div>
        </div>

        {/* Attached docs collapsible preview */}
        {documents.length > 0 && (
          <div className="mt-5 space-y-2 border-t-2 border-[var(--border-color)] pt-4">
            <p className="font-mono text-xs font-bold uppercase brutal-text-muted">
              Documentos adjuntos ({documents.length})
            </p>
            <div className="grid gap-2 sm:grid-cols-2">
              {documents.map((doc) => {
                const isOpen = Boolean(expandedDocs[doc.id]);
                return (
                  <div
                    key={doc.id}
                    className="border-2 border-[var(--border-color)] bg-[var(--bg-surface-muted)] p-3"
                  >
                    <button
                      type="button"
                      onClick={() =>
                        setExpandedDocs((prev) => ({
                          ...prev,
                          [doc.id]: !isOpen,
                        }))
                      }
                      className="flex w-full items-center justify-between gap-2 text-left"
                    >
                      <div className="flex min-w-0 items-center gap-2">
                        <FileText className="h-4 w-4 shrink-0" />
                        <span className="truncate font-mono text-xs font-bold">
                          {doc.filename}
                        </span>
                        <span className="font-mono text-[11px] brutal-text-muted">
                          ({formatBytes(doc.sizeBytes)})
                        </span>
                      </div>
                      {isOpen ? (
                        <ChevronUp className="h-4 w-4 shrink-0" />
                      ) : (
                        <ChevronDown className="h-4 w-4 shrink-0" />
                      )}
                    </button>
                    {isOpen && (
                      <pre className="mt-2 max-h-48 overflow-auto whitespace-pre-wrap border-t-2 border-[var(--border-color)] pt-2 font-mono text-[11px]">
                        {doc.extractedText || '(Sin texto extraído)'}
                      </pre>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        )}
      </section>

      {/* Saved SQLite Backlog & Trash Management */}
      {hasSavedSection && (
        <section className="brutal-card-lg bg-[var(--bg-surface-muted)] p-5">
          <button
            type="button"
            onClick={() => setSavedBacklogOpen((prev) => !prev)}
            className="flex w-full flex-wrap items-center justify-between gap-2 text-left"
          >
            <div className="flex flex-wrap items-center gap-2">
              <span className="brutal-badge bg-[#0D0D0D] text-[#FFE500]">
                SQLITE PERSISTIDO
              </span>
              <h2 className="text-lg font-extrabold">
                Backlog Guardado y Papelera
              </h2>
              <span className="brutal-badge bg-[var(--bg-surface)]">
                {savedEpics.length} Épicas · {savedStories.length} US ·{' '}
                {savedTasks.length} Tasks
              </span>
              {savedTrashCount > 0 && (
                <span className="brutal-badge bg-[var(--accent-coral)] text-[#0D0D0D]">
                  Papelera ({savedTrashCount})
                </span>
              )}
            </div>
            {savedBacklogOpen ? (
              <ChevronUp className="h-5 w-5" />
            ) : (
              <ChevronDown className="h-5 w-5" />
            )}
          </button>

          {savedBacklogOpen && (
            <div className="mt-4 space-y-5 border-t-2 border-[var(--border-color)] pt-4">
              {/* Saved Epics, Stories, Tasks */}
              <div className="grid gap-4 lg:grid-cols-3">
                {/* Saved Epics */}
                <div className="border-2 border-[var(--border-color)] bg-[var(--bg-surface)] p-3.5 space-y-2.5">
                  <p className="font-mono text-xs font-bold uppercase">
                    Épicas Guardadas ({savedEpics.length})
                  </p>
                  {savedEpics.length === 0 ? (
                    <p className="text-xs brutal-text-muted">
                      Sin épicas activas.
                    </p>
                  ) : (
                    <div className="space-y-2 max-h-64 overflow-y-auto pr-1">
                      {savedEpics.map((ep) => (
                        <div
                          key={ep.id}
                          className="flex items-start justify-between gap-2 border-2 border-[var(--border-color)] bg-[var(--bg-surface-muted)] p-2.5"
                        >
                          <div className="min-w-0">
                            <span
                              className="brutal-badge text-[10px]"
                              style={{
                                backgroundColor: ep.color || '#FFE500',
                                color: getContrastInk(ep.color || '#FFE500'),
                              }}
                            >
                              {ep.code}
                            </span>
                            <p className="mt-1 text-xs font-bold leading-snug">
                              {ep.title}
                            </p>
                          </div>
                          <button
                            type="button"
                            disabled={savedBusyKey === `epic-${ep.id}`}
                            onClick={() =>
                              void handleDeleteSavedItem(
                                'epic',
                                ep.id,
                                `${ep.code} (${ep.title})`
                              )
                            }
                            aria-label={`Eliminar épica ${ep.code}`}
                            className="brutal-btn brutal-btn-danger shrink-0 px-2 py-1 text-[11px]"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                {/* Saved User Stories */}
                <div className="border-2 border-[var(--border-color)] bg-[var(--bg-surface)] p-3.5 space-y-2.5">
                  <p className="font-mono text-xs font-bold uppercase">
                    User Stories Guardadas ({savedStories.length})
                  </p>
                  {savedStories.length === 0 ? (
                    <p className="text-xs brutal-text-muted">
                      Sin historias activas.
                    </p>
                  ) : (
                    <div className="space-y-2 max-h-64 overflow-y-auto pr-1">
                      {savedStories.map((st) => (
                        <div
                          key={st.id}
                          className="flex items-start justify-between gap-2 border-2 border-[var(--border-color)] bg-[var(--bg-surface-muted)] p-2.5"
                        >
                          <div className="min-w-0">
                            <div className="flex flex-wrap items-center gap-1">
                              <span className="brutal-badge bg-[var(--accent-cyan)] text-[#0D0D0D] text-[10px]">
                                {st.code}
                              </span>
                              <span className="brutal-badge bg-[var(--accent-yellow)] text-[#0D0D0D] text-[10px]">
                                {st.storyPoints} SP
                              </span>
                            </div>
                            <p className="mt-1 text-xs font-bold leading-snug">
                              {st.title}
                            </p>
                          </div>
                          <button
                            type="button"
                            disabled={savedBusyKey === `story-${st.id}`}
                            onClick={() =>
                              void handleDeleteSavedItem(
                                'story',
                                st.id,
                                `${st.code} (${st.title})`
                              )
                            }
                            aria-label={`Eliminar historia ${st.code}`}
                            className="brutal-btn brutal-btn-danger shrink-0 px-2 py-1 text-[11px]"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                {/* Saved Tasks */}
                <div className="border-2 border-[var(--border-color)] bg-[var(--bg-surface)] p-3.5 space-y-2.5">
                  <p className="font-mono text-xs font-bold uppercase">
                    Tasks Guardadas ({savedTasks.length})
                  </p>
                  {savedTasks.length === 0 ? (
                    <p className="text-xs brutal-text-muted">
                      Sin tareas activas.
                    </p>
                  ) : (
                    <div className="space-y-2 max-h-64 overflow-y-auto pr-1">
                      {savedTasks.map((task) => (
                        <div
                          key={task.id}
                          className="flex items-start justify-between gap-2 border-2 border-[var(--border-color)] bg-[var(--bg-surface-muted)] p-2.5"
                        >
                          <div className="min-w-0">
                            <div className="flex flex-wrap items-center gap-1">
                              <span className="brutal-badge bg-[#0D0D0D] text-[#FFE500] text-[10px]">
                                {task.code}
                              </span>
                              <span className="brutal-badge bg-[var(--bg-surface)] text-[10px]">
                                {task.columnLabel ||
                                  TASK_STATUS_LABEL[task.status]}
                              </span>
                              <span className="brutal-badge bg-[var(--accent-lime)] text-[#0D0D0D] text-[10px]">
                                {formatHours(
                                  task.estimatedHours,
                                  task.estimatedMinutes
                                )}
                              </span>
                            </div>
                            <p className="mt-1 text-xs font-bold leading-snug">
                              {task.title}
                            </p>
                          </div>
                          <button
                            type="button"
                            disabled={savedBusyKey === `task-${task.id}`}
                            onClick={() =>
                              void handleDeleteSavedItem(
                                'task',
                                task.id,
                                `${task.code} (${task.title})`
                              )
                            }
                            aria-label={`Eliminar task ${task.code}`}
                            className="brutal-btn brutal-btn-danger shrink-0 px-2 py-1 text-[11px]"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>

              {/* Saved SQLite Trash */}
              {savedTrashCount > 0 && (
                <div className="border-[3px] border-[var(--border-color)] bg-[var(--bg-surface)] p-4 space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <p className="font-mono text-xs font-extrabold uppercase">
                      Papelera Guardada en SQLite ({savedTrashCount})
                    </p>
                    <span className="font-mono text-[11px] brutal-text-muted">
                      Restaura elementos en cualquier momento
                    </span>
                  </div>

                  <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
                    {savedTrash.epics.map((ep) => (
                      <div
                        key={`trash-ep-${ep.id}`}
                        className="flex items-center justify-between gap-2 border-2 border-[var(--border-color)] bg-[var(--bg-surface-muted)] p-2.5"
                      >
                        <div className="min-w-0">
                          <span className="brutal-badge bg-[var(--accent-violet)] text-[#0D0D0D] text-[10px]">
                            ÉPICA · {ep.code}
                          </span>
                          <p className="mt-1 truncate text-xs font-bold">
                            {ep.title}
                          </p>
                        </div>
                        <button
                          type="button"
                          disabled={savedBusyKey === `epic-${ep.id}`}
                          onClick={() =>
                            void handleRestoreSavedItem(
                              'epic',
                              ep.id,
                              `${ep.code} (${ep.title})`
                            )
                          }
                          className="brutal-btn brutal-btn-lime shrink-0 px-2.5 py-1 text-[11px]"
                        >
                          <RotateCcw className="h-3 w-3" />
                          <span>Restaurar</span>
                        </button>
                      </div>
                    ))}

                    {savedTrash.userStories.map((st) => (
                      <div
                        key={`trash-st-${st.id}`}
                        className="flex items-center justify-between gap-2 border-2 border-[var(--border-color)] bg-[var(--bg-surface-muted)] p-2.5"
                      >
                        <div className="min-w-0">
                          <span className="brutal-badge bg-[var(--accent-cyan)] text-[#0D0D0D] text-[10px]">
                            US · {st.code}
                          </span>
                          <p className="mt-1 truncate text-xs font-bold">
                            {st.title}
                          </p>
                        </div>
                        <button
                          type="button"
                          disabled={savedBusyKey === `story-${st.id}`}
                          onClick={() =>
                            void handleRestoreSavedItem(
                              'story',
                              st.id,
                              `${st.code} (${st.title})`
                            )
                          }
                          className="brutal-btn brutal-btn-lime shrink-0 px-2.5 py-1 text-[11px]"
                        >
                          <RotateCcw className="h-3 w-3" />
                          <span>Restaurar</span>
                        </button>
                      </div>
                    ))}

                    {savedTrash.tasks.map((t) => (
                      <div
                        key={`trash-t-${t.id}`}
                        className="flex items-center justify-between gap-2 border-2 border-[var(--border-color)] bg-[var(--bg-surface-muted)] p-2.5"
                      >
                        <div className="min-w-0">
                          <span className="brutal-badge bg-[#0D0D0D] text-[#FFE500] text-[10px]">
                            TASK · {t.code}
                          </span>
                          <p className="mt-1 truncate text-xs font-bold">
                            {t.title}
                          </p>
                        </div>
                        <button
                          type="button"
                          disabled={savedBusyKey === `task-${t.id}`}
                          onClick={() =>
                            void handleRestoreSavedItem(
                              'task',
                              t.id,
                              `${t.code} (${t.title})`
                            )
                          }
                          className="brutal-btn brutal-btn-lime shrink-0 px-2.5 py-1 text-[11px]"
                        >
                          <RotateCcw className="h-3 w-3" />
                          <span>Restaurar</span>
                        </button>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}
        </section>
      )}

      {/* Mode & Start / Restart bar */}
      <section className="brutal-card bg-[var(--bg-surface-muted)] p-4 sm:p-5">
        <div className="flex flex-col gap-4 md:flex-row md:items-center md:justify-between">
          <div>
            <p className="font-mono text-xs font-bold uppercase brutal-text-muted">
              Modo de entrevista del Agente Product Owner
            </p>
            <div className="mt-2 flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => setMode('fast')}
                className={`brutal-btn px-3.5 py-2 text-xs sm:text-sm ${
                  mode === 'fast'
                    ? 'bg-[var(--accent-cyan)] text-[#0D0D0D]'
                    : 'brutal-btn-secondary'
                }`}
              >
                Rápido (1–2 rondas)
              </button>
              <button
                type="button"
                onClick={() => setMode('exhaustive')}
                className={`brutal-btn px-3.5 py-2 text-xs sm:text-sm ${
                  mode === 'exhaustive'
                    ? 'bg-[var(--accent-violet)] text-[#0D0D0D]'
                    : 'brutal-btn-secondary'
                }`}
              >
                Exhaustivo (hasta 6 rondas)
              </button>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            {!session || session.messages.length === 0 ? (
              <button
                type="button"
                disabled={Boolean(aiLoadingLabel)}
                onClick={() => void runStartGrill(mode, false, false)}
                className="brutal-btn brutal-btn-primary px-5 py-3 text-sm sm:text-base"
              >
                <Sparkles className="h-5 w-5" />
                <span>Iniciar PO Grill-Me →</span>
              </button>
            ) : (
              <>
                <button
                  type="button"
                  disabled={Boolean(aiLoadingLabel)}
                  onClick={() => void runStartGrill(mode, true, false)}
                  className="brutal-btn brutal-btn-secondary text-xs sm:text-sm"
                >
                  <RefreshCw className="h-4 w-4" />
                  <span>
                    Reiniciar Grill-Me (
                    {mode === 'fast' ? 'Rápido' : 'Exhaustivo'})
                  </span>
                </button>
                <button
                  type="button"
                  disabled={Boolean(aiLoadingLabel)}
                  onClick={() => void runGenerateBacklog(session.id, false)}
                  className={`brutal-btn text-xs sm:text-sm ${
                    isReadyToGenerate
                      ? 'brutal-btn-lime'
                      : 'brutal-btn-primary'
                  }`}
                >
                  <Layers className="h-4 w-4" />
                  <span>
                    {draft ? 'Regenerar Backlog' : 'Generar Backlog ahora'}
                  </span>
                </button>
              </>
            )}
          </div>
        </div>
      </section>

      {/* Loading feedback banner for local CPU models */}
      {aiLoadingLabel && (
        <div
          role="status"
          className="brutal-card flex items-center gap-4 bg-[var(--accent-yellow)] p-5 text-[#0D0D0D]"
        >
          <Loader2
            className="h-7 w-7 shrink-0 animate-spin"
            strokeWidth={2.5}
          />
          <div>
            <p className="font-mono text-xs font-bold uppercase">
              AGENTE PO EN EJECUCIÓN
            </p>
            <p className="text-sm font-bold sm:text-base">{aiLoadingLabel}</p>
          </div>
        </div>
      )}

      {/* AI Offline 503 Resilient Banner */}
      {offlineBanner && (
        <div
          role="alert"
          className="brutal-card-lg space-y-4 bg-[var(--accent-coral)] p-5 text-[#0D0D0D]"
        >
          <div className="flex items-start gap-3">
            <WifiOff className="mt-0.5 h-6 w-6 shrink-0" strokeWidth={2.5} />
            <div>
              <span className="brutal-badge bg-[#0D0D0D] text-[#FF5C8A]">
                IA LOCAL OFFLINE (HTTP 503)
              </span>
              <h2 className="mt-1.5 text-lg font-extrabold">
                El proveedor local de IA no está disponible
              </h2>
              <p className="mt-1 text-sm font-semibold">
                {offlineBanner.message}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <button
              type="button"
              disabled={Boolean(aiLoadingLabel)}
              onClick={() => void handleRetryPending(false)}
              className="brutal-btn bg-[#FFFFFF] text-sm text-[#0D0D0D]"
            >
              <RefreshCw className="h-4 w-4" />
              <span>Reintentar con Ollama/LM Studio</span>
            </button>
            <button
              type="button"
              disabled={Boolean(aiLoadingLabel)}
              onClick={() => void handleRetryPending(true)}
              className="brutal-btn bg-[#FFE500] text-sm text-[#0D0D0D]"
            >
              <Cpu className="h-4 w-4" />
              <span>Usar plantilla offline de prueba</span>
            </button>
            <Link
              href="/settings"
              className="brutal-btn bg-[#00E5FF] text-sm text-[#0D0D0D]"
            >
              Revisar Configuración IA
            </Link>
          </div>
        </div>
      )}

      {actionError && (
        <div
          role="alert"
          className="brutal-card flex items-start gap-3 bg-[var(--accent-coral)] p-4 text-[#0D0D0D]"
        >
          <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0" />
          <p className="text-sm font-bold">{actionError}</p>
        </div>
      )}

      {commitSuccessMessage && (
        <div
          role="status"
          className="brutal-card flex items-center gap-3 bg-[var(--accent-lime)] p-4 text-[#0D0D0D]"
        >
          <CheckCircle2 className="h-5 w-5 shrink-0" />
          <p className="text-sm font-bold">{commitSuccessMessage}</p>
        </div>
      )}

      {/* Interactive Grill-Me Rounds */}
      {session && latestRound && (
        <section className="space-y-4">
          {/* Progress & Clarity meter */}
          <div className="brutal-card p-5">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-2">
                <span className="brutal-badge bg-[var(--accent-yellow)] text-[#0D0D0D]">
                  Ronda {session.currentRound} / {session.maxRounds}
                </span>
                <span
                  className={`brutal-badge text-[#0D0D0D] ${
                    latestRound.source === 'ai'
                      ? 'bg-[var(--accent-lime)]'
                      : 'bg-[#E2E8F0]'
                  }`}
                >
                  <BlurIconSwap
                    active={latestRound.source === 'ai'}
                    on={Sparkles}
                    off={Cpu}
                    size={12}
                  />
                  {latestRound.source === 'ai'
                    ? `IA · ${latestRound.modelUsed}`
                    : 'Plantilla Fallback'}
                </span>
                {isReadyToGenerate && (
                  <span className="brutal-badge bg-[var(--accent-cyan)] text-[#0D0D0D]">
                    LISTO PARA GENERAR BACKLOG
                  </span>
                )}
              </div>

              <span className="font-mono text-sm font-bold">
                Claridad del PO: {Math.round(latestRound.confidencePercent)}%
              </span>
            </div>

            <div className="mt-3 h-4 w-full border-2 border-[var(--border-color)] bg-[var(--bg-surface-muted)]">
              <div
                className="h-full bg-[var(--accent-cyan)] transition-all"
                style={{
                  width: `${Math.min(
                    100,
                    Math.max(5, latestRound.confidencePercent)
                  )}%`,
                }}
              />
            </div>

            <p className="mt-3 text-sm font-medium">{latestRound.summary}</p>
          </div>

          {/* Collapsible previous rounds */}
          {previousRounds.length > 0 && (
            <div className="brutal-card-muted p-4">
              <button
                type="button"
                onClick={() => setShowHistory((prev) => !prev)}
                className="flex w-full items-center justify-between font-mono text-xs font-bold uppercase"
              >
                <span className="flex items-center gap-2">
                  <History className="h-4 w-4" />
                  <span>
                    Historial de rondas anteriores ({previousRounds.length})
                  </span>
                </span>
                {showHistory ? (
                  <ChevronUp className="h-4 w-4" />
                ) : (
                  <ChevronDown className="h-4 w-4" />
                )}
              </button>

              {showHistory && (
                <div className="mt-4 space-y-4 border-t-2 border-[var(--border-color)] pt-4">
                  {previousRounds.map((roundEntry) => (
                    <div
                      key={roundEntry.round}
                      className="border-2 border-[var(--border-color)] bg-[var(--bg-surface)] p-4"
                    >
                      <div className="mb-2 flex items-center justify-between font-mono text-xs font-bold">
                        <span>
                          Ronda {roundEntry.round} · Claridad{' '}
                          {roundEntry.confidencePercent}%
                        </span>
                        <span>{roundEntry.modelUsed}</span>
                      </div>
                      <p className="mb-3 text-xs brutal-text-muted">
                        {roundEntry.summary}
                      </p>
                      <div className="space-y-2">
                        {roundEntry.answers.map((ans) => (
                          <div
                            key={ans.questionId}
                            className="border-l-4 border-[var(--accent-cyan)] pl-3 text-xs"
                          >
                            <p className="font-bold">{ans.question}</p>
                            <p className="mt-0.5 brutal-text-muted">
                              → {ans.answer}
                            </p>
                          </div>
                        ))}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* Current round questions */}
          {waitingForUserAnswers && (
            <div className="space-y-4">
              {latestRound.questions.map((question, qIndex) => {
                const value = answersByQuestion[question.id] ?? '';
                const selectedChips =
                  selectedOptionsByQuestion[question.id] ?? [];
                const hasContent =
                  value.trim().length > 0 || selectedChips.length > 0;
                return (
                  <div key={question.id} className="brutal-card space-y-3 p-5">
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div className="flex items-start gap-3">
                        <span className="brutal-badge shrink-0 bg-[var(--accent-yellow)] px-2.5 py-1 text-sm text-[#0D0D0D]">
                          P{qIndex + 1}
                        </span>
                        <div>
                          <h3 className="text-base font-bold sm:text-lg">
                            {question.question}
                          </h3>
                          <p className="mt-1 text-xs brutal-text-muted">
                            Motivo del PO: {question.rationale}
                          </p>
                        </div>
                      </div>

                      {hasContent && (
                        <button
                          type="button"
                          onClick={() => clearQuestionAnswer(question.id)}
                          className="brutal-btn brutal-btn-secondary px-2.5 py-1 font-mono text-[11px]"
                        >
                          Limpiar
                        </button>
                      )}
                    </div>

                    {question.suggestedOptions.length > 0 && (
                      <div className="space-y-1.5">
                        <p className="font-mono text-[11px] font-bold uppercase brutal-text-muted">
                          Opciones rápidas sugeridas (clic para seleccionar o
                          deseleccionar):
                        </p>
                        <div className="flex flex-wrap gap-2">
                          {question.suggestedOptions.map((opt) => {
                            const selected = selectedChips.includes(opt);
                            return (
                              <button
                                key={opt}
                                type="button"
                                aria-pressed={selected}
                                onClick={() =>
                                  toggleSuggestedOption(question.id, opt)
                                }
                                className={`brutal-btn px-3 py-1.5 text-xs ${
                                  selected
                                    ? 'bg-[var(--accent-lime)] text-[#0D0D0D]'
                                    : 'brutal-btn-secondary'
                                }`}
                              >
                                {selected ? `✓ ${opt}` : opt}
                              </button>
                            );
                          })}
                        </div>
                      </div>
                    )}

                    <div>
                      <label
                        htmlFor={`answer-${question.id}`}
                        className="mb-1 block font-mono text-[11px] font-bold uppercase brutal-text-muted"
                      >
                        Tu respuesta personalizada
                      </label>
                      <textarea
                        id={`answer-${question.id}`}
                        rows={2}
                        value={value}
                        onChange={(e) => {
                          const nextVal = e.target.value;
                          setAnswersByQuestion((prev) => ({
                            ...prev,
                            [question.id]: nextVal,
                          }));
                          setSelectedOptionsByQuestion((prev) => ({
                            ...prev,
                            [question.id]: (prev[question.id] ?? []).filter(
                              (opt) => nextVal.includes(opt)
                            ),
                          }));
                        }}
                        placeholder="Escribe tu respuesta o selecciona chips arriba..."
                        className="brutal-input resize-y text-sm"
                      />
                    </div>
                  </div>
                );
              })}

              <div className="flex flex-wrap items-center justify-between gap-3">
                <button
                  type="button"
                  disabled={Boolean(aiLoadingLabel)}
                  onClick={() => void handleSubmitCurrentAnswers()}
                  className="brutal-btn brutal-btn-primary px-5 py-3 text-sm sm:text-base"
                >
                  <Send className="h-4 w-4" />
                  <span>Enviar respuestas al PO →</span>
                </button>

                <button
                  type="button"
                  disabled={Boolean(aiLoadingLabel)}
                  onClick={() => void runGenerateBacklog(session.id, false)}
                  className={`brutal-btn px-5 py-3 text-sm sm:text-base ${
                    isReadyToGenerate
                      ? 'brutal-btn-lime'
                      : 'brutal-btn-secondary'
                  }`}
                >
                  <Layers className="h-4 w-4" />
                  <span>Generar Backlog ahora</span>
                </button>
              </div>
            </div>
          )}

          {/* Round complete banner when answers already submitted and no draft yet */}
          {!waitingForUserAnswers && !draft && (
            <div className="brutal-card flex flex-col gap-4 bg-[var(--accent-lime)] p-5 text-[#0D0D0D] sm:flex-row sm:items-center sm:justify-between">
              <div>
                <p className="font-mono text-xs font-bold uppercase">
                  ENTREVISTA COMPLETADA
                </p>
                <p className="text-base font-bold">
                  El PO ya tiene contexto suficiente para construir el Sprint
                  Goal, Épicas, User Stories y Tasks en horas.
                </p>
              </div>
              <button
                type="button"
                disabled={Boolean(aiLoadingLabel)}
                onClick={() => void runGenerateBacklog(session.id, false)}
                className="brutal-btn shrink-0 bg-[#FFE500] px-5 py-3 text-sm text-[#0D0D0D]"
              >
                <Sparkles className="h-5 w-5" />
                <span>Generar Backlog ahora →</span>
              </button>
            </div>
          )}
        </section>
      )}

      {/* Visual Backlog Draft Editor */}
      {draft && (
        <section className="space-y-5 border-t-[3px] border-[var(--border-color)] pt-6">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <span className="brutal-badge bg-[var(--accent-yellow)] text-[#0D0D0D]">
                EDITOR VISUAL DE BACKLOG
              </span>
              <h2 className="mt-1 text-2xl font-extrabold">
                Revisa y ajusta tu Backlog antes de enviarlo al Kanban
              </h2>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {draft.generatedBy && (
                <span
                  className={`brutal-badge text-[#0D0D0D] ${
                    draft.generatedBy.source === 'ai'
                      ? 'bg-[var(--accent-lime)]'
                      : 'bg-[#E2E8F0]'
                  }`}
                >
                  {draft.generatedBy.source === 'ai'
                    ? `Generado por ${draft.generatedBy.model}`
                    : 'Plantilla Fallback'}
                </span>
              )}
              <button
                type="button"
                onClick={addEpicToDraft}
                className="brutal-btn brutal-btn-cyan text-xs"
              >
                <Plus className="h-4 w-4" />
                <span>+ Añadir Épica</span>
              </button>
            </div>
          </div>

          {/* Sprint Goal */}
          <div className="brutal-card bg-[var(--bg-surface-muted)] p-5">
            <label
              htmlFor="draft-sprint-goal"
              className="mb-1.5 block font-mono text-xs font-bold uppercase"
            >
              Sprint Goal del Proyecto
            </label>
            <input
              id="draft-sprint-goal"
              type="text"
              value={draft.sprintGoal}
              onChange={(e) =>
                setDraft((prev) =>
                  prev ? { ...prev, sprintGoal: e.target.value } : prev
                )
              }
              className="brutal-input font-semibold"
            />
          </div>

          {/* Epics */}
          {draft.epics.length === 0 ? (
            <div className="brutal-card-muted p-6 text-center space-y-3">
              <p className="font-bold">
                Has eliminado todas las épicas del borrador.
              </p>
              <button
                type="button"
                onClick={addEpicToDraft}
                className="brutal-btn brutal-btn-primary text-sm"
              >
                <Plus className="h-4 w-4" />
                <span>+ Añadir Épica</span>
              </button>
            </div>
          ) : (
            <div className="space-y-6">
              {draft.epics.map((epic, epicIndex) => {
                const epicInk = getContrastInk(epic.color);
                return (
                  <div
                    key={epic.tempId}
                    className="brutal-card-lg space-y-5 p-5"
                  >
                    {/* Epic header */}
                    <div
                      className="border-[3px] border-[var(--border-color)] p-4"
                      style={{ backgroundColor: epic.color, color: epicInk }}
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="font-mono text-xs font-bold uppercase">
                          ÉPICA #{epicIndex + 1}
                        </span>
                        <div className="flex flex-wrap items-center gap-2">
                          <div className="flex flex-wrap items-center gap-1.5">
                            {BRUTAL_EPIC_COLORS.map((hex) => (
                              <button
                                key={hex}
                                type="button"
                                onClick={() =>
                                  updateEpic(epicIndex, (ep) => ({
                                    ...ep,
                                    color: hex,
                                  }))
                                }
                                aria-label={`Color ${hex}`}
                                className={`h-6 w-6 border-2 border-[#0D0D0D] ${
                                  epic.color === hex
                                    ? 'outline outline-2 outline-offset-1 outline-[#0D0D0D]'
                                    : ''
                                }`}
                                style={{ backgroundColor: hex }}
                              />
                            ))}
                          </div>
                          <button
                            type="button"
                            onClick={() => removeEpicFromDraft(epicIndex)}
                            className="brutal-btn brutal-btn-danger px-2.5 py-1 text-[11px]"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                            <span>Eliminar Épica</span>
                          </button>
                        </div>
                      </div>

                      <div className="mt-3 grid gap-3 md:grid-cols-2">
                        <input
                          type="text"
                          value={epic.title}
                          onChange={(e) =>
                            updateEpic(epicIndex, (ep) => ({
                              ...ep,
                              title: e.target.value,
                            }))
                          }
                          aria-label={`Título Épica ${epicIndex + 1}`}
                          className="brutal-input bg-[#FFFFFF] font-bold text-[#0D0D0D]"
                        />
                        <input
                          type="text"
                          value={epic.description}
                          onChange={(e) =>
                            updateEpic(epicIndex, (ep) => ({
                              ...ep,
                              description: e.target.value,
                            }))
                          }
                          placeholder="Descripción de la épica"
                          aria-label={`Descripción Épica ${epicIndex + 1}`}
                          className="brutal-input bg-[#FFFFFF] text-[#0D0D0D]"
                        />
                      </div>
                    </div>

                    {/* Stories */}
                    <div className="space-y-4">
                      {epic.userStories.map((story, storyIndex) => (
                        <div
                          key={story.tempId}
                          className="space-y-4 border-[3px] border-[var(--border-color)] bg-[var(--bg-surface-muted)] p-4"
                        >
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <span className="brutal-badge bg-[var(--accent-cyan)] text-[#0D0D0D]">
                              USER STORY {epicIndex + 1}.{storyIndex + 1}
                            </span>
                            <div className="flex flex-wrap items-center gap-2">
                              <label className="font-mono text-xs font-bold">
                                SP:
                                <select
                                  value={story.storyPoints}
                                  onChange={(e) =>
                                    updateStory(
                                      epicIndex,
                                      storyIndex,
                                      (st) => ({
                                        ...st,
                                        storyPoints: Number(e.target.value),
                                      })
                                    )
                                  }
                                  className="ml-1.5 border-2 border-[var(--border-color)] bg-[var(--bg-surface)] px-2 py-0.5 font-mono text-xs font-bold"
                                >
                                  {FIBONACCI_POINTS.map((pts) => (
                                    <option key={pts} value={pts}>
                                      {pts} SP
                                    </option>
                                  ))}
                                </select>
                              </label>

                              <label className="font-mono text-xs font-bold">
                                Prioridad:
                                <select
                                  value={story.priority}
                                  onChange={(e) =>
                                    updateStory(
                                      epicIndex,
                                      storyIndex,
                                      (st) => ({
                                        ...st,
                                        priority: e.target.value as Priority,
                                      })
                                    )
                                  }
                                  className="ml-1.5 border-2 border-[var(--border-color)] bg-[var(--bg-surface)] px-2 py-0.5 font-mono text-xs font-bold"
                                >
                                  {(
                                    Object.keys(PRIORITY_META) as Array<Priority>
                                  ).map((p) => (
                                    <option key={p} value={p}>
                                      {PRIORITY_META[p].label}
                                    </option>
                                  ))}
                                </select>
                              </label>

                              <button
                                type="button"
                                onClick={() =>
                                  removeStoryFromEpic(epicIndex, storyIndex)
                                }
                                className="brutal-btn brutal-btn-danger px-2.5 py-1 text-[11px]"
                              >
                                <Trash2 className="h-3 w-3" />
                                <span>Eliminar US</span>
                              </button>
                            </div>
                          </div>

                          <div className="grid gap-3 md:grid-cols-2">
                            <input
                              type="text"
                              value={story.title}
                              onChange={(e) =>
                                updateStory(epicIndex, storyIndex, (st) => ({
                                  ...st,
                                  title: e.target.value,
                                }))
                              }
                              placeholder="Título de la historia"
                              className="brutal-input font-bold"
                            />
                            <input
                              type="text"
                              value={story.description}
                              onChange={(e) =>
                                updateStory(epicIndex, storyIndex, (st) => ({
                                  ...st,
                                  description: e.target.value,
                                }))
                              }
                              placeholder="Como <rol>, quiero <funcionalidad>..."
                              className="brutal-input"
                            />
                          </div>

                          {/* Acceptance Criteria */}
                          <div className="space-y-2">
                            <div className="flex items-center justify-between">
                              <span className="font-mono text-[11px] font-bold uppercase brutal-text-muted">
                                Criterios de aceptación
                              </span>
                              <button
                                type="button"
                                onClick={() =>
                                  updateStory(epicIndex, storyIndex, (st) => ({
                                    ...st,
                                    acceptanceCriteria: [
                                      ...st.acceptanceCriteria,
                                      'Nuevo criterio de aceptación',
                                    ],
                                  }))
                                }
                                className="brutal-btn brutal-btn-secondary px-2 py-1 text-[11px]"
                              >
                                + Criterio
                              </button>
                            </div>
                            <div className="space-y-1.5">
                              {story.acceptanceCriteria.map(
                                (crit, critIndex) => (
                                  <div
                                    key={`${story.tempId}-crit-${critIndex}`}
                                    className="flex items-center gap-2"
                                  >
                                    <input
                                      type="text"
                                      value={crit}
                                      onChange={(e) =>
                                        updateStory(
                                          epicIndex,
                                          storyIndex,
                                          (st) => ({
                                            ...st,
                                            acceptanceCriteria:
                                              st.acceptanceCriteria.map(
                                                (c, idx) =>
                                                  idx === critIndex
                                                    ? e.target.value
                                                    : c
                                              ),
                                          })
                                        )
                                      }
                                      className="brutal-input py-1.5 text-xs"
                                    />
                                    <button
                                      type="button"
                                      onClick={() =>
                                        updateStory(
                                          epicIndex,
                                          storyIndex,
                                          (st) => ({
                                            ...st,
                                            acceptanceCriteria:
                                              st.acceptanceCriteria.filter(
                                                (_, idx) => idx !== critIndex
                                              ),
                                          })
                                        )
                                      }
                                      className="brutal-btn brutal-btn-danger px-2 py-1.5 text-xs"
                                      aria-label="Eliminar criterio"
                                    >
                                      <Trash2 className="h-3.5 w-3.5" />
                                    </button>
                                  </div>
                                )
                              )}
                            </div>
                          </div>

                          {/* Tasks */}
                          <div className="space-y-2.5 border-t-2 border-[var(--border-color)] pt-3">
                            <div className="flex items-center justify-between">
                              <span className="font-mono text-xs font-bold uppercase">
                                Tasks de la Historia ({story.tasks.length})
                              </span>
                              <button
                                type="button"
                                onClick={() =>
                                  addTaskToStory(epicIndex, storyIndex)
                                }
                                className="brutal-btn brutal-btn-cyan px-2.5 py-1 text-xs"
                              >
                                <Plus className="h-3.5 w-3.5" />
                                <span>+ Añadir Task</span>
                              </button>
                            </div>

                            {story.tasks.length === 0 ? (
                              <p className="border-2 border-dashed border-[var(--border-color)] p-3 font-mono text-xs brutal-text-muted">
                                Sin tasks. Añade al menos 1 task o restaura una
                                desde la papelera antes de enviar al Kanban.
                              </p>
                            ) : (
                              <div className="space-y-2.5">
                                {story.tasks.map((task, taskIndex) => {
                                  const hoursVal = getTaskDraftHours(task);
                                  return (
                                    <div
                                      key={task.tempId}
                                      className="space-y-2.5 border-2 border-[var(--border-color)] bg-[var(--bg-surface)] p-3"
                                    >
                                      <div className="flex flex-wrap items-center justify-between gap-2">
                                        <span className="font-mono text-[11px] font-bold brutal-text-muted">
                                          TASK #{taskIndex + 1} · {hoursVal}h
                                        </span>
                                        <button
                                          type="button"
                                          onClick={() =>
                                            removeTaskFromStory(
                                              epicIndex,
                                              storyIndex,
                                              taskIndex
                                            )
                                          }
                                          className="brutal-btn brutal-btn-danger px-2 py-1 text-[11px]"
                                        >
                                          <Trash2 className="h-3 w-3" />
                                          <span>Eliminar Task</span>
                                        </button>
                                      </div>

                                      <div className="grid gap-2.5 md:grid-cols-2">
                                        <input
                                          type="text"
                                          value={task.title}
                                          onChange={(e) =>
                                            updateTask(
                                              epicIndex,
                                              storyIndex,
                                              taskIndex,
                                              (t) => ({
                                                ...t,
                                                title: e.target.value,
                                              })
                                            )
                                          }
                                          placeholder="Título de la task"
                                          className="brutal-input py-1.5 text-sm font-semibold"
                                        />
                                        <input
                                          type="text"
                                          value={task.description}
                                          onChange={(e) =>
                                            updateTask(
                                              epicIndex,
                                              storyIndex,
                                              taskIndex,
                                              (t) => ({
                                                ...t,
                                                description: e.target.value,
                                              })
                                            )
                                          }
                                          placeholder="Detalle técnico de la task"
                                          className="brutal-input py-1.5 text-sm"
                                        />
                                      </div>

                                      <div className="grid gap-2.5 sm:grid-cols-3">
                                        <label className="font-mono text-[11px] font-bold">
                                          Story Points
                                          <select
                                            value={task.storyPoints}
                                            onChange={(e) =>
                                              updateTask(
                                                epicIndex,
                                                storyIndex,
                                                taskIndex,
                                                (t) => ({
                                                  ...t,
                                                  storyPoints: Number(
                                                    e.target.value
                                                  ),
                                                })
                                              )
                                            }
                                            className="brutal-input mt-1 py-1 font-mono text-xs"
                                          >
                                            {FIBONACCI_POINTS.map((pts) => (
                                              <option key={pts} value={pts}>
                                                {pts} SP
                                              </option>
                                            ))}
                                          </select>
                                        </label>

                                        <label className="font-mono text-[11px] font-bold">
                                          <span className="inline-flex items-center gap-1">
                                            <Clock className="h-3 w-3" />
                                            Horas estimadas (h)
                                          </span>
                                          <input
                                            type="number"
                                            step="0.5"
                                            min={0.25}
                                            max={100}
                                            value={hoursVal}
                                            onChange={(e) => {
                                              const raw = Number(
                                                e.target.value
                                              );
                                              const nextHours = Number.isFinite(
                                                raw
                                              )
                                                ? Math.max(
                                                    0.25,
                                                    Math.min(100, raw)
                                                  )
                                                : 0.5;
                                              updateTask(
                                                epicIndex,
                                                storyIndex,
                                                taskIndex,
                                                (t) => ({
                                                  ...t,
                                                  estimatedHours: nextHours,
                                                  estimatedMinutes: Math.max(
                                                    5,
                                                    Math.round(nextHours * 60)
                                                  ),
                                                })
                                              );
                                            }}
                                            className="brutal-input mt-1 py-1 font-mono text-xs"
                                          />
                                        </label>

                                        <label className="font-mono text-[11px] font-bold">
                                          Prioridad
                                          <select
                                            value={task.priority}
                                            onChange={(e) =>
                                              updateTask(
                                                epicIndex,
                                                storyIndex,
                                                taskIndex,
                                                (t) => ({
                                                  ...t,
                                                  priority: e.target
                                                    .value as Priority,
                                                })
                                              )
                                            }
                                            className="brutal-input mt-1 py-1 font-mono text-xs"
                                          >
                                            {(
                                              Object.keys(
                                                PRIORITY_META
                                              ) as Array<Priority>
                                            ).map((p) => (
                                              <option key={p} value={p}>
                                                {PRIORITY_META[p].label}
                                              </option>
                                            ))}
                                          </select>
                                        </label>
                                      </div>
                                    </div>
                                  );
                                })}
                              </div>
                            )}
                          </div>
                        </div>
                      ))}

                      <button
                        type="button"
                        onClick={() => addStoryToEpic(epicIndex)}
                        className="brutal-btn brutal-btn-secondary text-xs"
                      >
                        <Plus className="h-3.5 w-3.5" />
                        <span>+ Añadir Historia de Usuario a esta Épica</span>
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          {/* Collapsible Draft Trash Bar */}
          {draftTrash.length > 0 && (
            <div className="brutal-card bg-[var(--bg-surface-muted)] p-4">
              <button
                type="button"
                onClick={() => setDraftTrashOpen((prev) => !prev)}
                className="flex w-full items-center justify-between font-mono text-xs font-bold uppercase"
              >
                <span className="flex items-center gap-2">
                  <Trash2 className="h-4 w-4" />
                  <span>Papelera del borrador ({draftTrash.length})</span>
                </span>
                {draftTrashOpen ? (
                  <ChevronUp className="h-4 w-4" />
                ) : (
                  <ChevronDown className="h-4 w-4" />
                )}
              </button>

              {draftTrashOpen && (
                <div className="mt-3 space-y-2 border-t-2 border-[var(--border-color)] pt-3">
                  {draftTrash.map((entry) => (
                    <div
                      key={entry.id}
                      className="flex flex-wrap items-center justify-between gap-2 border-2 border-[var(--border-color)] bg-[var(--bg-surface)] px-3 py-2"
                    >
                      <div className="flex items-center gap-2">
                        <span className="brutal-badge bg-[var(--accent-yellow)] text-[#0D0D0D]">
                          {entry.kind.toUpperCase()}
                        </span>
                        <span className="text-xs font-bold">{entry.label}</span>
                      </div>
                      <button
                        type="button"
                        onClick={() => restoreFromDraftTrash(entry.id)}
                        className="brutal-btn brutal-btn-lime px-2.5 py-1 text-xs"
                      >
                        <RotateCcw className="h-3.5 w-3.5" />
                        <span>Restaurar</span>
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          <div className="brutal-card flex flex-wrap items-center justify-between gap-4 bg-[var(--accent-yellow)] p-5 text-[#0D0D0D]">
            <div>
              <p className="font-mono text-xs font-bold uppercase">
                LISTO PARA PRODUCCIÓN LOCAL
              </p>
              <p className="text-sm font-bold">
                Se crearán {draft.epics.length} épicas,{' '}
                {draft.epics.reduce(
                  (acc, ep) => acc + ep.userStories.length,
                  0
                )}{' '}
                historias y{' '}
                {draft.epics.reduce(
                  (acc, ep) =>
                    acc +
                    ep.userStories.reduce(
                      (sAcc, st) => sAcc + st.tasks.length,
                      0
                    ),
                  0
                )}{' '}
                tareas en tu tablero Kanban.
              </p>
            </div>

            <button
              type="button"
              disabled={committing}
              onClick={() => void handleCommitBacklog()}
              className="brutal-btn bg-[#A3E635] px-6 py-3 text-base text-[#0D0D0D]"
            >
              {committing ? (
                <>
                  <Loader2 className="h-5 w-5 animate-spin" />
                  <span>Guardando en SQLite...</span>
                </>
              ) : (
                <>
                  <span>Confirmar y enviar al Kanban</span>
                  <ArrowRight className="h-5 w-5" />
                </>
              )}
            </button>
          </div>
        </section>
      )}
    </div>
  );
}
