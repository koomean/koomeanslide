import { walk } from '../model/transform';
import type { Animation, Id, Slide, SlideElement, TextBody, TextSplit } from '../model/types';
import { shuffle } from './random';

type SplitBy = TextSplit['by'];

export interface TimedAnim {
  anim: Animation;
  /** ms from the start of its step, delay included */
  start: number;
  /** ms from the start of its step. A loop is scheduled as if it ended after one pass. */
  end: number;
  /** one cycle: the duration, doubled by autoReverse, plus the stagger between text parts */
  pass: number;
  infinite: false | 'until-next' | 'until-slide-end';
}
export interface Step { index: number; trigger: 'auto' | 'click'; items: TimedAnim[]; duration: number }
export interface ObjectSequence { elementId: Id; steps: Step[] }
export interface Timeline {
  /** steps[0] is always the automatic one, possibly empty */
  steps: Step[];
  sequences: ObjectSequence[];
  /** elements that wait for their entrance */
  hidden: Set<Id>;
}

/** starts[i] is when step i began, ms on any clock. A missing entry has not begun. */
export interface Playhead {
  now: number;
  starts: number[];
  sequences: Record<Id, { step: number; starts: number[] }>;
  /** Steps before this index are over, whatever their start times say. Only loops until the slide's end go on in them. */
  settled?: number;
  /** Shows every step that has begun at its end, loops included. For still pictures of a finished slide. */
  frozen?: boolean;
}

/** Text parts of one animation: when each part starts, relative to the pass. */
export interface PartPlan { by: SplitBy; count: number; delays: Float64Array }
export interface TimedMeta { order: number; plan?: PartPlan }
const meta = new WeakMap<TimedAnim, TimedMeta>();
export const metaOf = (t: TimedAnim): TimedMeta => meta.get(t) ?? { order: 0 };

const textOf = (el: SlideElement): TextBody | undefined => (el.type === 'text' || el.type === 'shape' ? el.text : undefined);
const plainText = (body: TextBody): string[] => body.paragraphs.map(p => p.runs.map(r => r.text).join(''));

const FINENESS: Record<SplitBy, number> = { paragraph: 0, word: 1, letter: 2 };

/**
 * How finely each element's text must be drawn in parts. An element has one split at a time, so when its animations
 * disagree the finest one is used, and the coarser ones spread their stagger over it.
 */
export function elementSplits(slide: Pick<Slide, 'elements' | 'animations'>): Map<Id, SplitBy> {
  const withText = new Set<Id>();
  walk(slide.elements, el => { if (textOf(el)) withText.add(el.id); });
  const splits = new Map<Id, SplitBy>();
  for (const { target, split } of slide.animations) {
    if (!split || !withText.has(target)) continue;
    const have = splits.get(target);
    if (!have || FINENESS[split.by] > FINENESS[have]) splits.set(target, split.by);
  }
  return splits;
}

/** Counts parts from the text alone, for callers that have no layout at hand. */
function countText(body: TextBody, by: SplitBy): number {
  const lines = plainText(body).filter(line => line.trim());
  if (by === 'paragraph') return lines.length;
  const segmenter = new Intl.Segmenter(undefined, { granularity: by === 'word' ? 'word' : 'grapheme' });
  let count = 0;
  for (const line of lines) {
    for (const part of segmenter.segment(line)) if (by === 'word' ? part.isWordLike : part.segment.trim()) count++;
  }
  return count;
}

/** Turn of each part, in multiples of the stagger. */
function ranks(order: TextSplit['order'], count: number, seed: string): number[] {
  const list = Array.from({ length: count }, (_, i) => i);
  if (order === 'backward') return list.reverse();
  if (order === 'center') { const least = count % 2 ? 0 : 0.5; return list.map(i => Math.abs(i - (count - 1) / 2) - least); }
  return order === 'random' ? shuffle(list, seed) : list;
}

function planParts(anim: Animation, count: number, by: SplitBy, partsDrawn: number): PartPlan | undefined {
  const { split } = anim;
  if (!split || partsDrawn < 2) return undefined;
  const stagger = Math.max(0, split.stagger);
  const span = stagger * Math.max(0, ...ranks(split.order, Math.max(1, count), anim.id));
  const own = ranks(split.order, partsDrawn, anim.id), last = Math.max(...own);
  return { by, count: partsDrawn, delays: Float64Array.from(own, r => (last > 0 ? (r / last) * span : 0)) };
}

/** Index of the animation each one waits for, or -1. Click and object starts wait for nothing. */
function dependencies(anims: Animation[]): number[] {
  const index = new Map<Id, number>();
  anims.forEach((a, i) => { if (!index.has(a.id)) index.set(a.id, i); });
  const deps = anims.map(({ start }, i) => {
    if (start.on === 'click' || start.on === 'object') return -1;
    const ref = start.ref === undefined ? undefined : index.get(start.ref);
    return ref === undefined || ref === i ? i - 1 : ref;
  });
  // Every circle contains a reference to a later animation. Those fall back to the previous animation until no circle is left.
  for (let broken = true; broken;) {
    broken = false;
    const seen = new Int32Array(anims.length).fill(-1);
    for (let i = 0; i < anims.length; i++) {
      let at = i;
      while (at >= 0 && seen[at] < 0) { seen[at] = i; at = deps[at]; }
      if (at < 0 || seen[at] !== i) continue;
      const first = at;
      do {
        const next = deps[at];
        if (next > at) { deps[at] = at - 1; broken = true; }
        at = next;
      } while (at !== first);
    }
  }
  return deps;
}

const amount = (v: number): number => (Number.isFinite(v) && v > 0 ? v : 0);

export const repeatCount = (anim: Animation): number =>
  (anim.repeat.mode === 'count' ? amount(anim.repeat.count) || 1 : 1);

export function buildTimeline(slide: Slide, partCount?: (elementId: Id, by: SplitBy) => number): Timeline {
  const elements = new Map<Id, SlideElement>();
  walk(slide.elements, el => { elements.set(el.id, el); });
  const anims = slide.animations.filter(a => elements.has(a.target));
  const splits = elementSplits(slide);
  const counts = new Map<string, number>();
  const countOf = (id: Id, by: SplitBy): number => {
    const key = `${by}:${id}`;
    let n = counts.get(key);
    if (n === undefined) {
      const body = textOf(elements.get(id)!);
      n = !body ? 0 : partCount ? Math.max(0, Math.floor(partCount(id, by)) || 0) : countText(body, by);
      counts.set(key, n);
    }
    return n;
  };

  const steps: Step[] = [{ index: 0, trigger: 'auto', items: [], duration: 0 }];
  const sequences = new Map<Id, ObjectSequence>();
  const home: (Step | undefined)[] = anims.map(({ start }) => {
    if (start.on === 'object' && elements.has(start.elementId)) {
      let seq = sequences.get(start.elementId);
      if (!seq) sequences.set(start.elementId, seq = { elementId: start.elementId, steps: [] });
      const step: Step = { index: seq.steps.length, trigger: 'click', items: [], duration: 0 };
      seq.steps.push(step);
      return step;
    }
    // A trigger object that was deleted leaves an ordinary click.
    if (start.on !== 'click' && start.on !== 'object') return undefined;
    const step: Step = { index: steps.length, trigger: 'click', items: [], duration: 0 };
    steps.push(step);
    return step;
  });

  const deps = dependencies(anims);
  const timed: (TimedAnim | undefined)[] = anims.map(() => undefined);
  const place = (i: number): TimedAnim => {
    const done = timed[i];
    if (done) return done;
    const anim = anims[i], dep = deps[i];
    let base = 0;
    if (dep >= 0) {
      const ref = place(dep);
      home[i] = home[dep];
      base = anim.start.on === 'after' ? ref.end : ref.start;
    }
    home[i] ??= steps[0];

    const by = splits.get(anim.target);
    const plan = anim.split && by ? planParts(anim, countOf(anim.target, anim.split.by), by, countOf(anim.target, by)) : undefined;
    const infinite = anim.repeat.mode === 'count' ? false : anim.repeat.mode;
    const cycle = amount(anim.duration) * (anim.autoReverse ? 2 : 1);
    const pass = Math.max(infinite ? 1 : 0, cycle + (plan ? Math.max(...plan.delays) : 0));
    // A negative delay starts an effect before the one it follows, but never before its step.
    const start = Math.max(0, base + (Number.isFinite(anim.delay) ? anim.delay : 0));
    const item: TimedAnim = { anim, start, end: start + pass * (infinite ? 1 : repeatCount(anim)), pass, infinite };
    meta.set(item, { order: i, plan });
    return (timed[i] = item);
  };

  anims.forEach((_, i) => {
    const item = place(i), step = home[i]!;
    step.items.push(item);
    step.duration = Math.max(step.duration, item.end);
  });
  return { steps, sequences: [...sequences.values()], hidden: waiting([steps, ...[...sequences.values()].map(s => s.steps)]) };
}

/**
 * Elements that come in before they ever leave. Each chain is read in the order it plays. Nobody knows when an object will be
 * clicked, so between the chains the order of the list decides.
 */
function waiting(chains: Step[][]): Set<Id> {
  const first = new Map<Id, TimedAnim>(), order = (t: TimedAnim): number => metaOf(t).order;
  for (const steps of chains) {
    const seen = new Set<Id>();
    // Items are in list order, and sorting keeps that order where starts are equal.
    for (const item of steps.flatMap(s => [...s.items].sort((a, b) => a.start - b.start))) {
      const { cls, target } = item.anim, other = first.get(target);
      if ((cls !== 'entrance' && cls !== 'exit') || seen.has(target)) continue;
      seen.add(target);
      if (!other || order(item) < order(other)) first.set(target, item);
    }
  }
  return new Set([...first].filter(([, item]) => item.anim.cls === 'entrance').map(([id]) => id));
}

/** True once every effect of a step has played. A loop counts as played after one pass. */
export function isStepDone(tl: Timeline, head: Playhead, step: number): boolean {
  const target = tl.steps[step];
  if (!target) return false;
  if (step < (head.settled ?? 0)) return true;
  const start = head.starts[step];
  if (start === undefined || head.now < start) return false;
  return head.frozen === true || head.now - start >= target.duration - 1e-6;
}

/** Step `step` at `ms`, with all earlier steps finished. */
export function headAt(tl: Timeline, step: number, ms: number): Playhead {
  const at = Math.min(Math.max(0, Math.floor(step)), tl.steps.length - 1);
  const starts: number[] = [];
  let clock = 0;
  for (let i = 0; i <= at; i++) {
    starts.push(clock);
    if (i < at) clock += tl.steps[i].duration;
  }
  return { now: clock + ms, starts, sequences: {}, settled: at };
}

/** The slide after its last step, at rest. Clicks on trigger objects are not part of it. */
export function finalHead(tl: Timeline): Playhead {
  const last = tl.steps.length - 1;
  return { ...headAt(tl, last, tl.steps[last].duration), settled: tl.steps.length, frozen: true };
}
