import { buildTimeline, elementSplits, type Playhead, type Timeline } from '../engine/timeline';
import { findElement, walk } from '../model/transform';
import type { Id, Slide, SlideElement, TextSplit } from '../model/types';
import { countParts } from '../render/text/layout';

const timelines = new WeakMap<Slide, Timeline>();
/** The slide's timeline, built once per slide object. */
export function timelineOf(slide: Slide): Timeline {
  let tl = timelines.get(slide);
  if (!tl) {
    tl = buildTimeline(slide, (id, by) => {
      const el = findElement(slide, id)?.el, body = el?.type === 'text' || el?.type === 'shape' ? el.text : undefined;
      return body ? countParts(body, by) : 0;
    });
    timelines.set(slide, tl);
  }
  return tl;
}

const splits = new WeakMap<Slide, Map<Id, TextSplit['by']>>();
export function splitsOf(slide: Slide): Map<Id, TextSplit['by']> {
  let map = splits.get(slide);
  if (!map) splits.set(slide, map = elementSplits(slide));
  return map;
}

const lookups = new WeakMap<Slide, Map<Id, SlideElement>>();
/** Every element of the slide by id, children of groups included. */
export function elementsById(slide: Slide): Map<Id, SlideElement> {
  let map = lookups.get(slide);
  if (!map) {
    const found = new Map<Id, SlideElement>();
    walk(slide.elements, el => { found.set(el.id, el); });
    lookups.set(slide, map = found);
  }
  return map;
}

/**
 * Start times at which step `step` has just finished at `now` and every earlier one before it. Loops of the last step and
 * loops until the slide's end are still running, which is how a slide looks after its last click.
 */
export function finishedStarts(tl: Timeline, step: number, now: number): { starts: number[]; settled: number } {
  const last = Math.min(Math.max(0, step), tl.steps.length - 1), starts = new Array<number>(last + 1);
  let at = now;
  for (let i = last; i >= 0; i--) { at -= tl.steps[i].duration; starts[i] = at; }
  return { starts, settled: last };
}

/** True while anything on the slide still changes by itself, so the drawing loop has to go on. */
export function isMoving(tl: Timeline, head: Playhead, overlap: boolean): boolean {
  if (head.frozen) return false;
  const { now, starts, settled = 0 } = head;
  const running = (items: Timeline['steps'][number]['items'], start: number, next: number): boolean => {
    for (const item of items) {
      if (item.infinite === 'until-slide-end') return true;
      const began = start + item.start;
      // A loop cut off before its turn is over at once. With overlapping clicks it still comes on later, for one pass.
      if (item.infinite === 'until-next') { if (now < Math.max(next, began) + item.pass && (overlap || began <= next)) return true; }
      else if (now < start + item.end && (overlap || next === Infinity)) return true;
    }
    return false;
  };
  for (let i = 0; i < starts.length; i++) {
    const start = starts[i], next = starts[i + 1] ?? Infinity, step = tl.steps[i];
    if (!step) break;
    if (now < start) return true;
    if (i < settled ? step.items.some(t => t.infinite === 'until-slide-end') : running(step.items, start, next)) return true;
  }
  for (const seq of tl.sequences) {
    const begun = head.sequences[seq.elementId]?.starts ?? [];
    for (let i = 0; i < begun.length; i++) {
      if (seq.steps[i] && running(seq.steps[i].items, begun[i], begun[i + 1] ?? Infinity)) return true;
    }
  }
  return false;
}
