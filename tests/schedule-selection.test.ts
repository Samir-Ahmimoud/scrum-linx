import { readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  SLOT_COUNT,
  SLOT_MIN,
  clampDay,
  clampSlot,
  selectionFromDrag,
  slotFromOffsetY,
} from '@/lib/ui/schedule-selection';

const ROOT = process.cwd();

function read(rel: string): string {
  return readFileSync(path.join(ROOT, rel), 'utf8');
}

describe('selección del calendario semanal', () => {
  it('cubre 48 franjas de 30 minutos en 24 horas', () => {
    expect(SLOT_MIN).toBe(30);
    expect(SLOT_COUNT).toBe(48);
  });

  it('selecciona una sola franja cuando no hay arrastre', () => {
    const selection = selectionFromDrag({ day: 2, slot: 18 }, { day: 2, slot: 18 });
    expect(selection).toEqual({ days: [2], startMin: 540, endMin: 570 });
  });

  it('extiende la selección a varios días y horas al arrastrar', () => {
    const selection = selectionFromDrag({ day: 1, slot: 18 }, { day: 3, slot: 21 });
    expect(selection.days).toEqual([1, 2, 3]);
    expect(selection.startMin).toBe(540);
    expect(selection.endMin).toBe(660);
  });

  it('normaliza el arrastre invertido hacia arriba y a la izquierda', () => {
    const forward = selectionFromDrag({ day: 1, slot: 18 }, { day: 3, slot: 21 });
    const backward = selectionFromDrag({ day: 3, slot: 21 }, { day: 1, slot: 18 });
    expect(backward).toEqual(forward);
  });

  it('recorta días y franjas fuera de rango en lugar de desbordar', () => {
    const selection = selectionFromDrag({ day: -4, slot: -3 }, { day: 99, slot: 999 });
    expect(selection.days).toEqual([0, 1, 2, 3, 4, 5, 6]);
    expect(selection.startMin).toBe(0);
    expect(selection.endMin).toBe(1440);
    expect(clampDay(Number.NaN)).toBe(0);
    expect(clampSlot(Number.POSITIVE_INFINITY)).toBe(0);
  });

  it('traduce el desplazamiento vertical a la franja correcta', () => {
    expect(slotFromOffsetY(0, 22)).toBe(0);
    expect(slotFromOffsetY(21, 22)).toBe(0);
    expect(slotFromOffsetY(22, 22)).toBe(1);
    expect(slotFromOffsetY(-40, 22)).toBe(0);
    expect(slotFromOffsetY(22 * 47 + 5, 22)).toBe(47);
    expect(slotFromOffsetY(22 * 200, 22)).toBe(47);
    expect(slotFromOffsetY(100, 0)).toBe(0);
  });
});

describe('cableado de punteros en /schedule', () => {
  const page = read('src/app/schedule/page.tsx');

  it('usa la geometría compartida en lugar de duplicar el cálculo', () => {
    expect(page).toContain("from '@/lib/ui/schedule-selection'");
    expect(page).toContain('selectionFromDrag(origin, { day, slot })');
    expect(page).toContain('slotFromOffsetY(event.clientY - rect.top, SLOT_PX)');
    expect(page).not.toContain('const SLOT_MIN = 30;');
  });

  it('captura el puntero para que el arrastre táctil siga recibiendo eventos', () => {
    expect(page).toContain('setPointerCapture(event.pointerId)');
    expect(page).toContain('onPointerMove={handleGridPointerMove}');
    expect(page).toContain('data-day-column={d}');
    expect(page).toContain("querySelectorAll<HTMLElement>('[data-day-column]')");
  });

  it('aborta y restaura la selección previa ante pointercancel', () => {
    expect(page).toContain('onPointerCancel={abortSelection}');
    expect(page).toContain('selectionSnapshotRef.current');
    expect(page).toContain('setSelectedDays(snapshot.selectedDays)');
  });

  it('expone un control accesible de modo táctil con aria-pressed', () => {
    expect(page).toContain("useState<'select' | 'scroll'>('select')");
    expect(page).toContain("aria-pressed={touchMode === 'select'}");
    expect(page).toContain("'Seleccionar franjas'");
    expect(page).toContain("'Desplazarse'");
  });

  it('aplica touch-action none solo a las columnas en modo selección', () => {
    expect(page).toContain(
      "touchMode === 'select' ? 'touch-none' : 'touch-pan-y'"
    );
    expect(page).toContain('brutal-scroll max-h-[640px] overflow-auto');
  });

  it('no inicia selección táctil en modo desplazamiento', () => {
    expect(page).toContain(
      "if (event.pointerType === 'touch' && touchMode === 'scroll') return;"
    );
  });

  it('captura el puntero en la rejilla para sobrevivir a pointer-events-none', () => {
    expect(page).toContain('grid.setPointerCapture(event.pointerId)');
    expect(page).toContain('grid.releasePointerCapture(id)');
    expect(page).toContain("dragging ? 'pointer-events-none' : ''");
  });

  it('conserva el botón explícito de eliminación y no borra con teclas', () => {
    expect(page).toContain('Eliminar bloque');
    expect(page).not.toContain("e.key === 'Delete'");
    expect(page).not.toContain("e.key === 'Backspace'");
  });
});
