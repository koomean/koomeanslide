import type { Id } from '../model/types';
import type { Screen, SlidePlay } from './controller';

/** One slide's progress with every start given as ms that have passed. Negative means still to come. */
export interface ElapsedPlay { slideId: Id; starts: (number | null)[]; settled: number; sequences: Record<Id, number[]> }
export interface PlaySnapshot {
  v: 1;
  play: ElapsedPlay;
  from: ElapsedPlay | null;
  /** ms since the running transition began */
  transition: number | null;
  screen: Screen;
  ended: boolean;
}

export const writePlay = (play: SlidePlay, now: number): ElapsedPlay => ({
  slideId: play.slideId, settled: play.settled,
  // Infinity, a step that never begins, does not survive JSON.
  starts: play.starts.map(at => (Number.isFinite(at) ? now - at : null)),
  sequences: Object.fromEntries(Object.entries(play.sequences).map(([id, s]) => [id, s.starts.map(at => now - at)])),
});

export const readPlay = (play: ElapsedPlay, now: number): SlidePlay => ({
  slideId: play.slideId, settled: play.settled,
  starts: play.starts.map(ms => (ms === null ? Infinity : now - ms)),
  sequences: Object.fromEntries(Object.entries(play.sequences).map(([id, starts]) => [id, { step: starts.length - 1, starts: starts.map(ms => now - ms) }])),
});

/** Messages take a moment, so a start time that moved by less than this is the same one. */
const JITTER = 80;
const near = (a: number[], b: number[]): boolean => a.length === b.length && a.every((v, i) => v === b[i] || Math.abs(v - b[i]) < JITTER);

/** Keeps the clocks that are already running when a repeated snapshot says the same, so nothing on screen jumps. */
export function rebase(old: SlidePlay | null, next: SlidePlay): SlidePlay {
  if (!old || old.slideId !== next.slideId || old.settled !== next.settled || !near(old.starts, next.starts)) return next;
  const a = old.sequences, b = next.sequences, keys = Object.keys(b);
  const same = keys.length === Object.keys(a).length && keys.every(id => a[id] && near(a[id].starts, b[id].starts));
  return same ? old : next;
}
