export const TIMEBOX_API_MAX_SECONDS = 3600;

export interface TimeboxState {
  started: boolean;
  running: boolean;
  accumulatedMs: number;
  runStartedAtMs: number | null;
}

export function createTimeboxState(): TimeboxState {
  return {
    started: false,
    running: false,
    accumulatedMs: 0,
    runStartedAtMs: null,
  };
}

export function resetTimebox(): TimeboxState {
  return createTimeboxState();
}

export function startTimebox(state: TimeboxState, nowMs: number): TimeboxState {
  if (state.running) return state;
  return {
    started: true,
    running: true,
    accumulatedMs: Math.max(0, state.accumulatedMs),
    runStartedAtMs: nowMs,
  };
}

export function pauseTimebox(state: TimeboxState, nowMs: number): TimeboxState {
  if (!state.running) return state;
  return {
    started: state.started,
    running: false,
    accumulatedMs: elapsedMsAt(state, nowMs),
    runStartedAtMs: null,
  };
}

export function elapsedMsAt(state: TimeboxState, nowMs: number): number {
  const base = Math.max(0, state.accumulatedMs);
  if (!state.running || state.runStartedAtMs === null) return base;
  return base + Math.max(0, nowMs - state.runStartedAtMs);
}

export function elapsedSecondsAt(state: TimeboxState, nowMs: number): number {
  return Math.floor(elapsedMsAt(state, nowMs) / 1000);
}

export function clampTimeboxSeconds(seconds: number): number {
  if (!Number.isFinite(seconds)) return 0;
  return Math.max(0, Math.min(TIMEBOX_API_MAX_SECONDS, Math.trunc(seconds)));
}
