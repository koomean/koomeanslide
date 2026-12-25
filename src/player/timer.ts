/** The presenter's stopwatch. Times are wall-clock ms, so it survives a reload of the page. */
export interface ShowTimer {
  /** ms counted before the current run */
  before: number;
  /** when the current run began, or null while paused */
  since: number | null;
  /** planned length in ms */
  target: number | null;
  /** the first step forward starts it, unless it was used by hand before */
  waiting: boolean;
}

export const newTimer = (target: number | null = null): ShowTimer => ({ before: 0, since: null, target, waiting: true });
export const elapsed = (timer: ShowTimer, now: number): number => timer.before + (timer.since === null ? 0 : Math.max(0, now - timer.since));
export const isRunning = (timer: ShowTimer): boolean => timer.since !== null;

export const startTimer = (timer: ShowTimer, now: number): ShowTimer => (timer.since !== null ? timer : { ...timer, since: now, waiting: false });
export const pauseTimer = (timer: ShowTimer, now: number): ShowTimer => ({ ...timer, before: elapsed(timer, now), since: null, waiting: false });
/** Back to zero. A running timer goes on running from there. */
export const resetTimer = (timer: ShowTimer, now: number): ShowTimer => ({ ...timer, before: 0, since: timer.since === null ? null : now, waiting: timer.since === null });

export type Pace = 'fine' | 'soon' | 'over';
/** How the time left looks: 'soon' in the last tenth, at most the last five minutes. */
export function pace(timer: ShowTimer, now: number): Pace {
  if (timer.target === null) return 'fine';
  const left = timer.target - elapsed(timer, now);
  return left < 0 ? 'over' : left <= Math.min(timer.target / 10, 300_000) ? 'soon' : 'fine';
}

/** 4:05, or 1:04:05 from an hour on. */
export function clockText(ms: number): string {
  const total = Math.floor(Math.abs(ms) / 1000), h = Math.floor(total / 3600), m = Math.floor(total / 60) % 60, s = String(total % 60).padStart(2, '0');
  return h ? `${h}:${String(m).padStart(2, '0')}:${s}` : `${m}:${s}`;
}
