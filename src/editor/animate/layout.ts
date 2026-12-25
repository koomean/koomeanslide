/** Where things are on the time line: sections, rows, ticks, snapping. Pure, in px at a scale of px per ms. */
import type { Timeline } from '../../engine';
import type { Animation, AnimProp, Id } from '../../model/types';
import { mainTrack, type Slot, type Timing, type Track } from './timing';

/** A step as a stretch of the time line. `index` is also the step number the playhead uses. */
export interface Section {
  track: Track;
  index: number;
  kind: 'auto' | 'click' | 'object';
  /** 1 for the first click; clicks on the same object count separately */
  number: number;
  elementId?: Id;
  /** ms until the last effect ends */
  duration: number;
  /** left edge of time 0, px */
  x: number;
  /** px from time 0 to the end of the section */
  w: number;
}

/** Room in front of time 0 of each section, where the click marker sits. */
export const GUTTER = 14;
const MIN_SECTION = 96;
const TAIL_PX = 56;

export function sectionsOf(tl: Timeline, scale: number): Section[] {
  const out: Section[] = [];
  let x = 0;
  const add = (track: Track, kind: Section['kind'], number: number, duration: number, elementId?: Id) => {
    const w = Math.max(MIN_SECTION, duration * scale + Math.max(TAIL_PX, 300 * scale));
    out.push({ track, index: out.length, kind, number, elementId, duration, x: x + GUTTER, w });
    x += GUTTER + w;
  };
  for (const s of tl.steps) add(mainTrack(s.index), s.index ? 'click' : 'auto', s.index, s.duration);
  for (const q of tl.sequences) for (const s of q.steps) add(`o:${q.elementId}:${s.index}`, 'object', s.index + 1, s.duration, q.elementId);
  return out;
}
export const totalWidth = (sections: Section[]): number => { const last = sections.at(-1); return last ? last.x + last.w : 0; };

/** The section and time under a position. Positions in a gutter belong to the section they lead into. */
export function timeAt(sections: Section[], x: number, scale: number): { section: Section; ms: number } {
  const section = sections.findLast(s => x >= s.x - GUTTER) ?? sections[0];
  return { section, ms: Math.max(0, (x - section.x) / scale) };
}

/** px per ms that shows everything in `width` px. */
export function fitScale(tl: Timeline, width: number): number {
  let low = MIN_SCALE, high = MAX_SCALE;
  if (totalWidth(sectionsOf(tl, low)) > width) return low;
  for (let i = 0; i < 24; i++) {
    const mid = Math.sqrt(low * high);
    if (totalWidth(sectionsOf(tl, mid)) > width) high = mid; else low = mid;
  }
  return Math.min(low, 0.4);
}
export const MIN_SCALE = 0.004, MAX_SCALE = 2;

/* ------------------------------------------------------------------ ticks */

const STEPS = [10, 20, 50, 100, 200, 500, 1000, 2000, 5000, 10_000, 30_000, 60_000, 300_000];
/** ms between labels and between small marks. */
export function tickSteps(scale: number): { major: number; minor: number } {
  const major = STEPS.find(s => s * scale >= 58) ?? STEPS.at(-1)!;
  const minor = STEPS.find(s => major % s === 0 && s * scale >= 7) ?? major;
  return { major, minor };
}
export const formatTick = (ms: number): string => (ms >= 60_000 ? `${Math.floor(ms / 60_000)}:${String(Math.floor((ms % 60_000) / 1000)).padStart(2, '0')}` : `${+(ms / 1000).toFixed(2)}`);

/* --------------------------------------------------------------- snapping */

export interface Snap { ms: number; guide: number | null }
/** The nearest candidate within reach, else the nearest whole step of the grid. */
export function snapTime(raw: number, candidates: readonly number[], reach: number, grid: number): Snap {
  let best: number | null = null;
  for (const c of candidates) if (Math.abs(c - raw) <= reach && (best === null || Math.abs(c - raw) < Math.abs(best - raw))) best = c;
  return best !== null ? { ms: best, guide: best } : { ms: Math.max(0, grid ? Math.round(raw / grid) * grid : raw), guide: null };
}
/** Snaps a bar by either of its ends. Returns where it starts. */
export function snapSpan(raw: number, length: number, candidates: readonly number[], reach: number, grid: number): Snap {
  const head = snapTime(raw, candidates, reach, grid), tail = snapTime(raw + length, candidates, reach, grid);
  if (tail.guide !== null && (head.guide === null || Math.abs(tail.ms - raw - length) < Math.abs(head.ms - raw)) && tail.ms - length >= 0) return { ms: tail.ms - length, guide: tail.guide };
  return head;
}

/* ------------------------------------------------------------------- rows */

export type Row =
  /** all animations of one element on one line; `alone` when that is the only one */
  | { kind: 'element'; key: string; target: Id; slots: Slot[]; open: boolean; alone: boolean; lanes: Map<Id, number>; laneCount: number }
  | { kind: 'anim'; key: string; target: Id; slots: [Slot]; last: boolean }
  | { kind: 'prop'; key: string; target: Id; slots: [Slot]; prop: AnimProp };

/** Animations of an element in the order of the list, the elements by their first animation. */
export function rowsOf(timing: Timing, closed: ReadonlySet<Id>, openKeys: ReadonlySet<Id>): Row[] {
  const groups = new Map<Id, Slot[]>();
  for (const s of timing.slots) { const g = groups.get(s.anim.target); if (g) g.push(s); else groups.set(s.anim.target, [s]); }
  const rows: Row[] = [];
  const props = (s: Slot) => {
    if (openKeys.has(s.anim.id)) for (const t of s.anim.tracks ?? []) rows.push({ kind: 'prop', key: `${s.anim.id}:${t.prop}`, target: s.anim.target, slots: [s], prop: t.prop });
  };
  for (const [target, slots] of groups) {
    const alone = slots.length === 1, open = !alone && !closed.has(target);
    rows.push({ kind: 'element', key: target, target, slots, open, alone, ...stack(slots) });
    if (alone) props(slots[0]);
    if (open) slots.forEach((s, i) => { rows.push({ kind: 'anim', key: s.anim.id, target, slots: [s], last: i === slots.length - 1 }); props(s); });
  }
  return rows;
}

/** Overlapping bars that share a line are laid out above each other, at most three deep. */
export function stack(slots: Slot[]): { lanes: Map<Id, number>; laneCount: number } {
  const ends = new Map<Track, number[]>(), lanes = new Map<Id, number>();
  let laneCount = 1;
  for (const s of slots.toSorted((a, b) => a.start - b.start || a.index - b.index)) {
    const used = ends.get(s.track) ?? [];
    ends.set(s.track, used);
    let lane = used.findIndex(end => end <= s.start + 1);
    if (lane < 0) lane = used.length < 3 ? used.length : 2;
    used[lane] = Math.max(s.end, s.start + 1);
    lanes.set(s.anim.id, lane);
    laneCount = Math.max(laneCount, lane + 1);
  }
  return { lanes, laneCount };
}

/* ------------------------------------------------------------------- bars */

export interface BarBox {
  /** px from time 0 of the section */
  left: number;
  /** one pass */
  width: number;
  /** left edges of the passes that follow, only the ones worth drawing */
  ghosts: number[];
  /** px until the last pass ends, or until the section ends for a loop */
  full: number;
  endless: boolean;
}
export function barBox(slot: Pick<Slot, 'start' | 'end' | 'pass'>, anim: Animation, section: Pick<Section, 'w'>, scale: number): BarBox {
  const left = slot.start * scale, width = slot.pass * scale, endless = anim.repeat.mode !== 'count';
  const full = Math.max(width, endless ? section.w - left - 4 : (slot.end - slot.start) * scale);
  const ghosts: number[] = [];
  if (width >= 6) for (let x = width; x < full - 1 && ghosts.length < 24; x += width) ghosts.push(x);
  return { left, width, ghosts, full, endless };
}
