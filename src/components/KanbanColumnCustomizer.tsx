'use client';

import {
  ArrowDown,
  ArrowUp,
  Columns3,
  Loader2,
  Plus,
  Save,
  Trash2,
  X,
} from 'lucide-react';
import { useEffect, useState } from 'react';
import {
  BRUTAL_EPIC_COLORS,
  TASK_STATUS_LABEL,
  getContrastInk,
} from '@/lib/ui/labels';
import type {
  KanbanColumnInput,
  KanbanColumnNode,
  TaskStatus,
} from '@/types/scrum';
import { useToast } from './ToastProvider';

const COLUMN_COLORS = [...BRUTAL_EPIC_COLORS, '#E2E8F0'] as const;
const CATEGORIES: TaskStatus[] = [
  'backlog',
  'todo',
  'in_progress',
  'blocked',
  'done',
];

type EditorCol = Omit<KanbanColumnInput, 'children'> & {
  uid: string;
  children: EditorCol[];
};

let uidCounter = 0;
function newUid(): string {
  uidCounter += 1;
  return `ed_${Date.now().toString(36)}_${uidCounter}`;
}

function withUids(nodes: KanbanColumnInput[]): EditorCol[] {
  return nodes.map((n) => ({
    ...n,
    uid: newUid(),
    children: withUids(n.children ?? []),
  }));
}

function inheritCat(nodes: EditorCol[], category: TaskStatus): EditorCol[] {
  return nodes.map((n) => ({
    ...n,
    category,
    children: inheritCat(n.children, category),
  }));
}

/** Roots follow Backlog → To Do → In Progress → Blocked → Done; same-category roots are grouped. */
function groupCanonical(nodes: EditorCol[]): EditorCol[] {
  const out: EditorCol[] = [];
  for (const cat of CATEGORIES) {
    const roots = nodes.filter((n) => n.category === cat);
    if (roots.length === 0) continue;
    const [first, ...rest] = roots;
    let group = first;
    if (rest.length > 0) {
      const base =
        first.children.length > 0
          ? first.children
          : [{ ...first, uid: `${first.uid}__self`, id: undefined, children: [] }];
      group = { ...first, children: [...base, ...rest] };
    }
    out.push({ ...group, children: inheritCat(group.children, cat) });
  }
  return out;
}

function slugKey(label: string, fallback: string): string {
  const slug = label
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '');
  return slug || fallback;
}

function nodeToInput(node: KanbanColumnNode): KanbanColumnInput {
  return {
    id: node.id,
    parentId: node.parentId,
    key: node.key,
    label: node.label,
    category: node.category,
    accent: node.accent,
    wipLimit: node.wipLimit,
    sortOrder: node.sortOrder,
    children: node.children.map(nodeToInput),
  };
}

function buildClassicPreset(): KanbanColumnInput[] {
  return [
    { key: 'backlog', label: 'Backlog', category: 'backlog', accent: '#E2E8F0', wipLimit: null, children: [] },
    { key: 'todo', label: 'To Do', category: 'todo', accent: '#FFE500', wipLimit: null, children: [] },
    { key: 'in_progress', label: 'In Progress', category: 'in_progress', accent: '#00E5FF', wipLimit: null, children: [] },
    { key: 'blocked', label: 'Blocked', category: 'blocked', accent: '#FF5C8A', wipLimit: null, children: [] },
    { key: 'done', label: 'Done', category: 'done', accent: '#A3E635', wipLimit: null, children: [] },
  ];
}

function buildDevFlowPreset(): KanbanColumnInput[] {
  return [
    { key: 'backlog', label: 'Backlog', category: 'backlog', accent: '#E2E8F0', wipLimit: null, children: [] },
    { key: 'todo', label: 'To Do', category: 'todo', accent: '#FFE500', wipLimit: null, children: [] },
    {
      key: 'in_progress',
      label: 'In Progress',
      category: 'in_progress',
      accent: '#00E5FF',
      wipLimit: null,
      children: [
        { key: 'in_development', label: 'In Development', category: 'in_progress', accent: '#00E5FF', wipLimit: null, children: [] },
        { key: 'in_qa', label: 'In QA', category: 'in_progress', accent: '#FFE500', wipLimit: null, children: [] },
        { key: 'in_tech_review', label: 'In TechReview', category: 'in_progress', accent: '#C084FC', wipLimit: null, children: [] },
      ],
    },
    { key: 'blocked', label: 'Blocked', category: 'blocked', accent: '#FF5C8A', wipLimit: null, children: [] },
    { key: 'done', label: 'Done', category: 'done', accent: '#A3E635', wipLimit: null, children: [] },
  ];
}

function buildAdvanced3LevelPreset(): KanbanColumnInput[] {
  return [
    { key: 'backlog', label: 'Backlog', category: 'backlog', accent: '#E2E8F0', wipLimit: null, children: [] },
    { key: 'todo', label: 'To Do', category: 'todo', accent: '#FFE500', wipLimit: null, children: [] },
    {
      key: 'in_progress',
      label: 'In Progress',
      category: 'in_progress',
      accent: '#00E5FF',
      wipLimit: null,
      children: [
        { key: 'in_development', label: 'In Development', category: 'in_progress', accent: '#00E5FF', wipLimit: null, children: [] },
        {
          key: 'in_qa',
          label: 'In QA',
          category: 'in_progress',
          accent: '#FFE500',
          wipLimit: null,
          children: [
            { key: 'auto_tests', label: 'Auto Tests', category: 'in_progress', accent: '#A3E635', wipLimit: null, children: [] },
            { key: 'manual_qa', label: 'Manual QA', category: 'in_progress', accent: '#FF9F1C', wipLimit: null, children: [] },
          ],
        },
        { key: 'in_tech_review', label: 'In TechReview', category: 'in_progress', accent: '#C084FC', wipLimit: null, children: [] },
      ],
    },
    { key: 'blocked', label: 'Blocked', category: 'blocked', accent: '#FF5C8A', wipLimit: null, children: [] },
    { key: 'done', label: 'Done', category: 'done', accent: '#A3E635', wipLimit: null, children: [] },
  ];
}

function updateAtPath(
  nodes: EditorCol[],
  path: number[],
  updater: (node: EditorCol) => EditorCol
): EditorCol[] {
  if (path.length === 0) return nodes;
  const [head, ...rest] = path;
  return nodes.map((node, idx) => {
    if (idx !== head) return node;
    if (rest.length === 0) return updater(node);
    return {
      ...node,
      children: updateAtPath(node.children, rest, updater),
    };
  });
}

function removeAtPath(
  nodes: EditorCol[],
  path: number[]
): EditorCol[] {
  if (path.length === 0) return nodes;
  const [head, ...rest] = path;
  if (rest.length === 0) {
    return nodes.filter((_, idx) => idx !== head);
  }
  return nodes.map((node, idx) =>
    idx === head
      ? { ...node, children: removeAtPath(node.children, rest) }
      : node
  );
}

function moveAtPath(
  nodes: EditorCol[],
  path: number[],
  direction: -1 | 1
): EditorCol[] {
  if (path.length === 0) return nodes;
  const [head, ...rest] = path;
  if (rest.length === 0) {
    const nextIdx = head + direction;
    if (nextIdx < 0 || nextIdx >= nodes.length) return nodes;
    const copy = [...nodes];
    const [item] = copy.splice(head, 1);
    copy.splice(nextIdx, 0, item);
    return copy;
  }
  return nodes.map((node, idx) =>
    idx === head
      ? { ...node, children: moveAtPath(node.children, rest, direction) }
      : node
  );
}

function assignSortOrders(nodes: EditorCol[]): EditorCol[] {
  return nodes.map((node, index) => ({
    ...node,
    key: slugKey(node.label, `col_${index + 1}`),
    label: node.label.trim() || `Columna ${index + 1}`,
    sortOrder: index,
    children: assignSortOrders(node.children),
  }));
}

interface ColumnEditorRowProps {
  node: EditorCol;
  path: number[];
  siblingCount: number;
  depth: number;
  onChange: (path: number[], next: EditorCol) => void;
  onAddChild: (path: number[]) => void;
  onRemove: (path: number[]) => void;
  onMove: (path: number[], direction: -1 | 1) => void;
}

function ColumnEditorRow({
  node,
  path,
  siblingCount,
  depth,
  onChange,
  onAddChild,
  onRemove,
  onMove,
}: ColumnEditorRowProps) {
  const index = path[path.length - 1] ?? 0;
  const children = node.children;
  const ink = getContrastInk(node.accent);

  return (
    <div
      className={`border-[3px] border-[var(--border-color)] p-3 space-y-3 ${
        depth === 0
          ? 'bg-[var(--bg-surface)] shadow-[4px_4px_0px_var(--shadow-color)]'
          : 'bg-[var(--bg-surface-muted)]'
      }`}
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <span
            className="brutal-badge"
            style={{ backgroundColor: node.accent, color: ink }}
          >
            Nivel {depth + 1} · {TASK_STATUS_LABEL[node.category]}
          </span>
          {children.length > 0 && (
            <span className="brutal-badge bg-[#0D0D0D] text-[#FFE500]">
              Grupo ({children.length} sub)
            </span>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          {depth > 0 && (
          <button
            type="button"
            disabled={index === 0}
            onClick={() => onMove(path, -1)}
            aria-label={`Subir ${node.label}`}
            className="brutal-btn brutal-btn-secondary px-2 py-1 text-xs"
          >
            <ArrowUp className="h-3.5 w-3.5" />
          </button>
          )}
          {depth > 0 && (
          <button
            type="button"
            disabled={index === siblingCount - 1}
            onClick={() => onMove(path, 1)}
            aria-label={`Bajar ${node.label}`}
            className="brutal-btn brutal-btn-secondary px-2 py-1 text-xs"
          >
            <ArrowDown className="h-3.5 w-3.5" />
          </button>
          )}
          <button
            type="button"
            onClick={() => onAddChild(path)}
            className="brutal-btn brutal-btn-cyan px-2.5 py-1 text-xs"
          >
            <Plus className="h-3.5 w-3.5" />
            <span>+ Sub-columna</span>
          </button>
          <button
            type="button"
            onClick={() => onRemove(path)}
            aria-label={`Eliminar ${node.label}`}
            className="brutal-btn brutal-btn-danger px-2 py-1 text-xs"
          >
            <Trash2 className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>

      <div className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-4">
        <div>
          <label className="mb-1 block font-mono text-[10px] font-bold uppercase brutal-text-muted">
            Etiqueta
          </label>
          <input
            type="text"
            value={node.label}
            onChange={(e) => {
              onChange(path, { ...node, label: e.target.value });
            }}
            className="brutal-input py-1.5 text-xs font-bold"
          />
        </div>

        <div>
          <label className="mb-1 block font-mono text-[10px] font-bold uppercase brutal-text-muted">
            Categoría Scrum
          </label>
          <select
            value={node.category}
            disabled={depth > 0}
            title={depth > 0 ? 'Hereda la categoría de su grupo' : undefined}
            onChange={(e) =>
              onChange(path, {
                ...node,
                category: e.target.value as TaskStatus,
              })
            }
            className="brutal-input py-1.5 font-mono text-xs font-bold"
          >
            {CATEGORIES.map((cat) => (
              <option key={cat} value={cat}>
                {TASK_STATUS_LABEL[cat]}
              </option>
            ))}
          </select>
        </div>

        <div>
          <label className="mb-1 block font-mono text-[10px] font-bold uppercase brutal-text-muted">
            Límite WIP opcional
          </label>
          <input
            type="number"
            min={1}
            max={50}
            value={node.wipLimit ?? ''}
            placeholder="Sin límite propio"
            onChange={(e) => {
              const raw = e.target.value.trim();
              onChange(path, {
                ...node,
                wipLimit: raw
                  ? Math.max(1, Math.min(50, Math.floor(Number(raw) || 1)))
                  : null,
              });
            }}
            className="brutal-input py-1.5 font-mono text-xs"
          />
        </div>

        <div>
          <span className="mb-1 block font-mono text-[10px] font-bold uppercase brutal-text-muted">
            Color Neo-Brutalista
          </span>
          <div className="flex flex-wrap gap-1.5 pt-1">
            {COLUMN_COLORS.map((hex) => (
              <button
                key={hex}
                type="button"
                onClick={() => onChange(path, { ...node, accent: hex })}
                aria-label={`Color ${hex}`}
                className={`h-6 w-6 border-2 border-[#0D0D0D] ${
                  node.accent === hex
                    ? 'outline outline-2 outline-offset-1 outline-[var(--border-color)]'
                    : ''
                }`}
                style={{ backgroundColor: hex }}
              />
            ))}
          </div>
        </div>
      </div>

      {children.length > 0 && (
        <div className="space-y-2.5 border-l-4 border-[var(--border-color)] pl-3 sm:pl-4">
          {children.map((child, childIdx) => (
            <ColumnEditorRow
              key={child.uid}
              node={child}
              path={[...path, childIdx]}
              siblingCount={children.length}
              depth={depth + 1}
              onChange={onChange}
              onAddChild={onAddChild}
              onRemove={onRemove}
              onMove={onMove}
            />
          ))}
        </div>
      )}
    </div>
  );
}

interface KanbanColumnCustomizerProps {
  open: boolean;
  projectId: string;
  projectName?: string;
  initialColumns: KanbanColumnNode[];
  onClose: () => void;
  onSaved: (columns: KanbanColumnNode[]) => void;
}

export function KanbanColumnCustomizer({
  open,
  projectId,
  projectName,
  initialColumns,
  onClose,
  onSaved,
}: KanbanColumnCustomizerProps) {
  const { showToast } = useToast();
  const [draftColumnsRaw, setDraftColumnsRaw] = useState<EditorCol[]>(() =>
    groupCanonical(withUids(initialColumns.map(nodeToInput)))
  );
  const draftColumns = draftColumnsRaw;
  const setDraftColumns = (
    next: EditorCol[] | ((prev: EditorCol[]) => EditorCol[])
  ) =>
    setDraftColumnsRaw((prev) =>
      groupCanonical(typeof next === 'function' ? next(prev) : next)
    );
  const [newLabel, setNewLabel] = useState('');
  const [newCategory, setNewCategory] = useState<TaskStatus>('todo');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (open) {
      setDraftColumns(
        withUids(
          initialColumns.length > 0
            ? initialColumns.map(nodeToInput)
            : buildClassicPreset()
        )
      );
    }
  }, [open, initialColumns]);

  if (!open) return null;

  const handleQuickAdd = () => {
    const label = newLabel.trim();
    if (!label) {
      showToast({
        type: 'warning',
        title: 'Escribe un nombre para la columna',
      });
      return;
    }
    setDraftColumns((prev) => [
      ...prev,
      {
        uid: newUid(),
        key: slugKey(label, `col_${Date.now()}`),
        label,
        category: newCategory,
        accent: '#FFE500',
        wipLimit: null,
        children: [],
      },
    ]);
    setNewLabel('');
  };

  const handleAddChild = (path: number[]) => {
    setDraftColumns((prev) =>
      updateAtPath(prev, path, (node) => ({
        ...node,
        children: [
          ...(node.children ?? []),
          {
            uid: newUid(),
            key: `sub_${Date.now()}`,
            label: `${node.label} · Sub`,
            category: node.category,
            accent: node.accent,
            wipLimit: null,
            children: [],
          },
        ],
      }))
    );
  };

  const handleRemove = (path: number[]) => {
    if (path.length === 1 && draftColumns.length <= 1) {
      showToast({
        type: 'warning',
        title: 'Mínimo 1 columna',
        message: 'El tablero necesita al menos una columna raíz.',
      });
      return;
    }
    setDraftColumns((prev) => removeAtPath(prev, path));
  };

  const handleSave = async () => {
    if (draftColumns.length === 0) return;
    setSaving(true);
    try {
      const normalized = assignSortOrders(draftColumns);
      const res = await fetch('/api/kanban/columns', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          projectId: projectId || null,
          columns: normalized,
        }),
      });
      const data = (await res.json()) as {
        columns?: KanbanColumnNode[];
        error?: string;
      };
      if (!res.ok || !data.columns) {
        showToast({
          type: 'error',
          title: 'Error al guardar columnas',
          message: data.error ?? 'Revisa la configuración de columnas.',
        });
        return;
      }

      showToast({
        type: 'success',
        title: 'Columnas Kanban actualizadas',
        message: projectId
          ? `Esquema guardado para ${projectName || 'el proyecto'}.`
          : 'Esquema global guardado.',
      });
      onSaved(data.columns);
      onClose();
    } catch {
      showToast({
        type: 'error',
        title: 'Error de red al guardar columnas',
      });
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/65 p-3 sm:p-5">
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="customizer-title"
        className="brutal-card-lg flex max-h-[92vh] w-full max-w-4xl flex-col overflow-hidden"
      >
        <div className="flex flex-wrap items-center justify-between gap-3 border-b-[3px] border-[var(--border-color)] bg-[var(--accent-yellow)] px-5 py-4 text-[#0D0D0D]">
          <div className="flex items-center gap-2.5">
            <Columns3 className="h-5 w-5" strokeWidth={2.5} />
            <div>
              <h2 id="customizer-title" className="text-lg font-extrabold">
                Configurar Columnas Multi-Nivel
              </h2>
              <p className="font-mono text-[11px] font-bold">
                Ámbito:{' '}
                {projectId
                  ? projectName || 'Proyecto seleccionado'
                  : 'Tablero Global (por defecto)'}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Cerrar configurador"
            className="brutal-btn bg-[#FFFFFF] px-2.5 py-1.5 text-xs text-[#0D0D0D]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="flex-1 space-y-4 overflow-y-auto p-4 sm:p-5">
          {/* 1-Click Presets */}
          <div className="border-2 border-[var(--border-color)] bg-[var(--bg-surface-muted)] p-3.5">
            <p className="mb-2 font-mono text-xs font-bold uppercase brutal-text-muted">
              Presets de 1 clic:
            </p>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => setDraftColumns(withUids(buildClassicPreset()))}
                className="brutal-btn brutal-btn-secondary text-xs"
              >
                Clásico (1 nivel)
              </button>
              <button
                type="button"
                onClick={() => setDraftColumns(withUids(buildDevFlowPreset()))}
                className="brutal-btn brutal-btn-cyan text-xs"
              >
                Dev Flow (2 niveles: Dev / QA / TechReview)
              </button>
              <button
                type="button"
                onClick={() => setDraftColumns(withUids(buildAdvanced3LevelPreset()))}
                className="brutal-btn brutal-btn-violet text-xs"
              >
                Flujo Avanzado (3 niveles)
              </button>
            </div>
          </div>

          {/* Recursive column list */}
          <div className="space-y-3">
            {draftColumns.map((col, idx) => (
              <ColumnEditorRow
                key={col.uid}
                node={col}
                path={[idx]}
                siblingCount={draftColumns.length}
                depth={0}
                onChange={(path, next) =>
                  setDraftColumns((prev) =>
                    updateAtPath(prev, path, () => next)
                  )
                }
                onAddChild={handleAddChild}
                onRemove={handleRemove}
                onMove={(path, dir) =>
                  setDraftColumns((prev) => moveAtPath(prev, path, dir))
                }
              />
            ))}
          </div>

          <div className="flex flex-wrap items-end gap-2 border-2 border-[var(--border-color)] bg-[var(--bg-surface-muted)] p-3">
            <div className="min-w-[200px] flex-1">
              <label className="mb-1 block font-mono text-[10px] font-bold uppercase brutal-text-muted">
                Nueva columna
              </label>
              <input
                type="text"
                value={newLabel}
                onChange={(e) => setNewLabel(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    handleQuickAdd();
                  }
                }}
                placeholder="Ej. Refinamiento"
                className="brutal-input py-1.5 text-xs font-bold"
              />
            </div>
            <div>
              <label className="mb-1 block font-mono text-[10px] font-bold uppercase brutal-text-muted">
                Se agrupa bajo
              </label>
              <select
                value={newCategory}
                onChange={(e) => setNewCategory(e.target.value as TaskStatus)}
                className="brutal-input py-1.5 font-mono text-xs font-bold"
              >
                {CATEGORIES.map((cat) => (
                  <option key={cat} value={cat}>
                    {TASK_STATUS_LABEL[cat]}
                  </option>
                ))}
              </select>
            </div>
            <button
              type="button"
              onClick={handleQuickAdd}
              className="brutal-btn brutal-btn-secondary text-xs"
            >
              <Plus className="h-4 w-4" />
              <span>Añadir columna</span>
            </button>
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-end gap-2.5 border-t-[3px] border-[var(--border-color)] bg-[var(--bg-surface-muted)] px-5 py-3.5">
          <button
            type="button"
            onClick={onClose}
            className="brutal-btn brutal-btn-secondary text-sm"
          >
            Cancelar
          </button>
          <button
            type="button"
            disabled={saving}
            onClick={() => void handleSave()}
            className="brutal-btn brutal-btn-lime text-sm"
          >
            {saving ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <Save className="h-4 w-4" />
            )}
            <span>Guardar Columnas</span>
          </button>
        </div>
      </div>
    </div>
  );
}
