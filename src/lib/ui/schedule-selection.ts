export const SLOT_MIN = 30;
export const SLOT_COUNT = (24 * 60) / SLOT_MIN;

export interface SlotPoint {
  day: number;
  slot: number;
}

export interface SlotSelection {
  days: number[];
  startMin: number;
  endMin: number;
}

export function clampSlot(slot: number): number {
  if (!Number.isFinite(slot)) return 0;
  return Math.max(0, Math.min(SLOT_COUNT - 1, Math.trunc(slot)));
}

export function clampDay(day: number): number {
  if (!Number.isFinite(day)) return 0;
  return Math.max(0, Math.min(6, Math.trunc(day)));
}

export function slotFromOffsetY(offsetY: number, slotPx: number): number {
  if (!(slotPx > 0) || !Number.isFinite(offsetY)) return 0;
  return clampSlot(Math.floor(offsetY / slotPx));
}

export function selectionFromDrag(
  origin: SlotPoint,
  current: SlotPoint
): SlotSelection {
  const dayA = clampDay(origin.day);
  const dayB = clampDay(current.day);
  const slotA = clampSlot(origin.slot);
  const slotB = clampSlot(current.slot);
  const firstDay = Math.min(dayA, dayB);
  const lastDay = Math.max(dayA, dayB);
  const firstSlot = Math.min(slotA, slotB);
  const lastSlot = Math.max(slotA, slotB);

  return {
    days: Array.from({ length: lastDay - firstDay + 1 }, (_, i) => firstDay + i),
    startMin: firstSlot * SLOT_MIN,
    endMin: (lastSlot + 1) * SLOT_MIN,
  };
}
