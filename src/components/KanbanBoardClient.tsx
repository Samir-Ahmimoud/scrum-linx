'use client';

import {
  DndContext,
  DragOverlay,
  KeyboardSensor,
  PointerSensor,
  closestCorners,
  pointerWithin,
  useDroppable,
  useSensor,
  useSensors,
  type CollisionDetection,
  type DragEndEvent,
  type DragOverEvent,
  type DragStartEvent,
} from '@dnd-kit/core';
import {
  SortableContext,
  arrayMove,
  sortableKeyboardCoordinates,
  useSortable,
  verticalListSortingStrategy,
} from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  Clock,
  Columns3,
  Cpu,
  Edit3,
  Flame,
  GripVertical,
  Loader2,
  Plus,
  RefreshCw,
  Save,
  Trash2,
  X,
} from 'lucide-react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type FormEvent,
} from 'react';
import {
  PRIORITY_META,
  TASK_STATUS_COLUMNS,
  formatHours,
  getContrastInk,
} from '@/lib/ui/labels';
import {
  FIBONACCI_POINTS,
  type Epic,
  type KanbanColumnNode,
  type Priority,
  type ProjectWithCounts,
  type Task,
  type TaskStatus,
  type WipSummary,
} from '@/types/scrum';
import { KanbanColumnCustomizer } from './KanbanColumnCustomizer';
import { useToast } from './ToastProvider';

const FALLBACK_COLUMN_TREE: KanbanColumnNode[] = TASK_STATUS_COLUMNS.map(
  (col, index) => ({
    id: `fallback-${col.key}`,
    projectId: null,
    parentId: null,
    key: col.key,
    label: col.label,
    category: col.key,
    accent: col.accent,
    wipLimit: null,
    sortOrder: index,
    createdAt: '',
    children: [],
  })
);

function flattenLeafColumns(nodes: KanbanColumnNode[]): KanbanColumnNode[] {
  const leaves: KanbanColumnNode[] = [];
  const walk = (list: KanbanColumnNode[]) => {
    for (const node of list) {
      if (!node.children || node.children.length === 0) {
        leaves.push(node);
      } else {
        walk(node.children);
      }
    }
  };
  walk(nodes);
  return leaves;
}

function countTasksInSubtree(
  node: KanbanColumnNode,
  tasksByLeafId: Map<string, Task[]>
): { count: number; sp: number } {
  if (!node.children || node.children.length === 0) {
    const list = tasksByLeafId.get(node.id) ?? [];
    return {
      count: list.length,
      sp: list.reduce((sum, t) => sum + t.storyPoints, 0),
    };
  }
  return node.children.reduce(
    (acc, child) => {
      const childRes = countTasksInSubtree(child, tasksByLeafId);
      return { count: acc.count + childRes.count, sp: acc.sp + childRes.sp };
    },
    { count: 0, sp: 0 }
  );
}

function resolveTaskLeafColumnId(
  task: Task,
  leafColumns: KanbanColumnNode[]
): string {
  if (task.columnId && leafColumns.some((c) => c.id === task.columnId)) {
    return task.columnId;
  }
  const byCategory = leafColumns.find((c) => c.category === task.status);
  return byCategory?.id ?? leafColumns[0]?.id ?? '';
}

function getDroppableColumnId(columnId: string): string {
  return `col-${columnId}`;
}

function parseDroppableColumnId(overId: string): string | null {
  if (overId.startsWith('col-')) {
    return overId.slice(4);
  }
  return null;
}

function getTaskHoursValue(task: Pick<Task, 'estimatedHours' | 'estimatedMinutes'>): number {
  if (typeof task.estimatedHours === 'number' && Number.isFinite(task.estimatedHours)) {
    return task.estimatedHours;
  }
  return Math.max(0.25, Math.round((task.estimatedMinutes / 60) * 4) / 4);
}

const kanbanCollisionDetection: CollisionDetection = (args) => {
  const pointerHits = pointerWithin(args);
  if (pointerHits.length > 0) {
    return pointerHits;
  }
  return closestCorners(args);
};

interface TaskCardProps {
  task: Task;
  prevCol: KanbanColumnNode | null;
  nextCol: KanbanColumnNode | null;
  onEdit: (task: Task) => void;
  onQuickMove: (task: Task, targetCol: KanbanColumnNode) => void;
  isOverlay?: boolean;
  highlighted?: boolean;
}

function TaskCard({
  task,
  prevCol,
  nextCol,
  onEdit,
  onQuickMove,
  isOverlay = false,
  highlighted = false,
}: TaskCardProps) {
  const priorityMeta = PRIORITY_META[task.priority];

  return (
    <div
      className={`border-[3px] border-[var(--border-color)] bg-[var(--bg-surface)] p-3.5 text-[var(--text-primary)] ${
        isOverlay
          ? 'rotate-1 shadow-[10px_10px_0px_var(--shadow-color)]'
          : 'shadow-[3px_3px_0px_var(--shadow-color)]'
      } ${highlighted ? 'animate-brutal-highlight' : ''}`}
    >
      <div className="flex items-start justify-between gap-2">
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="brutal-badge bg-[#0D0D0D] text-[#FFE500]">
            {task.code}
          </span>
          {task.projectName && (
            <span className="brutal-badge max-w-[130px] truncate bg-[var(--bg-surface-muted)]">
              {task.projectName}
            </span>
          )}
        </div>
        <span
          className="brutal-badge shrink-0 text-[#0D0D0D]"
          style={{ backgroundColor: priorityMeta.color }}
        >
          {priorityMeta.label}
        </span>
      </div>

      {task.epicTitle && (
        <div className="mt-2">
          <span
            className="brutal-badge max-w-full truncate"
            style={{
              backgroundColor: task.epicColor || '#FFE500',
              color: getContrastInk(task.epicColor || '#FFE500'),
            }}
          >
            {task.epicTitle}
          </span>
        </div>
      )}

      <p className="mt-2.5 text-sm font-extrabold leading-snug">{task.title}</p>

      {task.description && (
        <p className="mt-1 line-clamp-2 text-xs brutal-text-muted">
          {task.description}
        </p>
      )}

      <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t-2 border-[var(--border-color)] pt-2.5 font-mono text-[11px] font-bold">
        <div className="flex items-center gap-2">
          <span className="brutal-badge bg-[var(--accent-yellow)] text-[#0D0D0D]">
            {task.storyPoints} SP
          </span>
          <span className="inline-flex items-center gap-1 brutal-text-muted">
            <Clock className="h-3 w-3" />
            {formatHours(task.estimatedHours, task.estimatedMinutes)}
          </span>
        </div>

        {task.aiDecisionMeta && (
          <span className="brutal-badge bg-[var(--bg-surface-muted)] text-[10px]">
            {task.aiDecisionMeta.tier}
          </span>
        )}
      </div>

      {/* Quick accessible movement & edit buttons */}
      <div
        onPointerDown={(e) => e.stopPropagation()}
        className="mt-2.5 flex items-center justify-between gap-1.5"
      >
        <div className="flex items-center gap-1">
          <button
            type="button"
            disabled={!prevCol}
            onClick={() => prevCol && onQuickMove(task, prevCol)}
            title={
              prevCol ? `Mover a ${prevCol.label}` : 'Primera columna'
            }
            aria-label={
              prevCol
                ? `Mover ${task.code} a ${prevCol.label}`
                : 'No puede retroceder'
            }
            className="brutal-btn brutal-btn-secondary px-2 py-1 text-xs"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            disabled={!nextCol}
            onClick={() => nextCol && onQuickMove(task, nextCol)}
            title={
              nextCol ? `Mover a ${nextCol.label}` : 'Última columna'
            }
            aria-label={
              nextCol
                ? `Mover ${task.code} a ${nextCol.label}`
                : 'No puede avanzar'
            }
            className="brutal-btn brutal-btn-secondary px-2 py-1 text-xs"
          >
            <ArrowRight className="h-3.5 w-3.5" />
          </button>
        </div>

        <button
          type="button"
          onClick={() => onEdit(task)}
          className="brutal-btn brutal-btn-cyan px-2.5 py-1 text-xs"
        >
          <Edit3 className="h-3 w-3" />
          <span>Editar</span>
        </button>
      </div>
    </div>
  );
}

function SortableTaskCard({
  task,
  prevCol,
  nextCol,
  onEdit,
  onQuickMove,
  highlighted,
}: {
  task: Task;
  prevCol: KanbanColumnNode | null;
  nextCol: KanbanColumnNode | null;
  onEdit: (task: Task) => void;
  onQuickMove: (task: Task, targetCol: KanbanColumnNode) => void;
  highlighted?: boolean;
}) {
  const {
    attributes,
    listeners,
    setNodeRef,
    transform,
    transition,
    isDragging,
  } = useSortable({
    id: task.id,
    data: { type: 'task', task },
  });

  const style = {
    transform: CSS.Transform.toString(transform),
    transition,
    opacity: isDragging ? 0.35 : 1,
  };

  return (
    <div
      ref={setNodeRef}
      style={style}
      className={`group relative ${isDragging ? 'z-20' : ''}`}
    >
      <div
        {...attributes}
        {...listeners}
        className="touch-none cursor-grab active:cursor-grabbing"
      >
        <div className="mb-1 flex items-center justify-end opacity-65 group-hover:opacity-100">
          <span className="inline-flex items-center gap-0.5 font-mono text-[10px] font-bold uppercase brutal-text-muted">
            <GripVertical className="h-3 w-3" />
            arrastrar
          </span>
        </div>
        <TaskCard
          task={task}
          prevCol={prevCol}
          nextCol={nextCol}
          onEdit={onEdit}
          onQuickMove={onQuickMove}
          highlighted={highlighted}
        />
      </div>
    </div>
  );
}

interface RecursiveColumnViewProps {
  node: KanbanColumnNode;
  leafColumns: KanbanColumnNode[];
  tasksByLeafId: Map<string, Task[]>;
  wipSummary: WipSummary;
  wipFull: boolean;
  onEdit: (task: Task) => void;
  onQuickMove: (task: Task, targetCol: KanbanColumnNode) => void;
  highlightTaskId: string | null;
}

function LeafKanbanColumn({
  node,
  leafIndex,
  leafColumns,
  tasks,
  wipSummary,
  wipFull,
  onEdit,
  onQuickMove,
  highlightTaskId,
}: {
  node: KanbanColumnNode;
  leafIndex: number;
  leafColumns: KanbanColumnNode[];
  tasks: Task[];
  wipSummary: WipSummary;
  wipFull: boolean;
  onEdit: (task: Task) => void;
  onQuickMove: (task: Task, targetCol: KanbanColumnNode) => void;
  highlightTaskId: string | null;
}) {
  const { setNodeRef, isOver } = useDroppable({
    id: getDroppableColumnId(node.id),
    data: { type: 'column', column: node },
  });

  const totalSp = tasks.reduce((sum, t) => sum + t.storyPoints, 0);
  const ink = getContrastInk(node.accent);
  const prevCol = leafIndex > 0 ? leafColumns[leafIndex - 1] : null;
  const nextCol =
    leafIndex >= 0 && leafIndex < leafColumns.length - 1
      ? leafColumns[leafIndex + 1]
      : null;

  const subLimitFull =
    node.wipLimit !== null && tasks.length >= node.wipLimit;
  const showWipFullBadge =
    (node.category === 'in_progress' && wipFull) || subLimitFull;

  return (
    <section
      aria-label={`Columna ${node.label}`}
      className="flex h-full min-h-0 min-w-[260px] flex-1 flex-col border-[3px] border-[var(--border-color)] bg-[var(--bg-surface-muted)] shadow-[4px_4px_0px_var(--shadow-color)]"
    >
      <header
        className="flex flex-wrap items-center justify-between gap-2 border-b-[3px] border-[var(--border-color)] px-3.5 py-3"
        style={{ backgroundColor: node.accent, color: ink }}
      >
        <div className="flex flex-wrap items-center gap-1.5">
          <h3 className="font-mono text-sm font-extrabold uppercase">
            {node.label}
          </h3>
          <span className="brutal-badge bg-[#0D0D0D] text-[#FFFFFF]">
            {tasks.length}
            {node.wipLimit ? `/${node.wipLimit}` : ''}
          </span>
          {showWipFullBadge && (
            <span className="brutal-badge bg-[var(--accent-coral)] text-[#0D0D0D]">
              WIP LLENO (
              {subLimitFull && node.wipLimit
                ? `${tasks.length}/${node.wipLimit}`
                : `${wipSummary.inProgressCount}/${wipSummary.wipLimit}`}
              )
            </span>
          )}
        </div>
        <span className="font-mono text-xs font-bold">{totalSp} SP</span>
      </header>

      <div
        ref={setNodeRef}
        className={`brutal-scroll min-h-0 flex-1 space-y-3 overflow-y-auto p-3 transition-colors ${
          isOver ? 'bg-[var(--accent-yellow)]/25' : ''
        }`}
      >
        <SortableContext
          items={tasks.map((t) => t.id)}
          strategy={verticalListSortingStrategy}
        >
          {tasks.length === 0 ? (
            <div className="flex h-28 items-center justify-center border-2 border-dashed border-[var(--border-color)]/45 p-3 text-center font-mono text-xs brutal-text-muted">
              Suelta una tarea aquí
            </div>
          ) : (
            tasks.map((task) => (
              <SortableTaskCard
                key={task.id}
                task={task}
                prevCol={prevCol}
                nextCol={nextCol}
                onEdit={onEdit}
                onQuickMove={onQuickMove}
                highlighted={highlightTaskId === task.id}
              />
            ))
          )}
        </SortableContext>
      </div>
    </section>
  );
}

function RecursiveColumnView({
  node,
  leafColumns,
  tasksByLeafId,
  wipSummary,
  wipFull,
  onEdit,
  onQuickMove,
  highlightTaskId,
}: RecursiveColumnViewProps) {
  if (!node.children || node.children.length === 0) {
    const leafIndex = leafColumns.findIndex((c) => c.id === node.id);
    return (
      <LeafKanbanColumn
        node={node}
        leafIndex={leafIndex}
        leafColumns={leafColumns}
        tasks={tasksByLeafId.get(node.id) ?? []}
        wipSummary={wipSummary}
        wipFull={wipFull}
        onEdit={onEdit}
        onQuickMove={onQuickMove}
        highlightTaskId={highlightTaskId}
      />
    );
  }

  const stats = countTasksInSubtree(node, tasksByLeafId);
  const ink = getContrastInk(node.accent);
  const groupWipText =
    node.category === 'in_progress'
      ? `${wipSummary.inProgressCount}/${wipSummary.wipLimit} WIP`
      : node.wipLimit
        ? `${stats.count}/${node.wipLimit} WIP`
        : `${stats.count} tasks`;

  return (
    <section
      aria-label={`Grupo ${node.label}`}
      className="flex h-full min-h-0 flex-col border-[3px] border-[var(--border-color)] bg-[var(--bg-surface)] shadow-[6px_6px_0px_var(--shadow-color)]"
    >
      <header
        className="flex flex-wrap items-center justify-between gap-2 border-b-[3px] border-[var(--border-color)] px-4 py-2.5"
        style={{ backgroundColor: node.accent, color: ink }}
      >
        <div className="flex flex-wrap items-center gap-2">
          <h2 className="font-mono text-sm font-extrabold uppercase">
            {node.label}
          </h2>
          <span className="brutal-badge bg-[#0D0D0D] text-[#FFE500]">
            {groupWipText}
          </span>
          {node.category === 'in_progress' && wipFull && (
            <span className="brutal-badge bg-[var(--accent-coral)] text-[#0D0D0D]">
              WIP LLENO
            </span>
          )}
        </div>
        <span className="font-mono text-xs font-extrabold">{stats.sp} SP</span>
      </header>

      <div className="flex min-h-0 flex-1 gap-3 p-3">
        {node.children.map((child) => (
          <RecursiveColumnView
            key={child.id}
            node={child}
            leafColumns={leafColumns}
            tasksByLeafId={tasksByLeafId}
            wipSummary={wipSummary}
            wipFull={wipFull}
            onEdit={onEdit}
            onQuickMove={onQuickMove}
            highlightTaskId={highlightTaskId}
          />
        ))}
      </div>
    </section>
  );
}

export function KanbanBoardClient() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { showToast } = useToast();
  const urlProjectId = searchParams.get('projectId') ?? '';

  const [projects, setProjects] = useState<ProjectWithCounts[]>([]);
  const [epics, setEpics] = useState<Epic[]>([]);
  const [tasks, setTasks] = useState<Task[]>([]);
  const [columnTree, setColumnTree] =
    useState<KanbanColumnNode[]>(FALLBACK_COLUMN_TREE);
  const [wipSummary, setWipSummary] = useState<WipSummary>({
    inProgressCount: 0,
    wipLimit: 3,
    exceeded: false,
    projectId: null,
  });

  const [selectedProjectId, setSelectedProjectId] =
    useState<string>(urlProjectId);
  const [selectedEpicId, setSelectedEpicId] = useState<string>('');
  const [selectedPriority, setSelectedPriority] = useState<string>('');

  const [initialLoading, setInitialLoading] = useState(true);
  const [syncing, setSyncing] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [activeDragTask, setActiveDragTask] = useState<Task | null>(null);
  const dragSnapshotRef = useRef<Task[]>([]);
  const dragOverColumnRef = useRef<string | null>(null);
  const isDraggingRef = useRef(false);

  const [customizerOpen, setCustomizerOpen] = useState(false);

  // Edit Modal State
  const [editingTask, setEditingTask] = useState<Task | null>(null);
  const [editSaving, setEditSaving] = useState(false);
  const [editDeleting, setEditDeleting] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);

  // Create Modal State
  const [createOpen, setCreateOpen] = useState(false);
  const [createSaving, setCreateSaving] = useState(false);
  const [newTaskProjectId, setNewTaskProjectId] = useState('');
  const [newTaskTitle, setNewTaskTitle] = useState('');
  const [newTaskDescription, setNewTaskDescription] = useState('');
  const [newTaskColumnId, setNewTaskColumnId] = useState<string>('');
  const [newTaskStatus, setNewTaskStatus] = useState<TaskStatus>('todo');
  const [newTaskPriority, setNewTaskPriority] = useState<Priority>('medium');
  const [newTaskSp, setNewTaskSp] = useState<number>(2);
  const [newTaskHours, setNewTaskHours] = useState<number>(1);

  const sensors = useSensors(
    useSensor(PointerSensor, {
      activationConstraint: { distance: 8 },
    }),
    useSensor(KeyboardSensor, {
      coordinateGetter: sortableKeyboardCoordinates,
    })
  );

  const [highlightTaskId, setHighlightTaskId] = useState<string | null>(null);
  const highlightTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const flashTask = useCallback((taskId: string) => {
    if (highlightTimerRef.current) clearTimeout(highlightTimerRef.current);
    setHighlightTaskId(taskId);
    highlightTimerRef.current = setTimeout(() => {
      setHighlightTaskId(null);
      highlightTimerRef.current = null;
    }, 1600);
  }, []);

  useEffect(
    () => () => {
      if (highlightTimerRef.current) clearTimeout(highlightTimerRef.current);
    },
    []
  );

  useEffect(() => {
    setSelectedProjectId(urlProjectId);
  }, [urlProjectId]);

  const loadBoard = useCallback(
    async (options?: { isInitial?: boolean }) => {
      if (options?.isInitial) {
        setInitialLoading(true);
      } else {
        setSyncing(true);
      }
      setErrorMessage(null);

      try {
        const qs = new URLSearchParams();
        if (selectedProjectId) qs.set('projectId', selectedProjectId);
        if (selectedEpicId) qs.set('epicId', selectedEpicId);
        if (selectedPriority) qs.set('priority', selectedPriority);

        const tasksUrl = qs.toString()
          ? `/api/tasks?${qs.toString()}`
          : '/api/tasks';
        const colsUrl = selectedProjectId
          ? `/api/kanban/columns?projectId=${encodeURIComponent(selectedProjectId)}`
          : '/api/kanban/columns';

        const requests: Promise<Response>[] = [
          fetch('/api/projects', { cache: 'no-store' }),
          fetch(tasksUrl, { cache: 'no-store' }),
          fetch(colsUrl, { cache: 'no-store' }),
        ];

        if (selectedProjectId) {
          requests.push(
            fetch(`/api/projects/${selectedProjectId}`, { cache: 'no-store' })
          );
        }

        const [projRes, tasksRes, colsRes, projDetailRes] =
          await Promise.all(requests);

        if (projRes.ok) {
          const projData = (await projRes.json()) as {
            projects?: ProjectWithCounts[];
          };
          const projList = projData.projects ?? [];
          setProjects(projList);
          setNewTaskProjectId((prev) => {
            if (prev && projList.some((p) => p.id === prev)) return prev;
            return selectedProjectId || projList[0]?.id || '';
          });
        }

        if (colsRes.ok) {
          const colsData = (await colsRes.json()) as {
            columns?: KanbanColumnNode[];
          };
          if (colsData.columns && colsData.columns.length > 0) {
            setColumnTree(colsData.columns);
          } else {
            setColumnTree(FALLBACK_COLUMN_TREE);
          }
        }

        if (tasksRes.ok) {
          const tasksData = (await tasksRes.json()) as {
            tasks: Task[];
            wipSummary: WipSummary;
          };
          setTasks(tasksData.tasks ?? []);
          if (tasksData.wipSummary) {
            setWipSummary(tasksData.wipSummary);
          }
        } else {
          setErrorMessage('No se pudieron cargar las tareas del Kanban.');
        }

        if (projDetailRes && projDetailRes.ok) {
          const detail = (await projDetailRes.json()) as { epics?: Epic[] };
          setEpics(detail.epics ?? []);
        } else {
          setEpics([]);
        }
      } catch {
        setErrorMessage('Error de red al cargar el tablero Kanban.');
      } finally {
        setInitialLoading(false);
        setSyncing(false);
      }
    },
    [selectedEpicId, selectedPriority, selectedProjectId]
  );

  const hasMountedRef = useRef(false);
  useEffect(() => {
    const isFirst = !hasMountedRef.current;
    hasMountedRef.current = true;
    void loadBoard({ isInitial: isFirst });
  }, [loadBoard]);

  const leafColumns = useMemo(
    () => flattenLeafColumns(columnTree),
    [columnTree]
  );

  const leafById = useMemo(() => {
    const map = new Map<string, KanbanColumnNode>();
    for (const col of leafColumns) {
      map.set(col.id, col);
    }
    return map;
  }, [leafColumns]);

  const tasksByLeafId = useMemo(() => {
    const map = new Map<string, Task[]>();
    for (const col of leafColumns) {
      map.set(col.id, []);
    }
    for (const task of tasks) {
      const targetLeafId = resolveTaskLeafColumnId(task, leafColumns);
      const list = map.get(targetLeafId);
      if (list) {
        list.push(task);
      }
    }
    map.forEach((list) => list.sort((a, b) => a.position - b.position));
    return map;
  }, [leafColumns, tasks]);

  const epicOptions = useMemo(() => {
    if (epics.length > 0) {
      return epics.map((e) => ({ id: e.id, title: `${e.code} · ${e.title}` }));
    }
    const map = new Map<string, string>();
    for (const task of tasks) {
      if (task.epicId && task.epicTitle) {
        map.set(task.epicId, task.epicTitle);
      }
    }
    return Array.from(map.entries()).map(([id, title]) => ({ id, title }));
  }, [epics, tasks]);

  const wipFull = wipSummary.inProgressCount >= wipSummary.wipLimit;

  const checkUiWipAllowed = useCallback(
    (options: {
      taskProjectId: string;
      oldStatus: TaskStatus | null;
      oldLeafId: string | null;
      targetCol: KanbanColumnNode;
    }): string | null => {
      const { taskProjectId, oldStatus, oldLeafId, targetCol } = options;
      const enteringInProgress =
        targetCol.category === 'in_progress' && oldStatus !== 'in_progress';

      if (enteringInProgress) {
        const proj = projects.find((p) => p.id === taskProjectId);
        const projLimit = proj?.wipLimit ?? wipSummary.wipLimit;
        const projInProgressCount = selectedProjectId
          ? wipSummary.inProgressCount
          : tasks.filter(
              (t) => t.projectId === taskProjectId && t.status === 'in_progress'
            ).length;

        if (projInProgressCount >= projLimit) {
          return `WIP lleno (${projInProgressCount}/${projLimit}) en ${
            proj?.name ?? 'el proyecto'
          }. Termina o bloquea una tarea antes de iniciar otra.`;
        }
      }

      if (
        targetCol.wipLimit !== null &&
        (targetCol.id !== oldLeafId || oldStatus === null)
      ) {
        const subTasks = (tasksByLeafId.get(targetCol.id) ?? []).filter((t) =>
          selectedProjectId ? true : t.projectId === taskProjectId
        );
        if (subTasks.length >= targetCol.wipLimit) {
          return `Límite WIP alcanzado en la sub-columna "${targetCol.label}" (${subTasks.length}/${targetCol.wipLimit}).`;
        }
      }

      return null;
    },
    [projects, selectedProjectId, tasks, tasksByLeafId, wipSummary]
  );

  const handleProjectFilterChange = (nextProjectId: string) => {
    setSelectedProjectId(nextProjectId);
    setSelectedEpicId('');
    if (nextProjectId) {
      setNewTaskProjectId(nextProjectId);
      router.replace(`/kanban?projectId=${nextProjectId}`);
    } else {
      router.replace('/kanban');
    }
  };

  const persistTaskMove = async (
    taskId: string,
    targetCol: KanbanColumnNode,
    targetPosition: number,
    snapshotBeforeMove: Task[]
  ) => {
    setErrorMessage(null);
    setSyncing(true);
    try {
      const res = await fetch(`/api/tasks/${taskId}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          status: targetCol.category,
          columnId: targetCol.id,
          position: targetPosition,
        }),
      });
      const data = (await res.json()) as {
        task?: Task;
        wipSummary?: WipSummary;
        error?: string;
        code?: string;
      };

      if (!res.ok || !data.task) {
        setTasks(snapshotBeforeMove);
        if (data.wipSummary) {
          setWipSummary(data.wipSummary);
        }
        showToast({
          type: 'error',
          title:
            res.status === 409 || data.code === 'WIP_LIMIT_REACHED'
              ? 'WIP estricto bloqueado'
              : 'No se pudo mover la tarea',
          message: data.error ?? 'Movimiento revertido.',
        });
        return;
      }

      if (data.wipSummary) {
        setWipSummary(data.wipSummary);
      }
      flashTask(taskId);
      if (!isDraggingRef.current) void loadBoard();
    } catch {
      setTasks(snapshotBeforeMove);
      showToast({
        type: 'error',
        title: 'Error de red',
        message: 'No se pudo actualizar la posición de la tarea.',
      });
    } finally {
      setSyncing(false);
    }
  };

  const handleQuickMove = (task: Task, targetCol: KanbanColumnNode) => {
    const currentLeafId = resolveTaskLeafColumnId(task, leafColumns);
    if (currentLeafId === targetCol.id) return;

    const wipError = checkUiWipAllowed({
      taskProjectId: task.projectId,
      oldStatus: task.status,
      oldLeafId: currentLeafId,
      targetCol,
    });
    if (wipError) {
      showToast({
        type: 'error',
        title: 'WIP estricto bloqueado',
        message: wipError,
      });
      return;
    }

    const snapshot = tasks;
    const targetList = tasksByLeafId.get(targetCol.id) ?? [];
    const nextPosition = targetList.length;

    setTasks((prev) =>
      prev.map((t) =>
        t.id === task.id
          ? {
              ...t,
              status: targetCol.category,
              columnId: targetCol.id,
              columnLabel: targetCol.label,
              position: nextPosition,
            }
          : t
      )
    );

    void persistTaskMove(task.id, targetCol, nextPosition, snapshot);
    flashTask(task.id);
  };

  const handleDragStart = (event: DragStartEvent) => {
    dragSnapshotRef.current = tasks;
    dragOverColumnRef.current = null;
    isDraggingRef.current = true;
    const found = tasks.find((t) => t.id === String(event.active.id)) ?? null;
    setActiveDragTask(found);
  };

  const handleDragOver = (event: DragOverEvent) => {
    const { active, over } = event;
    if (!over) return;

    const activeId = String(active.id);
    const overId = String(over.id);
    if (activeId === overId) return;

    const activeTask = tasks.find((t) => t.id === activeId);
    if (!activeTask) return;

    const overColId = parseDroppableColumnId(overId);
    const overTask = tasks.find((t) => t.id === overId);
    const targetColId =
      overColId ??
      (overTask ? resolveTaskLeafColumnId(overTask, leafColumns) : null);
    if (!targetColId) return;

    const targetCol = leafById.get(targetColId);
    if (!targetCol) return;

    const currentLeafId = resolveTaskLeafColumnId(activeTask, leafColumns);
    if (currentLeafId === targetCol.id) return;

    if (dragOverColumnRef.current === targetCol.id) return;
    dragOverColumnRef.current = targetCol.id;

    setTasks((prev) =>
      prev.map((t) =>
        t.id === activeId
          ? {
              ...t,
              status: targetCol.category,
              columnId: targetCol.id,
              columnLabel: targetCol.label,
            }
          : t
      )
    );
  };

  const handleDragCancel = () => {
    dragOverColumnRef.current = null;
    isDraggingRef.current = false;
    if (dragSnapshotRef.current.length > 0) {
      setTasks(dragSnapshotRef.current);
    }
    setActiveDragTask(null);
  };

  const handleDragEnd = (event: DragEndEvent) => {
    const { active, over } = event;
    const snapshot = dragSnapshotRef.current;
    const draggedInitial =
      snapshot.find((t) => t.id === String(active.id)) ?? activeDragTask;
    dragOverColumnRef.current = null;
    isDraggingRef.current = false;
    setActiveDragTask(null);

    if (!over || !draggedInitial) {
      if (snapshot.length > 0) setTasks(snapshot);
      return;
    }

    const activeId = String(active.id);
    const overId = String(over.id);
    const currentTask = tasks.find((t) => t.id === activeId);
    if (!currentTask) {
      if (snapshot.length > 0) setTasks(snapshot);
      return;
    }

    const overColId = parseDroppableColumnId(overId);
    const overTask = tasks.find((t) => t.id === overId);
    const targetLeafId =
      overColId ??
      (overTask
        ? resolveTaskLeafColumnId(overTask, leafColumns)
        : resolveTaskLeafColumnId(currentTask, leafColumns));

    const targetCol = leafById.get(targetLeafId);
    if (!targetCol) {
      setTasks(snapshot);
      return;
    }

    const initialLeafId = resolveTaskLeafColumnId(draggedInitial, leafColumns);
    if (initialLeafId !== targetCol.id) {
      // Check strict WIP against pre-drag snapshot
      const preEnteringInProgress =
        targetCol.category === 'in_progress' &&
        draggedInitial.status !== 'in_progress';
      if (preEnteringInProgress) {
        const proj = projects.find((p) => p.id === draggedInitial.projectId);
        const projLimit = proj?.wipLimit ?? wipSummary.wipLimit;
        const preInProgressCount = snapshot.filter(
          (t) =>
            t.projectId === draggedInitial.projectId &&
            t.status === 'in_progress'
        ).length;
        if (preInProgressCount >= projLimit) {
          setTasks(snapshot);
          showToast({
            type: 'error',
            title: 'WIP estricto bloqueado',
            message: `Límite WIP alcanzado (${preInProgressCount}/${projLimit}). Termina o mueve una tarea antes de iniciar otra.`,
          });
          return;
        }
      }

      if (targetCol.wipLimit !== null) {
        const preSubCount = snapshot.filter(
          (t) =>
            t.projectId === draggedInitial.projectId &&
            resolveTaskLeafColumnId(t, leafColumns) === targetCol.id
        ).length;
        if (preSubCount >= targetCol.wipLimit) {
          setTasks(snapshot);
          showToast({
            type: 'error',
            title: 'WIP de sub-columna lleno',
            message: `La columna "${targetCol.label}" alcanzó su límite (${preSubCount}/${targetCol.wipLimit}).`,
          });
          return;
        }
      }
    }

    const columnTasks = tasks
      .filter((t) => resolveTaskLeafColumnId(t, leafColumns) === targetCol.id)
      .sort((a, b) => a.position - b.position);

    const oldIndex = columnTasks.findIndex((t) => t.id === activeId);
    let newIndex = columnTasks.length - 1;

    if (
      overTask &&
      resolveTaskLeafColumnId(overTask, leafColumns) === targetCol.id
    ) {
      const overIdx = columnTasks.findIndex((t) => t.id === overId);
      if (overIdx !== -1) {
        newIndex = overIdx;
      }
    }

    let finalPosition = Math.max(0, newIndex);
    if (oldIndex !== -1 && newIndex !== -1 && oldIndex !== newIndex) {
      const reordered = arrayMove(columnTasks, oldIndex, newIndex).map(
        (item, idx) => ({ ...item, position: idx })
      );
      finalPosition = reordered.findIndex((t) => t.id === activeId);
      setTasks((prev) => {
        const others = prev.filter(
          (t) => resolveTaskLeafColumnId(t, leafColumns) !== targetCol.id
        );
        return [...others, ...reordered];
      });
    } else {
      finalPosition = Math.max(
        0,
        oldIndex === -1 ? columnTasks.length : oldIndex
      );
    }

    void persistTaskMove(activeId, targetCol, finalPosition, snapshot);
  };

  const handleSaveEditModal = async (event: FormEvent) => {
    event.preventDefault();
    if (!editingTask) return;

    const targetCol =
      leafById.get(
        resolveTaskLeafColumnId(editingTask, leafColumns)
      ) ?? leafColumns[0];

    const originalTask = tasks.find((t) => t.id === editingTask.id);
    if (originalTask && targetCol) {
      const wipError = checkUiWipAllowed({
        taskProjectId: editingTask.projectId,
        oldStatus: originalTask.status,
        oldLeafId: resolveTaskLeafColumnId(originalTask, leafColumns),
        targetCol,
      });
      if (wipError) {
        showToast({
          type: 'error',
          title: 'WIP estricto bloqueado',
          message: wipError,
        });
        return;
      }
    }

    setEditSaving(true);
    setErrorMessage(null);
    try {
      const hours = getTaskHoursValue(editingTask);
      const res = await fetch(`/api/tasks/${editingTask.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          title: editingTask.title.trim(),
          description: editingTask.description,
          status: targetCol?.category ?? editingTask.status,
          columnId: targetCol?.id ?? editingTask.columnId,
          priority: editingTask.priority,
          storyPoints: Number(editingTask.storyPoints),
          estimatedHours: hours,
          estimatedMinutes: Math.max(5, Math.round(hours * 60)),
        }),
      });
      const data = (await res.json()) as {
        task?: Task;
        wipSummary?: WipSummary;
        error?: string;
        code?: string;
      };
      if (!res.ok || !data.task) {
        const msg = data.error ?? 'Error al guardar cambios de la tarea.';
        showToast({
          type: 'error',
          title:
            res.status === 409 || data.code === 'WIP_LIMIT_REACHED'
              ? 'WIP estricto bloqueado'
              : 'Error al guardar tarea',
          message: msg,
        });
        return;
      }

      if (data.wipSummary) {
        setWipSummary(data.wipSummary);
      }
      setEditingTask(null);
      showToast({
        type: 'success',
        title: `Tarea ${data.task.code} actualizada`,
      });
      await loadBoard();
    } catch {
      showToast({
        type: 'error',
        title: 'Error de red al editar la tarea',
      });
    } finally {
      setEditSaving(false);
    }
  };

  const handleRestoreTask = async (taskId: string, code: string) => {
    try {
      const res = await fetch(`/api/tasks/${taskId}/restore`, {
        method: 'POST',
      });
      const data = (await res.json()) as {
        error?: string;
        restoredToTodo?: boolean;
      };
      if (!res.ok) {
        showToast({
          type: 'error',
          title: `No se pudo restaurar ${code}`,
          message: data.error,
        });
        return;
      }
      showToast({
        type: 'success',
        title: `Tarea ${code} restaurada`,
        message: data.restoredToTodo
          ? 'Se restauró en To Do porque In Progress estaba lleno.'
          : undefined,
      });
      flashTask(taskId);
      await loadBoard();
    } catch {
      showToast({
        type: 'error',
        title: 'Error de red al restaurar tarea',
      });
    }
  };

  const handleDeleteEditingTask = async () => {
    if (!editingTask) return;
    const deletedId = editingTask.id;
    const deletedCode = editingTask.code;
    const deletedTitle = editingTask.title;

    setEditDeleting(true);
    setErrorMessage(null);
    try {
      const res = await fetch(`/api/tasks/${deletedId}`, {
        method: 'DELETE',
      });
      if (!res.ok) {
        const data = (await res.json()) as { error?: string };
        showToast({
          type: 'error',
          title: 'No se pudo eliminar la tarea',
          message: data.error,
        });
        return;
      }
      setEditingTask(null);
      setConfirmDelete(false);
      await loadBoard();
      showToast({
        type: 'warning',
        title: `Tarea ${deletedCode} eliminada`,
        message: deletedTitle,
        action: {
          label: 'RESTAURAR',
          onClick: () => handleRestoreTask(deletedId, deletedCode),
        },
      });
    } catch {
      showToast({
        type: 'error',
        title: 'Error de red al eliminar la tarea',
      });
    } finally {
      setEditDeleting(false);
    }
  };

  const handleCreateTask = async (event: FormEvent) => {
    event.preventDefault();
    if (!newTaskProjectId || newTaskTitle.trim().length < 2) {
      showToast({
        type: 'warning',
        title: 'Faltan datos',
        message:
          'Selecciona un proyecto e indica un título de al menos 2 caracteres.',
      });
      return;
    }

    const targetCol =
      leafById.get(newTaskColumnId) ??
      leafColumns.find((c) => c.category === newTaskStatus) ??
      leafColumns[0];

    if (targetCol) {
      const wipError = checkUiWipAllowed({
        taskProjectId: newTaskProjectId,
        oldStatus: null,
        oldLeafId: null,
        targetCol,
      });
      if (wipError) {
        showToast({
          type: 'error',
          title: 'WIP estricto bloqueado',
          message: wipError,
        });
        return;
      }
    }

    setCreateSaving(true);
    setErrorMessage(null);
    try {
      const res = await fetch('/api/tasks', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          projectId: newTaskProjectId,
          title: newTaskTitle.trim(),
          description: newTaskDescription.trim(),
          status: targetCol?.category ?? newTaskStatus,
          columnId: targetCol?.id ?? null,
          priority: newTaskPriority,
          storyPoints: Number(newTaskSp),
          estimatedHours: Number(newTaskHours),
          estimatedMinutes: Math.max(5, Math.round(Number(newTaskHours) * 60)),
        }),
      });
      const data = (await res.json()) as {
        task?: Task;
        wipSummary?: WipSummary;
        error?: string;
        code?: string;
      };
      if (!res.ok || !data.task) {
        showToast({
          type: 'error',
          title:
            res.status === 409 || data.code === 'WIP_LIMIT_REACHED'
              ? 'WIP estricto bloqueado'
              : 'No se pudo crear la tarea',
          message: data.error,
        });
        return;
      }

      if (data.wipSummary) {
        setWipSummary(data.wipSummary);
      }
      setCreateOpen(false);
      setNewTaskTitle('');
      setNewTaskDescription('');
      showToast({
        type: 'success',
        title: `Tarea ${data.task.code} creada`,
        message: `${data.task.title} (${formatHours(data.task.estimatedHours)})`,
      });
      await loadBoard();
    } catch {
      showToast({
        type: 'error',
        title: 'Error de red al crear la tarea',
      });
    } finally {
      setCreateSaving(false);
    }
  };

  const selectedProject = projects.find((p) => p.id === selectedProjectId);

  return (
    <div className="space-y-5">
      {/* Control Bar */}
      <section className="brutal-card space-y-4 p-4 sm:p-5">
        <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <span className="brutal-badge bg-[var(--accent-cyan)] text-[#0D0D0D]">
                US-05 · KANBAN MULTI-NIVEL + WIP ESTRICTO
              </span>
              {syncing && (
                <span className="brutal-badge bg-[var(--accent-yellow)] text-[#0D0D0D]">
                  <Loader2 className="h-3 w-3 animate-spin" />
                  Sincronizando...
                </span>
              )}
            </div>
            <h1 className="mt-1.5 text-2xl font-extrabold">
              Tablero Kanban Neo-Brutalista
            </h1>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <div
              className={`brutal-badge px-3 py-2 text-xs ${
                wipSummary.exceeded || wipFull
                  ? 'bg-[var(--accent-coral)] text-[#0D0D0D]'
                  : 'bg-[var(--accent-lime)] text-[#0D0D0D]'
              }`}
            >
              <Flame className="h-4 w-4" />
              <span>
                WIP EN PROGRESO: {wipSummary.inProgressCount} /{' '}
                {wipSummary.wipLimit}
              </span>
            </div>

            <button
              type="button"
              onClick={() => setCustomizerOpen(true)}
              className="brutal-btn brutal-btn-violet text-xs"
            >
              <Columns3 className="h-4 w-4" />
              <span>Configurar Columnas</span>
            </button>

            <button
              type="button"
              onClick={() => void loadBoard()}
              disabled={syncing || initialLoading}
              className="brutal-btn brutal-btn-secondary text-xs"
            >
              <RefreshCw
                className={`h-4 w-4 ${syncing ? 'animate-spin' : ''}`}
              />
              <span>Recargar</span>
            </button>

            <button
              type="button"
              disabled={projects.length === 0}
              onClick={() => {
                setNewTaskProjectId(
                  selectedProjectId || projects[0]?.id || ''
                );
                const defaultTodoCol =
                  leafColumns.find((c) => c.category === 'todo') ??
                  leafColumns[0];
                setNewTaskColumnId(defaultTodoCol?.id ?? '');
                setNewTaskStatus(defaultTodoCol?.category ?? 'todo');
                setCreateOpen(true);
              }}
              className="brutal-btn brutal-btn-primary text-sm"
            >
              <Plus className="h-4 w-4" strokeWidth={3} />
              <span>+ Nueva Tarea</span>
            </button>
          </div>
        </div>

        {/* Filters */}
        <div className="grid gap-3 border-t-2 border-[var(--border-color)] pt-4 md:grid-cols-3">
          <div>
            <label
              htmlFor="kanban-filter-project"
              className="mb-1 block font-mono text-[11px] font-bold uppercase brutal-text-muted"
            >
              Proyecto
            </label>
            <select
              id="kanban-filter-project"
              value={selectedProjectId}
              onChange={(e) => handleProjectFilterChange(e.target.value)}
              className="brutal-input py-2 text-sm font-semibold"
            >
              <option value="">Todos los proyectos</option>
              {projects.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name} ({p.taskCount})
                </option>
              ))}
            </select>
          </div>

          <div>
            <label
              htmlFor="kanban-filter-epic"
              className="mb-1 block font-mono text-[11px] font-bold uppercase brutal-text-muted"
            >
              Épica
            </label>
            <select
              id="kanban-filter-epic"
              value={selectedEpicId}
              onChange={(e) => setSelectedEpicId(e.target.value)}
              className="brutal-input py-2 text-sm font-semibold"
            >
              <option value="">Todas las épicas</option>
              {epicOptions.map((ep) => (
                <option key={ep.id} value={ep.id}>
                  {ep.title}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label
              htmlFor="kanban-filter-priority"
              className="mb-1 block font-mono text-[11px] font-bold uppercase brutal-text-muted"
            >
              Prioridad
            </label>
            <select
              id="kanban-filter-priority"
              value={selectedPriority}
              onChange={(e) => setSelectedPriority(e.target.value)}
              className="brutal-input py-2 text-sm font-semibold"
            >
              <option value="">Todas las prioridades</option>
              {(Object.keys(PRIORITY_META) as Array<Priority>).map((p) => (
                <option key={p} value={p}>
                  {PRIORITY_META[p].label}
                </option>
              ))}
            </select>
          </div>
        </div>
      </section>

      {/* Prominent WIP Alert */}
      {(wipSummary.exceeded || wipFull) && (
        <div
          role="alert"
          className="brutal-card-lg flex items-start gap-3 bg-[var(--accent-coral)] p-4 text-[#0D0D0D]"
        >
          <AlertTriangle className="mt-0.5 h-6 w-6 shrink-0" strokeWidth={2.5} />
          <div>
            <p className="font-mono text-sm font-extrabold uppercase">
              {wipSummary.exceeded
                ? '¡LÍMITE WIP EXCEDIDO!'
                : `WIP COMPLETO (${wipSummary.inProgressCount}/${wipSummary.wipLimit})`}
            </p>
            <p className="text-sm font-bold">
              {wipSummary.exceeded
                ? `Tienes ${wipSummary.inProgressCount} tareas en progreso (máximo: ${wipSummary.wipLimit}). Termina o bloquea alguna antes de abrir más frente.`
                : 'El límite WIP está al 100%. Puedes mover tareas entre sub-columnas dentro de In Progress, pero no iniciar tareas nuevas desde fuera.'}
            </p>
          </div>
        </div>
      )}

      {errorMessage && (
        <div
          role="alert"
          className="brutal-card flex items-start gap-3 bg-[var(--accent-coral)] p-4 text-[#0D0D0D]"
        >
          <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0" />
          <p className="text-sm font-bold">{errorMessage}</p>
        </div>
      )}

      {projects.length === 0 && !initialLoading ? (
        <div className="brutal-card space-y-4 p-8 text-center">
          <h2 className="text-xl font-extrabold">
            No hay proyectos ni tareas todavía
          </h2>
          <p className="text-sm brutal-text-muted">
            Crea un proyecto y ejecuta el PO Grill-Me para generar tareas
            automáticamente o añadir tareas manuales.
          </p>
          <Link
            href="/projects/new"
            className="brutal-btn brutal-btn-primary text-sm"
          >
            <Plus className="h-4 w-4" />
            <span>Crear primer proyecto</span>
          </Link>
        </div>
      ) : initialLoading ? (
        <div className="brutal-card flex items-center gap-3 p-6">
          <Loader2 className="h-5 w-5 animate-spin" />
          <span className="font-mono text-sm font-bold">
            Cargando columnas y tarjetas Kanban...
          </span>
        </div>
      ) : (
        <DndContext
          id="scrum-linx-kanban-dnd"
          sensors={sensors}
          collisionDetection={kanbanCollisionDetection}
          onDragStart={handleDragStart}
          onDragOver={handleDragOver}
          onDragCancel={handleDragCancel}
          onDragEnd={handleDragEnd}
        >
          <div
            role="region"
            aria-label="Tablero Kanban con desplazamiento horizontal"
            tabIndex={0}
            className="brutal-scroll flex h-[calc(100vh-17rem)] min-h-[460px] items-stretch gap-4 overflow-x-auto overflow-y-hidden pb-3 pr-3"
          >
            {columnTree.map((node) => (
              <RecursiveColumnView
                key={node.id}
                node={node}
                leafColumns={leafColumns}
                tasksByLeafId={tasksByLeafId}
                wipSummary={wipSummary}
                wipFull={wipFull}
                onEdit={(task) => {
                  setConfirmDelete(false);
                  setEditingTask({ ...task });
                }}
                onQuickMove={handleQuickMove}
                highlightTaskId={highlightTaskId}
              />
            ))}
          </div>

          <DragOverlay>
            {activeDragTask ? (
              <div className="w-[260px]">
                <TaskCard
                  task={activeDragTask}
                  prevCol={null}
                  nextCol={null}
                  onEdit={() => {}}
                  onQuickMove={() => {}}
                  isOverlay
                />
              </div>
            ) : null}
          </DragOverlay>
        </DndContext>
      )}

      {/* Column Customizer Modal */}
      <KanbanColumnCustomizer
        open={customizerOpen}
        projectId={selectedProjectId}
        projectName={selectedProject?.name}
        initialColumns={columnTree}
        onClose={() => setCustomizerOpen(false)}
        onSaved={(nextTree) => {
          setColumnTree(nextTree);
          void loadBoard();
        }}
      />

      {/* Create Task Modal */}
      {createOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4">
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="create-task-title"
            className="brutal-card-lg max-h-[90vh] w-full max-w-lg overflow-y-auto p-5 sm:p-6"
          >
            <div className="flex items-center justify-between border-b-2 border-[var(--border-color)] pb-3">
              <h2 id="create-task-title" className="text-xl font-extrabold">
                + Nueva Tarea Manual
              </h2>
              <button
                type="button"
                onClick={() => setCreateOpen(false)}
                className="brutal-btn brutal-btn-secondary px-2 py-1"
                aria-label="Cerrar modal"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <form onSubmit={handleCreateTask} className="mt-4 space-y-4">
              <div>
                <label className="mb-1 block font-mono text-xs font-bold uppercase">
                  Proyecto *
                </label>
                <select
                  value={newTaskProjectId}
                  onChange={(e) => setNewTaskProjectId(e.target.value)}
                  className="brutal-input font-semibold"
                  required
                >
                  {projects.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="mb-1 block font-mono text-xs font-bold uppercase">
                  Título *
                </label>
                <input
                  type="text"
                  required
                  minLength={2}
                  value={newTaskTitle}
                  onChange={(e) => setNewTaskTitle(e.target.value)}
                  placeholder="Ej. Configurar backups automáticos SQLite"
                  className="brutal-input font-semibold"
                />
              </div>

              <div>
                <label className="mb-1 block font-mono text-xs font-bold uppercase">
                  Descripción
                </label>
                <textarea
                  rows={3}
                  value={newTaskDescription}
                  onChange={(e) => setNewTaskDescription(e.target.value)}
                  className="brutal-input"
                />
              </div>

              <div className="grid gap-3 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block font-mono text-xs font-bold uppercase">
                    Columna inicial
                  </label>
                  <select
                    value={newTaskColumnId}
                    onChange={(e) => {
                      const col = leafById.get(e.target.value);
                      setNewTaskColumnId(e.target.value);
                      if (col) setNewTaskStatus(col.category);
                    }}
                    className="brutal-input font-mono text-sm"
                  >
                    {leafColumns.map((col) => (
                      <option key={col.id} value={col.id}>
                        {col.label}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="mb-1 block font-mono text-xs font-bold uppercase">
                    Prioridad
                  </label>
                  <select
                    value={newTaskPriority}
                    onChange={(e) =>
                      setNewTaskPriority(e.target.value as Priority)
                    }
                    className="brutal-input font-mono text-sm"
                  >
                    {(Object.keys(PRIORITY_META) as Array<Priority>).map(
                      (p) => (
                        <option key={p} value={p}>
                          {PRIORITY_META[p].label}
                        </option>
                      )
                    )}
                  </select>
                </div>

                <div>
                  <label className="mb-1 block font-mono text-xs font-bold uppercase">
                    Story Points
                  </label>
                  <select
                    value={newTaskSp}
                    onChange={(e) => setNewTaskSp(Number(e.target.value))}
                    className="brutal-input font-mono text-sm"
                  >
                    {FIBONACCI_POINTS.map((pts) => (
                      <option key={pts} value={pts}>
                        {pts} SP
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="mb-1 block font-mono text-xs font-bold uppercase">
                    Horas estimadas (h)
                  </label>
                  <input
                    type="number"
                    step="0.5"
                    min={0.25}
                    max={200}
                    value={newTaskHours}
                    onChange={(e) => {
                      const raw = Number(e.target.value);
                      setNewTaskHours(
                        Number.isFinite(raw)
                          ? Math.max(0.25, Math.min(200, raw))
                          : 0.5
                      );
                    }}
                    className="brutal-input font-mono text-sm"
                  />
                </div>
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setCreateOpen(false)}
                  className="brutal-btn brutal-btn-secondary text-sm"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={createSaving}
                  className="brutal-btn brutal-btn-primary text-sm"
                >
                  {createSaving ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : (
                    <Plus className="h-4 w-4" />
                  )}
                  <span>Crear Tarea</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Edit Task Detail Modal */}
      {editingTask && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4">
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="edit-task-title"
            className="brutal-card-lg max-h-[90vh] w-full max-w-xl overflow-y-auto p-5 sm:p-6"
          >
            <div className="flex items-center justify-between border-b-2 border-[var(--border-color)] pb-3">
              <div className="flex items-center gap-2">
                <span className="brutal-badge bg-[#0D0D0D] text-[#FFE500]">
                  {editingTask.code}
                </span>
                <h2 id="edit-task-title" className="text-xl font-extrabold">
                  Detalle de Tarea
                </h2>
              </div>
              <button
                type="button"
                onClick={() => setEditingTask(null)}
                className="brutal-btn brutal-btn-secondary px-2 py-1"
                aria-label="Cerrar modal"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <form onSubmit={handleSaveEditModal} className="mt-4 space-y-4">
              <div>
                <label className="mb-1 block font-mono text-xs font-bold uppercase">
                  Título
                </label>
                <input
                  type="text"
                  required
                  value={editingTask.title}
                  onChange={(e) =>
                    setEditingTask((prev) =>
                      prev ? { ...prev, title: e.target.value } : prev
                    )
                  }
                  className="brutal-input font-semibold"
                />
              </div>

              <div>
                <label className="mb-1 block font-mono text-xs font-bold uppercase">
                  Descripción
                </label>
                <textarea
                  rows={4}
                  value={editingTask.description}
                  onChange={(e) =>
                    setEditingTask((prev) =>
                      prev ? { ...prev, description: e.target.value } : prev
                    )
                  }
                  className="brutal-input"
                />
              </div>

              <div className="grid gap-3 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block font-mono text-xs font-bold uppercase">
                    Columna / Estado
                  </label>
                  <select
                    value={resolveTaskLeafColumnId(editingTask, leafColumns)}
                    onChange={(e) => {
                      const col = leafById.get(e.target.value);
                      setEditingTask((prev) =>
                        prev
                          ? {
                              ...prev,
                              columnId: col?.id ?? e.target.value,
                              status: col?.category ?? prev.status,
                            }
                          : prev
                      );
                    }}
                    className="brutal-input font-mono text-sm"
                  >
                    {leafColumns.map((col) => (
                      <option key={col.id} value={col.id}>
                        {col.label}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="mb-1 block font-mono text-xs font-bold uppercase">
                    Prioridad
                  </label>
                  <select
                    value={editingTask.priority}
                    onChange={(e) =>
                      setEditingTask((prev) =>
                        prev
                          ? { ...prev, priority: e.target.value as Priority }
                          : prev
                      )
                    }
                    className="brutal-input font-mono text-sm"
                  >
                    {(Object.keys(PRIORITY_META) as Array<Priority>).map(
                      (p) => (
                        <option key={p} value={p}>
                          {PRIORITY_META[p].label}
                        </option>
                      )
                    )}
                  </select>
                </div>

                <div>
                  <label className="mb-1 block font-mono text-xs font-bold uppercase">
                    Story Points
                  </label>
                  <input
                    type="number"
                    min={0}
                    max={100}
                    value={editingTask.storyPoints}
                    onChange={(e) =>
                      setEditingTask((prev) =>
                        prev
                          ? {
                              ...prev,
                              storyPoints: Math.max(
                                0,
                                Math.min(100, Number(e.target.value) || 0)
                              ),
                            }
                          : prev
                      )
                    }
                    className="brutal-input font-mono text-sm"
                  />
                </div>

                <div>
                  <label className="mb-1 block font-mono text-xs font-bold uppercase">
                    Horas estimadas (h)
                  </label>
                  <input
                    type="number"
                    step="0.5"
                    min={0.25}
                    max={200}
                    value={getTaskHoursValue(editingTask)}
                    onChange={(e) => {
                      const raw = Number(e.target.value);
                      const nextHours = Number.isFinite(raw)
                        ? Math.max(0.25, Math.min(200, raw))
                        : 0.5;
                      setEditingTask((prev) =>
                        prev
                          ? {
                              ...prev,
                              estimatedHours: nextHours,
                              estimatedMinutes: Math.max(
                                5,
                                Math.round(nextHours * 60)
                              ),
                            }
                          : prev
                      );
                    }}
                    className="brutal-input font-mono text-sm"
                  />
                </div>
              </div>

              {/* AI Decision Telemetry Box */}
              {editingTask.aiDecisionMeta && (
                <div className="border-2 border-[var(--border-color)] bg-[var(--bg-surface-muted)] p-3 font-mono text-xs">
                  <div className="mb-1 flex items-center gap-1.5 font-bold uppercase">
                    <Cpu className="h-3.5 w-3.5" />
                    <span>Metadatos Dual-Tier / Origen (ai_decision_meta)</span>
                  </div>
                  <div className="grid gap-1 sm:grid-cols-2 brutal-text-muted">
                    <span>Tier: {editingTask.aiDecisionMeta.tier}</span>
                    {editingTask.aiDecisionMeta.model && (
                      <span>Modelo: {editingTask.aiDecisionMeta.model}</span>
                    )}
                    {editingTask.aiDecisionMeta.sourceConnectorId && (
                      <span>
                        Conector: {editingTask.aiDecisionMeta.sourceConnectorId}
                      </span>
                    )}
                    {editingTask.aiDecisionMeta.classifiedAt && (
                      <span>
                        Fecha:{' '}
                        {new Date(
                          editingTask.aiDecisionMeta.classifiedAt
                        ).toLocaleString('es-ES')}
                      </span>
                    )}
                  </div>
                  {editingTask.aiDecisionMeta.rationale && (
                    <p className="mt-1 brutal-text-muted">
                      Detalle: {editingTask.aiDecisionMeta.rationale}
                    </p>
                  )}
                </div>
              )}

              <div className="flex flex-wrap items-center justify-between gap-3 border-t-2 border-[var(--border-color)] pt-4">
                {!confirmDelete ? (
                  <button
                    type="button"
                    onClick={() => setConfirmDelete(true)}
                    className="brutal-btn brutal-btn-danger text-xs"
                  >
                    <Trash2 className="h-4 w-4" />
                    <span>Eliminar</span>
                  </button>
                ) : (
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      disabled={editDeleting}
                      onClick={() => void handleDeleteEditingTask()}
                      className="brutal-btn brutal-btn-danger text-xs"
                    >
                      {editDeleting ? (
                        <Loader2 className="h-4 w-4 animate-spin" />
                      ) : (
                        <span>Confirmar eliminación</span>
                      )}
                    </button>
                    <button
                      type="button"
                      onClick={() => setConfirmDelete(false)}
                      className="brutal-btn brutal-btn-secondary text-xs"
                    >
                      No
                    </button>
                  </div>
                )}

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setEditingTask(null)}
                    className="brutal-btn brutal-btn-secondary text-sm"
                  >
                    Cancelar
                  </button>
                  <button
                    type="submit"
                    disabled={editSaving}
                    className="brutal-btn brutal-btn-primary text-sm"
                  >
                    {editSaving ? (
                      <Loader2 className="h-4 w-4 animate-spin" />
                    ) : (
                      <Save className="h-4 w-4" />
                    )}
                    <span>Guardar cambios</span>
                  </button>
                </div>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
