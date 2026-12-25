/**
 * When each animation of a slide starts and what it waits for, as plain facts, and the way back from facts to start types
 * and delays. Pure: everything takes a slide and returns new animations. Untouched animations keep their identity.
 */
import { buildTimeline, type Step, type Timeline } from '../../engine';
import type { Animation, AnimStart, Id, Slide } from '../../model/types';
import { partCounter } from './parts';

/** 'm0' is the automatic step, 'm1' the first click, 'o:<element>:<n>' the n-th click on an object. */
export type Track = string;
export const mainTrack = (step: number): Track => `m${step}`;
export const isMain = (track: Track): boolean => track[0] === 'm';
export const objectOf = (track: Track): Id | null => (isMain(track) ? null : track.slice(2, track.lastIndexOf(':')));

export interface Slot {
  anim: Animation;
  index: number;
  track: Track;
  step: Step;
  /** ms from the start of the step */
  start: number;
  end: number;
  pass: number;
  /** index of the animation it waits for, or -1 */
  dep: number;
  /** waits for the one above it in the list, not for a chosen one */
  implicit: boolean;
}
export interface Timing { tl: Timeline; slots: Slot[]; byId: Map<Id, Slot>; tracks: Track[] }

/**
 * Index of the animation each one waits for. The same rules as engine/schedule.ts, including the way circles are broken;
 * tests compare the two.
 */
function dependencies(anims: Animation[]): number[] {
  const index = new Map<Id, number>();
  anims.forEach((a, i) => { if (!index.has(a.id)) index.set(a.id, i); });
  const deps = anims.map(({ start }, i) => {
    if (start.on === 'click' || start.on === 'object') return -1;
    const ref = start.ref === undefined ? undefined : index.get(start.ref);
    return ref === undefined || ref === i ? i - 1 : ref;
  });
  for (let circle = findCircle(deps); circle; circle = findCircle(deps)) {
    for (const i of circle) if (deps[i] > i) deps[i] = i - 1;
  }
  return deps;
}

/** The members of one circle, or null. */
function findCircle(deps: number[]): number[] | null {
  const seen = new Int32Array(deps.length).fill(-1);
  for (let i = 0; i < deps.length; i++) {
    let at = i;
    while (at >= 0 && seen[at] < 0) { seen[at] = i; at = deps[at]; }
    if (at < 0 || seen[at] !== i) continue;
    const circle = [at];
    for (let next = deps[at]; next !== at; next = deps[next]) circle.push(next);
    return circle;
  }
  return null;
}

/** Reads the timing of a slide. Pass its timeline when there is one already, to save the work. */
export function readTiming(slide: Slide, tl: Timeline = buildTimeline(slide, partCounter(slide))): Timing {
  const home = new Map<Id, { track: Track; step: Step; start: number; end: number; pass: number }>();
  const tracks: Track[] = [];
  const read = (track: Track, step: Step) => {
    tracks.push(track);
    for (const { anim, start, end, pass } of step.items) home.set(anim.id, { track, step, start, end, pass });
  };
  for (const step of tl.steps) read(mainTrack(step.index), step);
  for (const seq of tl.sequences) for (const step of seq.steps) read(`o:${seq.elementId}:${step.index}`, step);

  const anims = slide.animations.filter(a => home.has(a.id));
  const deps = dependencies(anims);
  const slots = anims.map((anim, index): Slot => {
    const dep = deps[index], { start } = anim;
    const named = (start.on === 'with' || start.on === 'after') && start.ref !== undefined && dep >= 0 && anims[dep].id === start.ref;
    return { anim, index, dep, implicit: dep >= 0 && !named, ...home.get(anim.id)! };
  });
  return { tl, slots, byId: new Map(slots.map(s => [s.anim.id, s])), tracks };
}

export const joinsGroup = (s: Slot): boolean => s.implicit && s.anim.start.on === 'with';

/**
 * Delays as people read them. The engine counts "with previous" from the delayed start of the neighbour above. Everyone
 * coming from PowerPoint expects it to count from where the group begins, so that one delay does not push the next.
 */
export function shownDelays(timing: Timing): number[] {
  const shown: number[] = [];
  for (const s of timing.slots) shown.push(joinsGroup(s) ? s.anim.delay + shown[s.dep] : s.anim.delay);
  return shown;
}

/** The animation whose start the group of "with previous" animations hangs on. */
export function groupRoot(timing: Timing, slot: Slot): Slot {
  let at = slot;
  while (joinsGroup(at)) at = timing.slots[at.dep];
  return at;
}

export const tidy = (ms: number): number => Math.round(ms * 1000) / 1000 + 0;

const sameStart = (a: AnimStart, b: AnimStart): boolean => a.on === b.on
  && ('ref' in a ? a.ref : undefined) === ('ref' in b ? b.ref : undefined)
  && (a.on !== 'object' || (b.on === 'object' && a.elementId === b.elementId));

export function withStart(anim: Animation, start: AnimStart, delay: number): Animation {
  const d = tidy(delay);
  return sameStart(anim.start, start) && Math.abs(anim.delay - d) < 0.002 ? anim : { ...anim, start, delay: d };
}

/** Every animation that waits, directly or through others, for one of ids. */
export function dependentsOf(timing: Timing, ids: ReadonlySet<Id>): Set<Id> {
  const out = new Set<Id>();
  for (const s of timing.slots) {
    for (let at = s.dep; at >= 0; at = timing.slots[at].dep) {
      if (ids.has(timing.slots[at].anim.id)) { out.add(s.anim.id); break; }
    }
  }
  return out;
}

/* ---------------------------------------------------------------- arrange */

export interface Arrangement {
  /** every animation in its new list order */
  order: Animation[];
  /** track and start of each one; the tracks may be new names */
  place: Map<Id, { track: Track; start: number }>;
  /** Animations the user moved. All others keep their start type, and never notice. */
  moved: ReadonlySet<Id>;
  /** main tracks in play order; empty ones disappear */
  main: Track[];
  /** Moved animations that must wait for a chosen one in their track. Their start has to agree with it. */
  refs?: ReadonlyMap<Id, { on: 'with' | 'after'; ref: Id }>;
}

/**
 * Writes start types, references and delays for a new arrangement, so that every animation plays exactly where `place` says.
 * Animations that were not moved keep "with" and "after" and keep what they wait for as long as it is still in their step.
 */
export function arrange(timing: Timing, plan: Arrangement): Animation[] {
  const { moved, place, refs } = plan;
  const trackOf = (id: Id) => place.get(id)?.track;
  const startOf = (id: Id) => place.get(id)!.start;
  const lengthOf = (id: Id) => { const s = timing.byId.get(id); return s ? s.end - s.start : 0; };
  const order = plan.order.filter(a => place.has(a.id));

  const groups = new Map<Track, Animation[]>();
  for (const a of order) {
    const t = trackOf(a.id)!, list = groups.get(t);
    if (list) list.push(a); else groups.set(t, [a]);
  }
  const heads = new Map<Track, Animation>();
  for (const [track, group] of groups) {
    const old = group.find(a => { const s = timing.byId.get(a.id); return !!s && s.track === track && s.dep < 0 && !moved.has(a.id); });
    const first = group.find(a => !refs?.has(a.id)) ?? group[0];
    heads.set(track, track !== 'm0' && old && !moved.has(first.id) ? old : first);
  }

  const list = placeHeads(order, groups, heads, plan.main);
  const at = new Map(list.map((a, i) => [a.id, i]));
  const root = new Map<Id, Id>();
  const deps: number[] = list.map(() => -1);
  const starts: AnimStart[] = [];

  const wait = (i: number, on: 'with' | 'after', dep: Id, implicit: boolean) => {
    deps[i] = at.get(dep)!;
    starts[i] = implicit && deps[i] === i - 1 ? { on } : { on, ref: dep };
  };
  list.forEach((anim, i) => {
    const track = trackOf(anim.id)!, head = heads.get(track)!, slot = timing.byId.get(anim.id);
    root.set(anim.id, anim.id);
    if (head.id === anim.id) {
      const elementId = objectOf(track);
      starts[i] = track === 'm0' ? (anim.start.on === 'after' ? { on: 'after' } : { on: 'with' }) : elementId ? { on: 'object', elementId } : { on: 'click' };
      return;
    }
    const here = (id: Id | undefined): id is Id => id !== undefined && id !== anim.id && trackOf(id) === track;
    const chosen = refs?.get(anim.id);
    if (chosen && here(chosen.ref)) { wait(i, chosen.on, chosen.ref, false); return; }
    const above = i > 0 && here(list[i - 1].id) ? list[i - 1].id : undefined;
    // What it waited for, or the nearest thing that one waited for, that is still in this step.
    let old = slot && slot.dep >= 0 ? timing.slots[slot.dep] : undefined;
    while (old && !here(old.anim.id)) old = old.dep >= 0 ? timing.slots[old.dep] : undefined;
    const free = !slot || moved.has(anim.id);

    if (anim.start.on === 'after') {
      const nearest = above ?? list.slice(0, i).findLast(a => here(a.id))?.id;
      wait(i, 'after', free && !(old && moved.has(old.anim.id)) ? nearest ?? head.id : old?.anim.id ?? head.id, !slot || slot.implicit);
      return;
    }
    const joins = !slot || slot.dep < 0 || joinsGroup(slot);
    const oldRoot = slot && joins ? groupRoot(timing, slot).anim.id : undefined;
    if (joins && above && (free || root.get(above) === oldRoot || !here(oldRoot))) {
      wait(i, 'with', above, true);
      root.set(anim.id, root.get(above)!);
      return;
    }
    const dep = joins ? (here(oldRoot) ? oldRoot : head.id) : old?.anim.id ?? head.id;
    wait(i, 'with', dep, joins);
    if (joins && deps[i] === i - 1) root.set(anim.id, root.get(dep)!);
  });

  // A moved animation can end up waiting for one that waits for it. The step's first animation waits for nothing, so it is always safe.
  for (let circle = findCircle(deps); circle; circle = findCircle(deps)) {
    const weak = circle.find(i => moved.has(list[i].id)) ?? circle.find(i => { const s = starts[i]; return !('ref' in s) || !s.ref; }) ?? circle[0];
    wait(weak, 'with', heads.get(trackOf(list[weak].id)!)!.id, false);
  }

  return list.map((anim, i) => {
    const dep = deps[i], slot = timing.byId.get(anim.id), start = starts[i];
    // Same reference as before: the stored delay is kept to the digit.
    if (slot && !moved.has(anim.id) && dep >= 0 && slot.dep >= 0 && timing.slots[slot.dep].anim.id === list[dep].id && startOf(anim.id) === slot.start
      && slot.anim.start.on === start.on && startOf(list[dep].id) === timing.slots[slot.dep].start) return sameStart(anim.start, start) ? anim : { ...anim, start };
    const base = dep < 0 ? 0 : startOf(list[dep].id) + (start.on === 'after' ? lengthOf(list[dep].id) : 0);
    return withStart(anim, start, startOf(anim.id) - base);
  });
}

/** Steps are counted by the list order of the animations that open them. Regroups the list when that order would be wrong. */
function placeHeads(order: Animation[], groups: Map<Track, Animation[]>, heads: Map<Track, Animation>, main: Track[]): Animation[] {
  const mains = main.filter(t => groups.has(t));
  const objects = [...groups.keys()].filter(t => !isMain(t) && !main.includes(t));
  const first = heads.get('m0');
  const list = first ? [first, ...order.filter(a => a !== first)] : order;
  const at = new Map(list.map((a, i) => [a.id, i]));
  const rising = (tracks: Track[]) => tracks.every((t, i) => i === 0 || at.get(heads.get(t)!.id)! > at.get(heads.get(tracks[i - 1])!.id)!);
  const byObject = new Map<Id, Track[]>();
  for (const t of objects.toSorted((a, b) => rank(a) - rank(b))) byObject.set(objectOf(t)!, [...byObject.get(objectOf(t)!) ?? [], t]);
  if (rising(mains.filter(t => t !== 'm0')) && [...byObject.values()].every(rising)) return list;
  const front = (t: Track) => { const h = heads.get(t)!; return [h, ...groups.get(t)!.filter(a => a !== h)]; };
  return [...mains.flatMap(front), ...[...byObject.values()].flat().flatMap(front)];
}
const rank = (track: Track): number => Number(track.slice(track.lastIndexOf(':') + 1));
