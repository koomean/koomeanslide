/** Edits to timing and order. Every function is pure: it returns the slide's new list of animations. */
import type { Animation, AnimStart, Id, Slide, SlideElement } from '../../model/types';
import { cloneAnimations, uid } from '../../model/factory';
import { walk } from '../../model/transform';
import { shuffle } from '../../engine/random';
import type { Timeline } from '../../engine';
import {
  type Arrangement, arrange, groupRoot, isMain, joinsGroup, mainTrack, objectOf, readTiming, shownDelays, type Slot, tidy, type Timing, type Track, withStart,
} from './timing';

const NEW = 'm+';
type Place = Arrangement['place'];

const placesOf = (t: Timing): Place => new Map(t.slots.map(s => [s.anim.id, { track: s.track, start: s.start }]));
const mainOf = (t: Timing): Track[] => t.tl.steps.map(s => mainTrack(s.index));
const list = (t: Timing): Animation[] => t.slots.map(s => s.anim);

/** Puts items behind the last animation of a track, or where the track belongs when it is empty or new. */
function insertAt(order: Animation[], items: Animation[], place: Place, track: Track, main: Track[]): Animation[] {
  const ids = new Set(items.map(a => a.id)), rest = order.filter(a => !ids.has(a.id));
  let at = rest.findLastIndex(a => place.get(a.id)?.track === track) + 1;
  if (!at && track !== 'm0') {
    const later = new Set(main.slice(main.indexOf(track) + 1));
    const next = isMain(track) ? rest.findIndex(a => later.has(place.get(a.id)?.track ?? '')) : -1;
    at = next < 0 ? rest.length : next;
  }
  return rest.toSpliced(at, 0, ...items);
}

/**
 * The animation to insert behind so that something starting at `start` counts its delay forwards. A step can hold several groups
 * that follow each other ("after previous"); the item belongs to the last group that has begun by then. Undefined: at the end.
 */
function neighbour(t: Timing, track: Track, start: number, moved: ReadonlySet<Id>): Id | undefined {
  const roots = t.slots.filter(s => s.track === track && !moved.has(s.anim.id) && (s.dep < 0 || (s.implicit && s.anim.start.on === 'after')));
  const fits = roots.findLastIndex(s => s.start - s.anim.delay <= start + 0.01);
  // Right behind the root, so that whatever comes "after previous" still follows the same animation as before.
  return fits < 0 || fits === roots.length - 1 ? undefined : roots[fits].anim.id;
}

/* ------------------------------------------------------------------ steps */

/** Step n of the click order (0 is automatic), a new click before step n, or a click on an object. A number past the end adds a click. */
export type StepTarget = number | { before: number } | { object: Id; step: number };

/**
 * Moves animations to another step. They keep their time from the start of the step unless `starts` says otherwise.
 * Every other animation keeps its step, its time and its start type.
 * `fresh` items were only just put at the end of the list, so they get a place even when that is in the same step.
 */
export function setStep(slide: Slide, ids: readonly Id[], step: StepTarget, starts?: ReadonlyMap<Id, number>, tl?: Timeline, fresh = false): Animation[] {
  const t = readTiming(slide, tl), moved = new Set(ids), place = placesOf(t);
  const main = mainOf(t);
  let track: Track;
  if (typeof step === 'number') {
    track = step < main.length ? mainTrack(Math.max(0, step)) : NEW;
    if (track === NEW) main.push(NEW);
  } else if ('before' in step) {
    track = NEW;
    main.splice(Math.max(1, step.before), 0, NEW);
  } else track = `o:${step.object}:${step.step}`;

  const items = t.slots.filter(s => moved.has(s.anim.id));
  for (const s of items) place.set(s.anim.id, { track, start: Math.max(0, starts?.get(s.anim.id) ?? s.start) });
  const staying = !fresh && items.every(s => s.track === track);
  const behind = staying ? undefined : neighbour(t, track, Math.min(...items.map(s => place.get(s.anim.id)!.start)), moved);
  const anims = items.map(s => s.anim), rest = list(t).filter(a => !moved.has(a.id));
  const order = staying ? list(t) : behind ? rest.toSpliced(rest.findIndex(a => a.id === behind) + 1, 0, ...anims) : insertAt(list(t), anims, place, track, main);
  // Staying in the step is a change of time only, and that must not touch the order or the start types.
  if (staying) return setStarts(slide, new Map(items.map(s => [s.anim.id, place.get(s.anim.id)!.start])), t.tl);
  return arrange(t, { order, place, moved, main });
}

/** Changes the place of a whole click. from and to count clicks: 1 is the first. */
export function moveStep(slide: Slide, from: number, to: number, tl?: Timeline): Animation[] {
  const t = readTiming(slide, tl), main = mainOf(t);
  if (from < 1 || to < 1 || from >= main.length || to >= main.length || from === to) return slide.animations;
  main.splice(to, 0, ...main.splice(from, 1));
  return arrange(t, { order: list(t), place: placesOf(t), moved: new Set(), main });
}

/* ------------------------------------------------------------------- time */

export interface Retime { start?: number; duration?: number }

/**
 * Sets starts (ms from the start of the step) and durations. What waits for a changed animation follows it, except
 * "with previous" neighbours: they belong to the same moment, not to the one that was dragged.
 */
export function retime(slide: Slide, changes: ReadonlyMap<Id, Retime>, tl?: Timeline): Animation[] {
  const t = readTiming(slide, tl), done: ({ start: number; end: number; delay: number } | undefined)[] = [];
  const settle = (s: Slot): { start: number; end: number; delay: number } => {
    const hit = done[s.index];
    if (hit) return hit;
    const dep = s.dep >= 0 ? t.slots[s.dep] : undefined, ref = dep && settle(dep);
    const base = !ref ? 0 : s.anim.start.on === 'after' ? ref.end : ref.start;
    const change = changes.get(s.anim.id);
    let { delay } = s.anim, start = Math.max(0, base + delay);
    const want = change?.start !== undefined ? Math.max(0, change.start) : joinsGroup(s) && changes.get(dep!.anim.id)?.start !== undefined ? s.start : undefined;
    if (want !== undefined) { start = want; delay = want - base; }
    const stretch = change?.duration === undefined ? 0 : (Math.max(0, change.duration) - s.anim.duration) * (s.anim.autoReverse ? 2 : 1);
    const times = s.pass > 0 ? (s.end - s.start) / s.pass : 1;
    return (done[s.index] = { start, end: start + (s.pass + stretch) * times, delay });
  };
  return t.slots.map(s => {
    const { delay } = settle(s), duration = changes.get(s.anim.id)?.duration;
    const next = withStart(s.anim, s.anim.start, delay);
    return duration === undefined || tidy(duration) === s.anim.duration ? next : { ...next, duration: Math.max(0, tidy(duration)) };
  });
}

export const setStarts = (slide: Slide, starts: ReadonlyMap<Id, number>, tl?: Timeline): Animation[] =>
  retime(slide, new Map([...starts].map(([id, start]) => [id, { start }])), tl);

/** Makes one animation begin at a time counted from the start of its step. */
export const setStartTime = (slide: Slide, id: Id, msFromStepStart: number, tl?: Timeline): Animation[] =>
  setStarts(slide, new Map([[id, msFromStepStart]]), tl);

/** Sets the delay as it is shown: for "with previous" it counts from where the group begins. */
export function setShownDelay(slide: Slide, ids: readonly Id[], delay: number, tl?: Timeline): Animation[] {
  const t = readTiming(slide, tl), shown = shownDelays(t);
  for (const id of ids) { const s = t.byId.get(id); if (s) shown[s.index] = delay; }
  return fromShown(t, list(t), shown);
}

/** Back from shown delays to stored ones. `anims` may carry new start types; the order is the timing's own. */
function fromShown(t: Timing, anims: Animation[], shown: number[]): Animation[] {
  return anims.map((a, i) => {
    const previous = a.start.on === 'with' && i > 0 && (a.start.ref === undefined || !t.byId.has(a.start.ref) || a.start.ref === a.id);
    return withStart(a, a.start, previous ? shown[i] - shown[i - 1] : shown[i]);
  });
}

/* ------------------------------------------------------------ start types */

export type StartChoice = { on: 'auto' } | AnimStart;

/**
 * Changes how animations start. "Click", "with previous" and "after previous" are read literally, as in PowerPoint: what comes
 * below in the list goes along. A chosen animation or object moves only the animations themselves.
 */
export function setStartType(slide: Slide, ids: readonly Id[], choice: StartChoice, tl?: Timeline): Animation[] {
  const t = readTiming(slide, tl), shown = shownDelays(t), picked = new Set(ids);
  if (choice.on === 'auto') return setStep(slide, ids, 0, new Map(ids.map(id => [id, Math.max(0, shown[t.byId.get(id)?.index ?? 0] ?? 0)])), t.tl);
  if (choice.on === 'object') {
    let next = slide;
    for (const id of ids) {
      const now = readTiming(next, next === slide ? t.tl : undefined), s = now.byId.get(id);
      if (!s) continue;
      const step = 1 + Math.max(-1, ...now.tracks.filter(k => k.startsWith(`o:${choice.elementId}:`)).map(k => Number(k.slice(k.lastIndexOf(':') + 1))));
      next = { ...next, animations: setStep(next, [id], { object: choice.elementId, step }, new Map([[id, Math.max(0, shown[t.byId.get(id)!.index])]]), now.tl) };
    }
    return next.animations;
  }
  if ((choice.on === 'with' || choice.on === 'after') && choice.ref !== undefined) return attach(t, ids.filter(id => id !== choice.ref), choice.on, choice.ref, shown);
  return fromShown(t, list(t).map(a => (picked.has(a.id) ? { ...a, start: { on: choice.on } as AnimStart } : a)), shown);
}

/** Lets animations wait for a chosen one, in that one's step. */
function attach(t: Timing, ids: Id[], on: 'with' | 'after', ref: Id, shown: number[]): Animation[] {
  const anchor = t.byId.get(ref);
  if (!anchor) return list(t);
  const place = placesOf(t), moved = new Set(ids), base = on === 'after' ? anchor.end : anchor.start;
  const items = t.slots.filter(s => moved.has(s.anim.id));
  for (const s of items) place.set(s.anim.id, { track: anchor.track, start: Math.max(0, base + shown[s.index]) });
  const main = mainOf(t);
  const away = items.filter(s => s.track !== anchor.track).map(s => s.anim);
  return arrange(t, { order: insertAt(list(t), away, place, anchor.track, main), place, moved, main, refs: new Map(ids.map(id => [id, { on, ref }])) });
}

/* ------------------------------------------------------------- list order */

/**
 * Moves animations to a place in the list: position `at` within a track, counted without the moved ones.
 * "With" and "click" join the group at that place and keep their shown delay; "after" follows the one above.
 */
export function moveInList(slide: Slide, ids: readonly Id[], track: Track, at: number, tl?: Timeline): Animation[] {
  const t = readTiming(slide, tl), moved = new Set(ids), place = placesOf(t), shown = shownDelays(t), main = mainOf(t);
  if (isMain(track) && !main.includes(track)) main.push(track);
  const items = t.slots.filter(s => moved.has(s.anim.id)).map(s => s.anim);
  const rest = list(t).filter(a => !moved.has(a.id)), group = rest.filter(a => place.get(a.id)!.track === track);
  const above = group[Math.min(at, group.length) - 1], below = group[at];
  const order = above ? rest.toSpliced(rest.indexOf(above) + 1, 0, ...items)
    : below ? rest.toSpliced(rest.indexOf(below), 0, ...items) : insertAt(list(t), items, place, track, main);

  const settled = new Map<Id, number>();
  let previous = above ? t.byId.get(above.id)! : undefined;
  let groupStart = previous ? groupRoot(t, previous).start - groupRoot(t, previous).anim.delay : 0;
  let previousEnd = previous?.end ?? 0;
  for (const a of items) {
    const s = t.byId.get(a.id)!, dep = s.dep >= 0 ? t.slots[s.dep] : undefined;
    let start: number;
    if (dep && settled.has(dep.anim.id) && dep.track === s.track) start = settled.get(dep.anim.id)! + s.start - dep.start;
    else if (a.start.on === 'after' && previous) { start = previousEnd + a.delay; groupStart = previousEnd; } else start = groupStart + shown[s.index];
    start = Math.max(0, start);
    settled.set(a.id, start);
    place.set(a.id, { track, start });
    previous = s; previousEnd = start + s.end - s.start;
  }
  return arrange(t, { order, place, moved, main });
}
export const NEW_CLICK: Track = NEW;

/* ----------------------------------------------------- add, copy and remove */

/** Adds animations as they are at the end, or so that the first one starts at a moment of a step. */
export function insertAnims(slide: Slide, anims: Animation[], at?: { step: StepTarget; ms: number }): Animation[] {
  const next = [...slide.animations, ...anims];
  if (!at || !anims.length) return next;
  const t = readTiming({ ...slide, animations: next }), ids = anims.map(a => a.id).filter(id => t.byId.has(id));
  const first = Math.min(...ids.map(id => t.byId.get(id)!.start));
  return setStep({ ...slide, animations: next }, ids, at.step, new Map(ids.map(id => [id, at.ms + t.byId.get(id)!.start - first])), t.tl, true);
}

/** Copies follow their originals on the time line: the first copy starts when the last original has ended. */
export function duplicateAnims(slide: Slide, ids: readonly Id[], tl?: Timeline): { animations: Animation[]; ids: Id[] } {
  const t = readTiming(slide, tl), picked = t.slots.filter(s => ids.includes(s.anim.id));
  const copies = new Map<Id, Id>();
  let next = slide.animations;
  for (const track of new Set(picked.map(s => s.track))) {
    const group = picked.filter(s => s.track === track), to = Math.max(...group.map(s => s.end));
    const step: StepTarget = isMain(track) ? group[0].step.index : { object: track.slice(2, track.lastIndexOf(':')), step: group[0].step.index };
    const made = copyWithStarts(group);
    group.forEach((s, i) => copies.set(s.anim.id, made[i].id));
    next = insertAnims({ ...slide, animations: next }, made, { step, ms: to });
  }
  return { animations: next, ids: [...copies.values()] };
}

/** Copies whose delays alone carry their relative starts: a first click and the rest with it. */
function copyWithStarts(group: Slot[], target?: Id): Animation[] {
  const from = Math.min(...group.map(s => s.start));
  let previous = from;
  return structuredClone(group.map(s => s.anim)).map((a, i) => {
    const start = group[i].start, delay = tidy(start - previous);
    previous = start;
    return { ...a, id: uid(), target: target ?? a.target, start: i ? { on: 'with' as const } : { on: 'click' as const }, delay: i ? delay : tidy(start - from) };
  });
}

/**
 * Pastes copied animations onto elements. Copies of animations that are still on this slide play at the same time as their
 * originals. Those from elsewhere are added at the end with their clicks intact.
 */
export function pasteAnims(slide: Slide, clip: readonly Animation[], targets: readonly Id[], tl?: Timeline): { animations: Animation[]; ids: Id[] } {
  const t = readTiming(slide, tl), added: Id[] = [];
  const originals = clip.map(a => t.byId.get(a.id)).filter((s): s is Slot => !!s);
  let next = slide.animations;
  for (const target of targets) {
    if (originals.length !== clip.length) {
      const made = cloneAnimations([...clip], new Map(clip.map(a => [a.target, target])));
      if (made[0] && made[0].start.on !== 'object') made[0] = { ...made[0], start: { on: 'click' } };
      next = [...next, ...made];
      added.push(...made.map(a => a.id));
      continue;
    }
    for (const track of new Set(originals.map(s => s.track))) {
      const group = originals.filter(s => s.track === track), made = copyWithStarts(group, target);
      const step: StepTarget = isMain(track) ? group[0].step.index : { object: track.slice(2, track.lastIndexOf(':')), step: group[0].step.index };
      next = insertAnims({ ...slide, animations: next }, made, { step, ms: Math.min(...group.map(s => s.start)) });
      added.push(...made.map(a => a.id));
    }
  }
  return { animations: next, ids: added };
}

/** Deletes animations. The rest keep their step; what came after a deleted one closes up. */
export function removeAnims(slide: Slide, ids: readonly Id[], tl?: Timeline): Animation[] {
  const t = readTiming(slide, tl), gone = new Set(ids), place: Place = new Map(), done = new Map<number, number>();
  const settle = (s: Slot): number => {
    const hit = done.get(s.index);
    if (hit !== undefined) return hit;
    let dep = s.dep >= 0 ? t.slots[s.dep] : undefined;
    while (dep && gone.has(dep.anim.id)) dep = dep.dep >= 0 ? t.slots[dep.dep] : undefined;
    const after = s.anim.start.on === 'after' && s.dep >= 0;
    const start = Math.max(0, after ? (dep ? settle(dep) + dep.end - dep.start : 0) + s.anim.delay : dep ? settle(dep) + s.start - dep.start : s.start);
    done.set(s.index, start);
    return start;
  };
  for (const s of t.slots) if (!gone.has(s.anim.id)) place.set(s.anim.id, { track: s.track, start: settle(s) });
  return arrange(t, { order: list(t), place, moved: new Set(), main: mainOf(t) });
}

/* --------------------------------------------------- elements come and go */

/**
 * The animations once other elements are on the slide, some gone, some replaced. `before` is the slide as it was. Whatever is
 * still there plays on the same click as before and at the same time in it. A click on an object that went is gone with all it
 * started. `heirs` names the elements that take over the animations of an old one.
 */
export function keepAnimations(before: Slide, elements: SlideElement[], heirs: ReadonlyMap<Id, Id> = new Map()): Animation[] {
  const t = readTiming(before), place: Place = new Map(), here = new Set<Id>(), heir = (id: Id) => heirs.get(id) ?? id;
  walk(elements, el => { here.add(el.id); });
  for (const s of t.slots) {
    const by = objectOf(s.track);
    if (here.has(heir(s.anim.target)) && (by === null || here.has(heir(by)))) place.set(s.anim.id, { track: s.track, start: s.start });
  }
  let kept = place.size === before.animations.length ? before.animations : arrange(t, { order: list(t), place, moved: new Set(), main: mainOf(t) });
  if (heirs.size) kept = kept.map(a => ({ ...a, target: heir(a.target), start: a.start.on === 'object' ? { on: 'object', elementId: heir(a.start.elementId) } : a.start }));
  // Text that plays in parts takes as long as it has parts, so what waits for a replaced element may need another delay.
  const now = readTiming({ ...before, elements, animations: kept });
  if (now.slots.every(s => Math.abs(s.start - place.get(s.anim.id)!.start) < 0.01)) return kept;
  return setStarts({ ...before, elements, animations: kept }, new Map([...place].map(([id, p]) => [id, p.start])), now.tl);
}

/** The animations of some elements, to go elsewhere with them: in the same order, with their own clicks and times. */
export function animationsOf(slide: Slide, elements: ReadonlySet<Id>): Animation[] {
  const t = readTiming(slide), place: Place = new Map(), main = mainOf(t);
  for (const s of t.slots) {
    if (!elements.has(s.anim.target)) continue;
    const by = objectOf(s.track);
    // Without the object that starts it, it starts with an ordinary click.
    const track = by === null || elements.has(by) ? s.track : `m:${s.track}`;
    if (track !== s.track && !main.includes(track)) main.push(track);
    place.set(s.anim.id, { track, start: s.start });
  }
  return arrange(t, { order: list(t), place, moved: new Set(), main });
}

/**
 * Adds the animations of copied elements. `ids` leads from each original to its copy, which is on the slide already. Copies of
 * animations that are still on this slide play together with their originals. In others, what came by itself still does, and
 * the clicks follow as new ones at the end. All that was there before stays as it is.
 */
export function withCopies(slide: Slide, clip: { elements: SlideElement[]; animations: Animation[] }, ids: Map<Id, Id>): Animation[] {
  const here = new Map(slide.animations.map(a => [a.id, a])), copied = new Map(clip.animations.map(a => [a.id, a]));
  const beside = clip.animations.every(a => here.get(a.id)?.target === a.target);
  // The place comes from the original as it is now, all else from what was copied.
  const from = readTiming(beside ? { ...slide, animations: slide.animations.map(a => { const c = copied.get(a.id); return c ? { ...c, start: a.start, delay: a.delay } : a; }) }
    : { ...slide, elements: clip.elements, animations: clip.animations });
  let next = slide.animations;
  for (const track of from.tracks) {
    const group = from.slots.filter(s => s.track === track && copied.has(s.anim.id) && ids.has(s.anim.target));
    if (!group.length) continue;
    const by = objectOf(track), { index } = group[0].step;
    const step: StepTarget = by !== null ? { object: ids.get(by) ?? by, step: index } : beside || index === 0 ? index : Infinity;
    const place: Place = new Map(group.map(s => [s.anim.id, { track, start: s.start }]));
    const made = cloneAnimations(arrange(from, { order: list(from), place, moved: new Set(), main: [track] }), ids);
    // A click of its own keeps it apart until it gets its place.
    if (track === 'm0') made[0] = { ...made[0], start: { on: 'click' } };
    next = insertAnims({ ...slide, animations: next }, made, { step, ms: Math.min(...group.map(s => s.start)) });
  }
  return next;
}

/* ---------------------------------------------------------------- cascade */

export type CascadeOrder = 'list' | 'right' | 'left' | 'down' | 'up' | 'center' | 'random';

/** Turn of each element, 0 first. Elements in the same column (or row) still go one after another. */
export function cascadeRanks(ids: readonly Id[], centers: ReadonlyMap<Id, { x: number; y: number }>, order: CascadeOrder, seed = 'cascade'): Map<Id, number> {
  const at = (id: Id) => centers.get(id) ?? { x: 0, y: 0 };
  const all = ids.map(at), mx = all.reduce((n, p) => n + p.x, 0) / (all.length || 1), my = all.reduce((n, p) => n + p.y, 0) / (all.length || 1);
  const key: Record<Exclude<CascadeOrder, 'list' | 'random'>, (id: Id) => number> = {
    right: id => at(id).x, left: id => -at(id).x, down: id => at(id).y, up: id => -at(id).y, center: id => Math.hypot(at(id).x - mx, at(id).y - my),
  };
  const sorted = order === 'list' ? [...ids] : order === 'random' ? shuffle(ids.map((_, i) => i), seed).map(i => ids[i]) : ids.toSorted((a, b) => key[order](a) - key[order](b));
  return new Map(sorted.map((id, i) => [id, i]));
}

/** Starts the animations of one element after another, `gap` ms apart, in the step of the first. */
export function cascade(slide: Slide, ids: readonly Id[], gap: number, ranks: ReadonlyMap<Id, number>, tl?: Timeline): Animation[] {
  const t = readTiming(slide, tl), items = t.slots.filter(s => ids.includes(s.anim.id));
  if (!items.length) return slide.animations;
  const { track, step } = items[0];
  const from = Math.min(...items.filter(s => s.track === track).map(s => s.start));
  const first = new Map<Id, number>();
  for (const s of items) first.set(s.anim.target, Math.min(first.get(s.anim.target) ?? Infinity, s.start));
  const starts = new Map(items.map(s => [s.anim.id, from + (ranks.get(s.anim.target) ?? 0) * gap + s.start - first.get(s.anim.target)!]));
  const target: StepTarget = isMain(track) ? step.index : { object: track.slice(2, track.lastIndexOf(':')), step: step.index };
  return setStep(slide, items.map(s => s.anim.id), target, starts, t.tl);
}
