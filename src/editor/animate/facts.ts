/** What the store's slide looks like to the animation tools, worked out once per version of the slide. */
import { buildTimeline, elementSplits, type Timeline } from '../../engine';
import { SHAPES } from '../../render/shapes';
import type { Animation, Id, Slide, SlideElement, TextSplit } from '../../model/types';
import { t, tl as label } from '../../ui';
import { currentSlide, mutateSlide, useEditor } from '../store';
import { partCounter, type Placed, placedOf, textOf } from './parts';
import { readTiming, type Timing } from './timing';

export { type Placed, partCounter, placedOf, textOf };

interface Facts { placed: Map<Id, Placed>; timeline: Timeline; timing: Timing; splits?: Map<Id, TextSplit['by']> }

const cache = new WeakMap<Slide, Facts>();

function factsOf(slide: Slide): Facts {
  let f = cache.get(slide);
  if (!f) {
    const timeline = buildTimeline(slide, partCounter(slide)), splits = elementSplits(slide);
    f = { placed: placedOf(slide), timeline, timing: readTiming(slide, timeline), splits: splits.size ? splits : undefined };
    cache.set(slide, f);
  }
  return f;
}
export const timelineOf = (slide: Slide): Timeline => factsOf(slide).timeline;
export const timingOf = (slide: Slide): Timing => factsOf(slide).timing;
export const splitsOf = (slide: Slide): Map<Id, TextSplit['by']> | undefined => factsOf(slide).splits;

/* ------------------------------------------------------------------ hooks */

export const useSlide = (): Slide | undefined => useEditor(currentSlide);

/* ------------------------------------------------------------------ edits */

/** Runs a pure edit from moves.ts on the open slide as one undo step. */
export function editAnimations(edit: (slide: Slide) => Animation[], key?: string): void {
  const slide = currentSlide();
  if (!slide) return;
  const animations = edit(slide);
  if (animations !== slide.animations) mutateSlide(draft => { draft.animations = animations; }, { key });
}

/* ------------------------------------------------------------------ names */

const DEFAULT_NAMES = new Set(['Text', 'Shape', 'Picture', 'Line', 'Group', '']);
const shapes = new Map(SHAPES.map(s => [s.id, s.label]));

function plainName(el: SlideElement): string {
  const words = textOf(el)?.paragraphs.map(p => p.runs.map(r => r.text).join('')).join(' ').replace(/\s+/g, ' ').trim();
  if (!DEFAULT_NAMES.has(el.name)) return el.name;
  if (words) return words;
  if (el.type === 'text') return t('Text', 'ข้อความ');
  if (el.type === 'image') return t('Picture', 'รูปภาพ');
  if (el.type === 'line') return t('Line', 'เส้น');
  if (el.type === 'group') return t('Group', 'กลุ่ม');
  const preset = el.geom.kind === 'preset' ? shapes.get(el.geom.preset) : undefined;
  return preset ? label(preset) : t('Shape', 'รูปทรง');
}

const names = new WeakMap<SlideElement[], { lang: string; map: Map<Id, string> }>();
/** Names for lists. Elements that would read the same get a number, counted from back to front. */
export function namesOf(slide: Pick<Slide, 'elements'>): Map<Id, string> {
  const lang = t('en', 'th'), hit = names.get(slide.elements);
  if (hit?.lang === lang) return hit.map;
  const map = new Map<Id, string>(), counts = new Map<string, number>(), seen = new Map<string, number>();
  for (const [id, { el }] of placedOf(slide)) { const n = plainName(el); map.set(id, n); counts.set(n, (counts.get(n) ?? 0) + 1); }
  for (const [id, n] of map) {
    if (counts.get(n)! < 2) continue;
    const k = (seen.get(n) ?? 0) + 1;
    seen.set(n, k);
    map.set(id, `${n} ${k}`);
  }
  names.set(slide.elements, { lang, map });
  return map;
}
