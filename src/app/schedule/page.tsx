'use client';

import {
  AlertTriangle,
  CalendarClock,
  Eraser,
  Loader2,
  Paintbrush,
  Save,
  Shield,
  Trash2,
  X,
} from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState, type PointerEvent as ReactPointerEvent } from 'react';
import { useToast } from '@/components/ToastProvider';
import {
  CONTEXT_TAG_META,
  DAY_OF_WEEK_LABELS,
  SCHEDULE_BLOCK_META,
  getContrastInk,
} from '@/lib/ui/labels';
import {
  SLOT_COUNT,
  SLOT_MIN,
  selectionFromDrag,
  slotFromOffsetY,
  type SlotPoint,
} from '@/lib/ui/schedule-selection';
import type {
  LifeScheduleBlock,
  ProjectContextTag,
  ScheduleBlockType,
  ScheduleCapacitySummary,
} from '@/types/scrum';

const BLOCK_TYPES = Object.keys(SCHEDULE_BLOCK_META) as ScheduleBlockType[];
const CONTEXT_KEYS: ProjectContextTag[] = [
  'empresa',
  'personal',
  'fin_de_semana',
  'flexible',
];
const DAY_SHORT = ['L', 'M', 'X', 'J', 'V', 'S', 'D'];
const SLOT_PX = 22;

function toMin(hhmm: string): number {
  const [h, m] = hhmm.split(':').map((n) => Number.parseInt(n, 10));
  return (h || 0) * 60 + (m || 0);
}

function fromMin(min: number): string {
  const c = Math.max(0, Math.min(1440, min));
  return `${String(Math.floor(c / 60)).padStart(2, '0')}:${String(c % 60).padStart(2, '0')}`;
}

function round1(val: number): number {
  return Math.round(val * 10) / 10;
}

type ScheduleBlockPatch = Partial<
  Pick<
    LifeScheduleBlock,
    'dayOfWeek' | 'startTime' | 'endTime' | 'blockType' | 'label' | 'isProtected'
  >
>;

function buildBlockPatch(
  block: LifeScheduleBlock,
  next: ScheduleBlockPatch
): ScheduleBlockPatch | null {
  const patch: ScheduleBlockPatch = {};
  if (next.dayOfWeek !== undefined && next.dayOfWeek !== block.dayOfWeek) {
    patch.dayOfWeek = next.dayOfWeek;
  }
  if (next.startTime !== undefined && next.startTime !== block.startTime) {
    patch.startTime = next.startTime;
  }
  if (next.endTime !== undefined && next.endTime !== block.endTime) {
    patch.endTime = next.endTime;
  }
  if (next.blockType !== undefined && next.blockType !== block.blockType) {
    patch.blockType = next.blockType;
  }
  if (next.label !== undefined && next.label !== block.label) {
    patch.label = next.label;
  }
  if (
    next.isProtected !== undefined &&
    next.isProtected !== block.isProtected
  ) {
    patch.isProtected = next.isProtected;
  }
  return Object.keys(patch).length > 0 ? patch : null;
}

interface Segment {
  block: LifeScheduleBlock;
  start: number;
  end: number;
}

interface FocusedSegment {
  day: number;
  start: number;
  end: number;
}

export default function SchedulePage() {
  const { showToast } = useToast();

  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [blocks, setBlocks] = useState<LifeScheduleBlock[]>([]);
  const [capacity, setCapacity] = useState<ScheduleCapacitySummary | null>(null);

  const [selectedDays, setSelectedDays] = useState<number[]>([]);
  const [startMin, setStartMin] = useState(9 * 60);
  const [endMin, setEndMin] = useState(12 * 60);
  const [hasRange, setHasRange] = useState(false);

  const [blockType, setBlockType] = useState<ScheduleBlockType>('empresa');
  const [label, setLabel] = useState('');
  const [isProtected, setIsProtected] = useState(false);
  const [focusedBlock, setFocusedBlock] = useState<LifeScheduleBlock | null>(null);
  const [focusedSegment, setFocusedSegment] = useState<FocusedSegment | null>(null);
  const [editDay, setEditDay] = useState(0);
  const [editStart, setEditStart] = useState('09:00');
  const [editEnd, setEditEnd] = useState('10:00');
  const [editEndAtMidnight, setEditEndAtMidnight] = useState(false);
  const [editType, setEditType] = useState<ScheduleBlockType>('empresa');
  const [editLabel, setEditLabel] = useState('');
  const [editProtected, setEditProtected] = useState(false);
  const [editError, setEditError] = useState<string | null>(null);
  const [editSaving, setEditSaving] = useState(false);

  const dragRef = useRef<{ day: number; slot: number } | null>(null);
  const dragMovedRef = useRef(false);
  const gridRef = useRef<HTMLDivElement | null>(null);
  const selectionSnapshotRef = useRef<{
    selectedDays: number[];
    startMin: number;
    endMin: number;
    hasRange: boolean;
  } | null>(null);
  const [dragging, setDragging] = useState(false);
  const [protectedConflict, setProtectedConflict] = useState<string | null>(null);
  const captureRef = useRef<number | null>(null);
  const [touchMode, setTouchMode] = useState<'select' | 'scroll'>('select');

  const releaseCapture = useCallback(() => {
    const grid = gridRef.current;
    const id = captureRef.current;
    if (grid && id !== null && grid.hasPointerCapture(id)) {
      grid.releasePointerCapture(id);
    }
    captureRef.current = null;
  }, []);

  const applyResponse = useCallback(
    (data: {
      blocks?: LifeScheduleBlock[];
      capacitySummary?: ScheduleCapacitySummary;
    }) => {
      if (data.blocks) setBlocks(data.blocks);
      if (data.capacitySummary) setCapacity(data.capacitySummary);
    },
    []
  );

  const loadSchedule = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch('/api/schedule', { cache: 'no-store' });
      const data = await res.json();
      if (!res.ok) {
        showToast({ type: 'error', title: 'Error al cargar horarios', message: data.error });
        return;
      }
      applyResponse(data);
    } catch {
      showToast({ type: 'error', title: 'Error de red al cargar /api/schedule' });
    } finally {
      setLoading(false);
    }
  }, [applyResponse, showToast]);

  useEffect(() => {
    void loadSchedule();
  }, [loadSchedule]);

  useEffect(() => {
    const stop = () => {
      dragRef.current = null;
      setDragging(false);
      releaseCapture();
    };
    window.addEventListener('pointerup', stop);
    return () => window.removeEventListener('pointerup', stop);
  }, [releaseCapture]);

  useEffect(() => {
    if (!focusedBlock) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setFocusedBlock(null);
        setFocusedSegment(null);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [focusedBlock]);

  useEffect(() => {
    if (!focusedBlock) {
      setEditError(null);
      return;
    }
    setEditDay(focusedBlock.dayOfWeek);
    setEditStart(focusedBlock.startTime);
    setEditEndAtMidnight(focusedBlock.endTime === '24:00');
    setEditEnd(focusedBlock.endTime === '24:00' ? '23:59' : focusedBlock.endTime);
    setEditType(focusedBlock.blockType);
    setEditLabel(focusedBlock.label);
    setEditProtected(focusedBlock.isProtected);
    setEditError(null);
  }, [focusedBlock]);

  const segmentsByDay = useMemo(() => {
    const map: Segment[][] = [[], [], [], [], [], [], []];
    for (const block of blocks) {
      const s = toMin(block.startTime);
      const e = toMin(block.endTime);
      if (e > s) {
        map[block.dayOfWeek].push({ block, start: s, end: e });
      } else {
        map[block.dayOfWeek].push({ block, start: s, end: 1440 });
        if (e > 0) {
          map[(block.dayOfWeek + 1) % 7].push({ block, start: 0, end: e });
        }
      }
    }
    return map;
  }, [blocks]);

  const toggleDay = (day: number) => {
    setSelectedDays((prev) =>
      prev.includes(day) ? prev.filter((d) => d !== day) : [...prev, day].sort()
    );
  };

  const setDaysPreset = (days: number[]) => setSelectedDays(days);

  const updateSelection = (day: number, slot: number) => {
    const origin = dragRef.current;
    if (!origin) return;
    const next = selectionFromDrag(origin, { day, slot });
    setSelectedDays(next.days);
    setStartMin(next.startMin);
    setEndMin(next.endMin);
    setHasRange(true);
    setFocusedBlock(null);
    setFocusedSegment(null);
  };

  const slotFromPointer = (event: ReactPointerEvent<HTMLElement>): number => {
    const column = event.currentTarget.parentElement;
    const rect = column?.getBoundingClientRect();
    if (!rect) return 0;
    return slotFromOffsetY(event.clientY - rect.top, SLOT_PX);
  };

  const pointFromClient = (clientX: number, clientY: number): SlotPoint | null => {
    const grid = gridRef.current;
    if (!grid) return null;
    const columns = Array.from(
      grid.querySelectorAll<HTMLElement>('[data-day-column]')
    );
    for (let day = 0; day < columns.length; day += 1) {
      const rect = columns[day].getBoundingClientRect();
      if (clientX >= rect.left && clientX <= rect.right) {
        return { day, slot: slotFromOffsetY(clientY - rect.top, SLOT_PX) };
      }
    }
    return null;
  };

  const handleGridPointerMove = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (!dragRef.current) return;
    const point = pointFromClient(event.clientX, event.clientY);
    if (point) extendSelection(point.day, point.slot);
  };

  const beginSelection = (
    event: ReactPointerEvent<HTMLElement>,
    day: number,
    slot: number
  ) => {
    if (event.pointerType === 'touch' && touchMode === 'scroll') return;
    if (event.pointerType !== 'touch') event.preventDefault();
    const grid = gridRef.current;
    if (grid) {
      grid.setPointerCapture(event.pointerId);
      captureRef.current = event.pointerId;
    }
    selectionSnapshotRef.current = {
      selectedDays,
      startMin,
      endMin,
      hasRange,
    };
    dragMovedRef.current = false;
    dragRef.current = { day, slot };
    setDragging(true);
    updateSelection(day, slot);
  };

  const extendSelection = (day: number, slot: number) => {
    const origin = dragRef.current;
    if (!origin) return;
    if (origin.day !== day || origin.slot !== slot) {
      dragMovedRef.current = true;
    }
    updateSelection(day, slot);
  };

  const abortSelection = () => {
    const snapshot = selectionSnapshotRef.current;
    if (snapshot) {
      setSelectedDays(snapshot.selectedDays);
      setStartMin(snapshot.startMin);
      setEndMin(snapshot.endMin);
      setHasRange(snapshot.hasRange);
    }
    dragRef.current = null;
    setDragging(false);
    releaseCapture();
  };

  const rangeValid = hasRange && endMin > startMin && selectedDays.length > 0;

  const editEndValue = editEndAtMidnight ? '24:00' : editEnd;
  const editStartMin = toMin(editStart);
  const editEndMin = toMin(editEndValue);
  const editOvernight = editEndMin < editStartMin;
  const editValid =
    editLabel.trim().length > 0 &&
    editStartMin < 1440 &&
    editEndMin !== editStartMin;

  const callApi = async (
    url: string,
    body: unknown,
    okTitle: (data: Record<string, unknown>) => string
  ) => {
    setBusy(true);
    try {
      const res = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      });
      const data = await res.json();
      if (!res.ok) {
        const conflict =
          res.status === 409 || data.code === 'PROTECTED_BLOCK_OVERLAP';
        setProtectedConflict(
          conflict
            ? (data.error ?? 'La franja se solapa con un bloque protegido.')
            : null
        );
        showToast({
          type: 'error',
          title: conflict
            ? 'Solapamiento con bloque protegido'
            : 'No se pudo aplicar el cambio',
          message: data.error,
        });
        return;
      }
      setProtectedConflict(null);
      applyResponse(data);
      showToast({ type: 'success', title: okTitle(data) });
    } catch {
      showToast({ type: 'error', title: 'Error de red' });
    } finally {
      setBusy(false);
    }
  };

  const handlePaint = () => {
    if (!rangeValid) {
      showToast({
        type: 'warning',
        title: 'Selecciona días y una franja',
        message: 'Arrastra sobre el calendario o elige días con los botones.',
      });
      return;
    }
    const finalLabel = label.trim() || SCHEDULE_BLOCK_META[blockType].label;
    void callApi(
      '/api/schedule/batch',
      {
        days: selectedDays,
        startTime: fromMin(startMin),
        endTime: fromMin(endMin),
        blockType,
        label: finalLabel,
        isProtected,
        replaceOverlaps: true,
      },
      () =>
        `Añadido ${fromMin(startMin)}–${fromMin(endMin)} en ${selectedDays.length} día(s)`
    );
  };

  const handleCut = () => {
    if (!rangeValid) {
      showToast({
        type: 'warning',
        title: 'Selecciona días y una franja a quitar',
      });
      return;
    }
    void callApi(
      '/api/schedule/cut',
      {
        days: selectedDays,
        startTime: fromMin(startMin),
        endTime: fromMin(endMin),
      },
      (data) =>
        `Franja ${fromMin(startMin)}–${fromMin(endMin)} quitada (${String(
          data.affectedCount ?? 0
        )} bloque/s)`
    );
  };

  const handleDeleteBlock = async (block: LifeScheduleBlock) => {
    setBusy(true);
    try {
      const res = await fetch(`/api/schedule/${block.id}`, { method: 'DELETE' });
      const data = await res.json();
      if (!res.ok) {
        showToast({ type: 'error', title: 'No se pudo eliminar', message: data.error });
        return;
      }
      applyResponse(data);
      setFocusedBlock(null);
      setFocusedSegment(null);
      showToast({ type: 'warning', title: `Bloque "${block.label}" eliminado` });
    } catch {
      showToast({ type: 'error', title: 'Error de red al eliminar' });
    } finally {
      setBusy(false);
    }
  };

  const closeBlockEditor = () => {
    setFocusedBlock(null);
    setFocusedSegment(null);
    setEditError(null);
  };

  const handleSaveBlock = async () => {
    if (!focusedBlock) return;
    if (!editValid) {
      setEditError(
        'Revisa los campos: la etiqueta es obligatoria y el fin debe ser distinto al inicio.'
      );
      return;
    }
    const patch = buildBlockPatch(focusedBlock, {
      dayOfWeek: editDay,
      startTime: editStart,
      endTime: editEndValue,
      blockType: editType,
      label: editLabel.trim(),
      isProtected: editProtected,
    });
    if (!patch) {
      showToast({ type: 'info', title: 'Sin cambios que guardar' });
      return;
    }
    setEditSaving(true);
    setEditError(null);
    try {
      const res = await fetch(`/api/schedule/${focusedBlock.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(patch),
      });
      const data = await res.json();
      if (!res.ok) {
        setEditError(
          data.error ?? 'No se pudo guardar el bloque. Tus cambios siguen aquí.'
        );
        showToast({
          type: 'error',
          title:
            res.status === 409
              ? 'Conflicto con bloque protegido'
              : 'Cambios rechazados por la API',
          message: data.error,
        });
        return;
      }
      applyResponse(data);
      if (data.block) {
        const saved = data.block as LifeScheduleBlock;
        setFocusedBlock(data.block as LifeScheduleBlock);
        const savedStart = toMin(saved.startTime);
        const savedEnd = toMin(saved.endTime);
        setFocusedSegment({
          day: saved.dayOfWeek,
          start: savedStart,
          end: savedEnd > savedStart ? savedEnd : 1440,
        });
      }
      showToast({
        type: 'success',
        title: `Bloque "${editLabel.trim()}" actualizado`,
      });
    } catch {
      setEditError('Error de red al guardar. Tus cambios siguen aquí.');
      showToast({ type: 'error', title: 'Error de red al guardar el bloque' });
    } finally {
      setEditSaving(false);
    }
  };

  const overloaded = Boolean(
    capacity && capacity.totalPendingTaskHours > capacity.totalWeeklyAvailableHours
  );

  if (loading) {
    return (
      <div className="brutal-card flex items-center gap-3 p-6">
        <Loader2 className="h-5 w-5 animate-spin" />
        <span className="font-mono text-sm font-bold">
          Cargando calendario semanal...
        </span>
      </div>
    );
  }

  return (
    <div className="space-y-5">
      <section className="brutal-card-lg bg-[var(--accent-lime)] p-5 text-[#0D0D0D]">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <span className="brutal-badge bg-[#0D0D0D] text-[#A3E635]">
              CALENDARIO SEMANAL INTERACTIVO
            </span>
            <h1 className="mt-2 text-2xl font-extrabold sm:text-3xl">
              Horarios Vitales y Capacidad Real
            </h1>
            <p className="mt-1 text-sm font-medium">
              Arrastra sobre la rejilla (varios días y horas a la vez), pinta
              bloques o quita solo una franja sin tocar el resto.
            </p>
          </div>
          <div className="brutal-badge bg-[#FFFFFF] px-3 py-2 text-xs text-[#0D0D0D]">
            <CalendarClock className="h-4 w-4" />
            <span>{blocks.length} bloques</span>
          </div>
        </div>
      </section>

      {overloaded && capacity && (
        <div
          role="alert"
          className="brutal-card flex items-start gap-3 bg-[var(--accent-coral)] p-4 text-[#0D0D0D]"
        >
          <AlertTriangle className="h-5 w-5 shrink-0" />
          <p className="text-sm font-bold">
            Tienes {round1(capacity.totalPendingTaskHours)}h pendientes frente a{' '}
            {round1(capacity.totalWeeklyAvailableHours)}h semanales netas.
          </p>
        </div>
      )}

      {capacity && (
        <section className="grid gap-4 lg:grid-cols-4">
          <div className="brutal-card p-4">
            <span className="flex items-center gap-1.5 font-mono text-xs font-bold uppercase brutal-text-muted">
              <Shield className="h-3.5 w-3.5" /> Protegidas
            </span>
            <p className="mt-2 font-mono text-2xl font-extrabold">
              {round1(capacity.weeklyProtectedHours)}h
            </p>
          </div>
          <div className="brutal-card p-4">
            <span className="font-mono text-xs font-bold uppercase brutal-text-muted">
              Disponibles netas
            </span>
            <p className="mt-2 font-mono text-2xl font-extrabold">
              {round1(capacity.totalWeeklyAvailableHours)}h
            </p>
          </div>
          <div
            className={`brutal-card p-4 ${
              overloaded ? 'bg-[var(--accent-coral)] text-[#0D0D0D]' : ''
            }`}
          >
            <span className="font-mono text-xs font-bold uppercase">
              Pendientes en tareas
            </span>
            <p className="mt-2 font-mono text-2xl font-extrabold">
              {round1(capacity.totalPendingTaskHours)}h
            </p>
          </div>
          <div className="brutal-card p-4">
            <span className="font-mono text-xs font-bold uppercase brutal-text-muted">
              Por contexto
            </span>
            <div className="mt-2 flex flex-wrap gap-1.5">
              {CONTEXT_KEYS.map((key) => (
                <span
                  key={key}
                  className="brutal-badge"
                  style={{
                    backgroundColor: CONTEXT_TAG_META[key].color,
                    color: getContrastInk(CONTEXT_TAG_META[key].color),
                  }}
                >
                  {CONTEXT_TAG_META[key].label}{' '}
                  {round1(capacity.weeklyWorkHoursByContext[key] ?? 0)}h
                </span>
              ))}
            </div>
          </div>
        </section>
      )}

      {/* Toolbar */}
      <section className="brutal-card space-y-4 p-4">
        <div className="flex flex-wrap items-center gap-2">
          <span className="font-mono text-xs font-bold uppercase">Días:</span>
          {DAY_SHORT.map((d, i) => {
            const active = selectedDays.includes(i);
            return (
              <button
                key={d}
                type="button"
                aria-pressed={active}
                title={DAY_OF_WEEK_LABELS[i]}
                onClick={() => toggleDay(i)}
                className={`brutal-btn brutal-tap-target h-9 w-9 p-0 text-sm ${
                  active
                    ? 'bg-[var(--accent-cyan)] text-[#0D0D0D]'
                    : 'brutal-btn-secondary'
                }`}
              >
                {d}
              </button>
            );
          })}
          <button type="button" onClick={() => setDaysPreset([0, 1, 2, 3, 4])} className="brutal-btn brutal-btn-secondary px-2.5 py-1 text-xs">
            L–V
          </button>
          <button type="button" onClick={() => setDaysPreset([5, 6])} className="brutal-btn brutal-btn-secondary px-2.5 py-1 text-xs">
            Finde
          </button>
          <button type="button" onClick={() => setDaysPreset([0, 1, 2, 3, 4, 5, 6])} className="brutal-btn brutal-btn-secondary px-2.5 py-1 text-xs">
            Todos
          </button>
          <button
            type="button"
            onClick={() => {
              setSelectedDays([]);
              setHasRange(false);
            }}
            className="brutal-btn brutal-btn-secondary px-2.5 py-1 text-xs"
          >
            Limpiar
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            aria-pressed={touchMode === 'select'}
            onClick={() =>
              setTouchMode((prev) => (prev === 'select' ? 'scroll' : 'select'))
            }
            className={`brutal-btn brutal-tap-target px-2.5 py-1 text-xs ${
              touchMode === 'select'
                ? 'bg-[var(--accent-cyan)] text-[#0D0D0D]'
                : 'brutal-btn-secondary'
            }`}
          >
            {touchMode === 'select' ? 'Seleccionar franjas' : 'Desplazarse'}
          </button>
          <p className="font-mono text-xs brutal-text-muted">
            {touchMode === 'select'
              ? 'Modo táctil de selección: arrastra sobre la rejilla para marcar franjas y el desplazamiento vertical queda bloqueado. También puedes fijar días y horas con los controles de arriba.'
              : 'Modo táctil de desplazamiento: desliza para recorrer el calendario y la selección táctil queda desactivada. Con ratón o teclado el arrastre sigue seleccionando franjas.'}
          </p>
        </div>

        <div className="flex flex-wrap items-end gap-3">
          <div>
            <label className="mb-1 block font-mono text-[10px] font-bold uppercase brutal-text-muted">
              Desde
            </label>
            <input
              type="time"
              step={900}
              value={fromMin(startMin)}
              onChange={(e) => {
                setStartMin(toMin(e.target.value));
                setHasRange(true);
              }}
              className="brutal-input py-1.5 font-mono text-sm"
            />
          </div>
          <div>
            <label className="mb-1 block font-mono text-[10px] font-bold uppercase brutal-text-muted">
              Hasta
            </label>
            <input
              type="time"
              step={900}
              value={fromMin(Math.min(endMin, 1439))}
              onChange={(e) => {
                setEndMin(toMin(e.target.value));
                setHasRange(true);
              }}
              className="brutal-input py-1.5 font-mono text-sm"
            />
          </div>
          <div>
            <label className="mb-1 block font-mono text-[10px] font-bold uppercase brutal-text-muted">
              Tipo
            </label>
            <select
              value={blockType}
              onChange={(e) => {
                const next = e.target.value as ScheduleBlockType;
                setBlockType(next);
                setIsProtected(SCHEDULE_BLOCK_META[next].defaultProtected);
              }}
              className="brutal-input py-1.5 font-mono text-sm"
            >
              {BLOCK_TYPES.map((t) => (
                <option key={t} value={t}>
                  {SCHEDULE_BLOCK_META[t].label}
                </option>
              ))}
            </select>
          </div>
          <div className="min-w-[160px] flex-1">
            <label className="mb-1 block font-mono text-[10px] font-bold uppercase brutal-text-muted">
              Etiqueta
            </label>
            <input
              type="text"
              value={label}
              onChange={(e) => setLabel(e.target.value)}
              placeholder={SCHEDULE_BLOCK_META[blockType].label}
              className="brutal-input py-1.5 text-sm"
            />
          </div>
          <label className="flex items-center gap-1.5 pb-2 font-mono text-xs font-bold">
            <input
              type="checkbox"
              checked={isProtected}
              onChange={(e) => setIsProtected(e.target.checked)}
            />
            Protegido
          </label>
          <button
            type="button"
            disabled={busy}
            onClick={handlePaint}
            className="brutal-btn brutal-btn-lime text-sm"
          >
            <Paintbrush className="h-4 w-4" />
            <span>Pintar en días</span>
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={handleCut}
            className="brutal-btn brutal-btn-danger text-sm"
          >
            <Eraser className="h-4 w-4" />
            <span>Quitar franja</span>
          </button>
        </div>

        <p className="font-mono text-xs brutal-text-muted">
          {rangeValid
            ? `Selección: ${selectedDays
                .map((d) => DAY_OF_WEEK_LABELS[d])
                .join(', ')} · ${fromMin(startMin)}–${fromMin(endMin)}`
            : 'Arrastra sobre el calendario para seleccionar días y horas.'}
        </p>

        {protectedConflict && (
          <div
            role="alert"
            className="flex flex-wrap items-start justify-between gap-2 border-2 border-[var(--border-color)] bg-[var(--accent-coral)] p-3 text-[#0D0D0D]"
          >
            <p className="flex items-start gap-2 text-xs font-bold">
              <Shield className="mt-0.5 h-4 w-4 shrink-0" />
              <span>{protectedConflict}</span>
            </p>
            <button
              type="button"
              onClick={() => setProtectedConflict(null)}
              aria-label="Descartar aviso de solapamiento"
              className="brutal-btn bg-[#FFFFFF] px-2 py-1 text-xs text-[#0D0D0D]"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        )}

        {focusedBlock && (
          <form
            onSubmit={(event) => {
              event.preventDefault();
              void handleSaveBlock();
            }}
            aria-label={`Editar bloque ${focusedBlock.label}`}
            className="space-y-3 border-2 border-[var(--border-color)] bg-[var(--bg-surface-muted)] p-3"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="font-mono text-xs font-bold">
                Editando {DAY_OF_WEEK_LABELS[focusedBlock.dayOfWeek]} ·{' '}
                {focusedBlock.startTime}–{focusedBlock.endTime} ·{' '}
                {focusedBlock.label}
              </span>
              <button
                type="button"
                aria-label="Cerrar editor de bloque"
                onClick={closeBlockEditor}
                className="brutal-btn brutal-btn-secondary px-2 py-1"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>

            <div className="flex flex-wrap items-end gap-3">
              <div>
                <label
                  htmlFor="block-day"
                  className="mb-1 block font-mono text-[10px] font-bold uppercase brutal-text-muted"
                >
                  Día
                </label>
                <select
                  id="block-day"
                  value={editDay}
                  onChange={(event) => setEditDay(Number(event.target.value))}
                  className="brutal-input py-1.5 font-mono text-sm"
                >
                  {DAY_OF_WEEK_LABELS.map((name, index) => (
                    <option key={name} value={index}>
                      {name}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label
                  htmlFor="block-start"
                  className="mb-1 block font-mono text-[10px] font-bold uppercase brutal-text-muted"
                >
                  Inicio
                </label>
                <input
                  id="block-start"
                  type="time"
                  step={900}
                  value={editStart}
                  onChange={(event) => setEditStart(event.target.value)}
                  className="brutal-input py-1.5 font-mono text-sm"
                />
              </div>
              <div>
                <label
                  htmlFor="block-end"
                  className="mb-1 block font-mono text-[10px] font-bold uppercase brutal-text-muted"
                >
                  Fin
                </label>
                <input
                  id="block-end"
                  type="time"
                  step={900}
                  value={editEnd}
                  disabled={editEndAtMidnight}
                  onChange={(event) => setEditEnd(event.target.value)}
                  aria-describedby="block-end-hint"
                  className="brutal-input py-1.5 font-mono text-sm disabled:opacity-60"
                />
                <label
                  htmlFor="block-end-midnight"
                  className="mt-1 flex items-center gap-1.5 font-mono text-[10px] font-bold"
                >
                  <input
                    id="block-end-midnight"
                    type="checkbox"
                    checked={editEndAtMidnight}
                    onChange={(event) =>
                      setEditEndAtMidnight(event.target.checked)
                    }
                  />
                  Termina a las 24:00
                </label>
              </div>
            </div>

            <div className="flex flex-wrap items-end gap-3">
              <div>
                <label
                  htmlFor="block-type"
                  className="mb-1 block font-mono text-[10px] font-bold uppercase brutal-text-muted"
                >
                  Tipo
                </label>
                <select
                  id="block-type"
                  value={editType}
                  onChange={(event) =>
                    setEditType(event.target.value as ScheduleBlockType)
                  }
                  className="brutal-input py-1.5 font-mono text-sm"
                >
                  {BLOCK_TYPES.map((type) => (
                    <option key={type} value={type}>
                      {SCHEDULE_BLOCK_META[type].label}
                    </option>
                  ))}
                </select>
              </div>
              <div className="min-w-[160px] flex-1">
                <label
                  htmlFor="block-label"
                  className="mb-1 block font-mono text-[10px] font-bold uppercase brutal-text-muted"
                >
                  Etiqueta
                </label>
                <input
                  id="block-label"
                  type="text"
                  value={editLabel}
                  onChange={(event) => setEditLabel(event.target.value)}
                  className="brutal-input py-1.5 text-sm"
                />
              </div>
              <label
                htmlFor="block-protected"
                className="flex items-center gap-1.5 pb-2 font-mono text-xs font-bold"
              >
                <input
                  id="block-protected"
                  type="checkbox"
                  checked={editProtected}
                  onChange={(event) => setEditProtected(event.target.checked)}
                />
                Protegido
              </label>
            </div>

            <p
              id="block-end-hint"
              className="font-mono text-[10px] brutal-text-muted"
            >
              El input de hora no admite 24:00: marca la casilla para terminar
              el día. Un fin menor que el inicio se guarda como bloque nocturno.
            </p>

            {editOvernight && (
              <p className="font-mono text-[10px] font-bold">
                Bloque nocturno: {editStart}–{editEndValue} cruza la medianoche.
              </p>
            )}

            {editError && (
              <p
                role="alert"
                className="border-2 border-[var(--border-color)] bg-[var(--accent-coral)] p-2 text-xs font-bold text-[#0D0D0D]"
              >
                {editError}
              </p>
            )}

            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                disabled={busy}
                onClick={() => {
                  if (!focusedSegment) return;
                  void callApi(
                    '/api/schedule/cut',
                    {
                      days: [focusedSegment.day],
                      startTime: fromMin(focusedSegment.start),
                      endTime: fromMin(focusedSegment.end),
                      blockTypes: [focusedBlock.blockType],
                      blockId: focusedBlock.id,
                    },
                    () => 'Franja quitada solo en este día'
                  ).then(() => closeBlockEditor());
                }}
                className="brutal-btn brutal-btn-secondary px-2.5 py-1 text-xs"
              >
                <Eraser className="h-3.5 w-3.5" />
                <span>Quitar solo este día</span>
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={() => void handleDeleteBlock(focusedBlock)}
                className="brutal-btn brutal-btn-danger px-2.5 py-1 text-xs"
              >
                <Trash2 className="h-3.5 w-3.5" />
                <span>Eliminar bloque</span>
              </button>
              <button
                type="submit"
                disabled={editSaving || busy}
                className="brutal-btn brutal-btn-lime px-2.5 py-1 text-xs"
              >
                {editSaving ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <Save className="h-3.5 w-3.5" />
                )}
                <span>{editSaving ? 'Guardando...' : 'Guardar cambios'}</span>
              </button>
              <button
                type="button"
                disabled={editSaving}
                onClick={closeBlockEditor}
                className="brutal-btn brutal-btn-secondary px-2.5 py-1 text-xs"
              >
                <span>Cancelar</span>
              </button>
              <button
                type="button"
                aria-label="Cerrar editor"
                onClick={closeBlockEditor}
                className="brutal-btn brutal-btn-secondary px-2 py-1"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
          </form>
        )}
      </section>

      {/* 7-column calendar grid */}
      <section className="brutal-card overflow-hidden">
        <div
          role="region"
          aria-label="Calendario semanal de siete columnas"
          tabIndex={0}
          className="brutal-scroll max-h-[640px] overflow-auto"
        >
          <div
            ref={gridRef}
            onPointerMove={handleGridPointerMove}
            onPointerCancel={abortSelection}
            className="grid min-w-[760px] grid-cols-[56px_repeat(7,minmax(0,1fr))]"
          >
            <div className="sticky top-0 z-20 border-b-[3px] border-[var(--border-color)] bg-[var(--bg-surface)]" />
            {DAY_OF_WEEK_LABELS.map((name, d) => (
              <button
                key={name}
                type="button"
                onClick={() => toggleDay(d)}
                className={`sticky top-0 z-20 border-b-[3px] border-l-2 border-[var(--border-color)] px-2 py-2 font-mono text-xs font-extrabold uppercase ${
                  selectedDays.includes(d)
                    ? 'bg-[var(--accent-cyan)] text-[#0D0D0D]'
                    : 'bg-[var(--bg-surface)]'
                }`}
              >
                {name}
              </button>
            ))}

            {/* hour labels */}
            <div className="relative" style={{ height: SLOT_COUNT * SLOT_PX }}>
              {Array.from({ length: 24 }, (_, h) => (
                <span
                  key={h}
                  className="absolute right-1.5 font-mono text-[10px] font-bold brutal-text-muted"
                  style={{ top: h * 2 * SLOT_PX - 6 }}
                >
                  {String(h).padStart(2, '0')}:00
                </span>
              ))}
            </div>

            {DAY_OF_WEEK_LABELS.map((name, d) => (
              <div
                key={name}
                data-day-column={d}
                className={`relative select-none border-l-2 border-[var(--border-color)] ${
                  touchMode === 'select' ? 'touch-none' : 'touch-pan-y'
                }`}
                style={{ height: SLOT_COUNT * SLOT_PX }}
              >
                {Array.from({ length: SLOT_COUNT }, (_, slot) => {
                  const inSel =
                    hasRange &&
                    selectedDays.includes(d) &&
                    slot * SLOT_MIN >= startMin &&
                    (slot + 1) * SLOT_MIN <= endMin;
                  return (
                    <div
                      key={slot}
                      onPointerDown={(e) => beginSelection(e, d, slot)}
                      className={`cursor-crosshair border-t ${
                        slot % 2 === 0
                          ? 'border-[var(--border-color)]/40'
                          : 'border-dashed border-[var(--border-color)]/15'
                      } ${inSel ? 'bg-[var(--accent-yellow)]/45' : ''}`}
                      style={{ height: SLOT_PX }}
                    />
                  );
                })}

                {segmentsByDay[d].map((seg, i) => {
                  const meta = SCHEDULE_BLOCK_META[seg.block.blockType];
                  const top = (seg.start / SLOT_MIN) * SLOT_PX;
                  const height = Math.max(
                    ((seg.end - seg.start) / SLOT_MIN) * SLOT_PX,
                    SLOT_PX
                  );
                  const segRange = `${fromMin(seg.start)}–${fromMin(seg.end)}`;
                  return (
                    <button
                      key={`${seg.block.id}-${i}`}
                      type="button"
                      aria-label={`${seg.block.label} ${segRange}${
                        seg.block.isProtected ? ' (protegido)' : ''
                      }`}
                      onPointerDown={(e) =>
                        beginSelection(e, d, slotFromPointer(e))
                      }
                      onClick={() => {
                        if (dragMovedRef.current) {
                          dragMovedRef.current = false;
                          return;
                        }
                        setFocusedSegment({ day: d, start: seg.start, end: seg.end });
                        setFocusedBlock(seg.block);
                      }}
                      title={`${seg.block.label} ${segRange}`}
                      className={`absolute left-1 right-1 overflow-hidden border-2 border-[var(--border-color)] px-1.5 py-0.5 text-left font-mono text-[10px] font-bold leading-tight ${
                        dragging ? 'pointer-events-none' : ''
                      }`}
                      style={{
                        top,
                        height,
                        backgroundColor: meta.color,
                        color: getContrastInk(meta.color),
                        opacity: dragging ? 0.55 : 1,
                      }}
                    >
                      {seg.block.isProtected && '🛡 '}
                      {seg.block.label}
                      <br />
                      {segRange}
                    </button>
                  );
                })}
              </div>
            ))}
          </div>
        </div>
      </section>

      <p className="font-mono text-xs brutal-text-muted">
        Los bloques alimentan el Scrum Master, las Dailies y el Chatbot Global.
      </p>
    </div>
  );
}
