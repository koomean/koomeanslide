/** What a drag on the time line does to the animations. Pure: from the slide as it was when the drag began. */
import type { Animation, Id, Slide } from '../../model/types';
import { type Section, snapSpan, snapTime } from './layout';
import { retime, setStarts, setStep } from './moves';
import { isMain, type Slot, type Timing, type Track } from './timing';

export type Grip = 'move' | 'start' | 'end';
export interface DragPlan {
  grip: Grip;
  slide: Slide;
  timing: Timing;
  /** places on the time line when the drag began; the pointer is measured against these */
  sections: Section[];
  /** the bar under the pointer */
  lead: Id;
  ids: readonly Id[];
  scale: number;
}
export interface DragAim {
  /** how far the pointer moved, px */
  dx: number;
  /** where the pointer is, px on the time line */
  x: number;
  playhead: { step: number; ms: number } | null;
  /** false while the key for exact moves is held */
  snap: boolean;
  /** never leave the step */
  stay: boolean;
}
export interface DragResult {
  animations: Animation[];
  /** step number the bars end up in; the number of steps means a new click */
  step: number;
  /** ms in that step to draw a guide at */
  guide: number | null;
  /** start and duration of the bar under the pointer */
  start: number;
  duration: number;
  /** track of the section the bars are over; null over the place for a new click */
  over: Track | null;
}

const REACH = 7, GRID = 100, FINE = 10;
/** Shortest effect an edge can be dragged to. */
export const SHORTEST = 10;
/** px behind the last section that make a new click */
export const NEW_CLICK_W = 132;

const sectionOf = (plan: DragPlan, slot: Slot): Section => plan.sections.find(s => s.track === slot.track)!;

/** Times in a step worth stopping at: the start, both ends of the other bars, and the playhead. */
export function candidates(timing: Timing, section: Section, skip: ReadonlySet<Id>, playhead: DragAim['playhead']): number[] {
  const out = [0];
  for (const s of timing.slots) if (s.track === section.track && !skip.has(s.anim.id)) out.push(s.start, s.end);
  if (playhead?.step === section.index) out.push(playhead.ms);
  return out;
}

/** The section under the pointer, or null right of the last one, where a drop makes a new click. */
export function sectionAt(sections: readonly Section[], x: number): Section | null {
  const last = sections[sections.length - 1];
  if (x > last.x + last.w) return null;
  return sections.findLast(s => x >= s.x) ?? sections[0];
}

export function dragBars(plan: DragPlan, aim: DragAim): DragResult {
  const { timing, slide, scale } = plan, lead = timing.byId.get(plan.lead)!, home = sectionOf(plan, lead);
  const slots = plan.ids.map(id => timing.byId.get(id)).filter((s): s is Slot => !!s), skip = new Set(plan.ids);
  const by = aim.dx / scale, reach = aim.snap ? REACH / scale : 0, grid = aim.snap ? GRID : FINE;
  const near = (section: Section) => (aim.snap ? candidates(timing, section, skip, aim.playhead) : [0]);
  const ways = (s: Slot) => (s.anim.autoReverse ? 2 : 1);

  if (plan.grip === 'end') {
    const snapped = snapTime(lead.start + lead.pass + by, near(home), reach, grid), more = Math.max(SHORTEST, snapped.ms - lead.start) - lead.pass;
    const length = (s: Slot) => Math.max(SHORTEST, s.anim.duration + more / ways(s));
    return { animations: retime(slide, new Map(slots.map(s => [s.anim.id, { duration: length(s) }])), timing.tl), step: home.index, guide: snapped.guide, start: lead.start, duration: length(lead), over: home.track };
  }
  if (plan.grip === 'start') {
    const snapped = snapTime(lead.start + by, near(home), reach, grid);
    // All bars give the same time, so none may run out of it or go before the step.
    const most = Math.min(...slots.map(s => (s.anim.duration - SHORTEST) * ways(s))), least = -Math.min(...slots.map(s => s.start));
    const shift = Math.min(most, Math.max(least, snapped.ms - lead.start));
    const changes = new Map(slots.map(s => [s.anim.id, { start: s.start + shift, duration: s.anim.duration - shift / ways(s) }]));
    return { animations: retime(slide, changes, timing.tl), step: home.index, guide: snapped.guide === lead.start + shift ? snapped.guide : null, start: lead.start + shift, duration: lead.anim.duration - shift / ways(lead), over: home.track };
  }

  const over = aim.stay ? home : sectionAt(plan.sections, aim.x);
  if (over?.track === home.track) {
    const snapped = snapSpan(lead.start + by, lead.end - lead.start, near(home), reach, grid);
    const shift = Math.max(-Math.min(...slots.map(s => s.start)), snapped.ms - lead.start);
    return {
      animations: setStarts(slide, new Map(slots.map(s => [s.anim.id, s.start + shift])), timing.tl), step: home.index,
      guide: Math.abs(shift - snapped.ms + lead.start) < 0.01 ? snapped.guide : null, start: lead.start + shift, duration: lead.anim.duration, over: home.track,
    };
  }
  // Into another step: the bars keep their distance to each other, and to the pointer.
  const first = Math.min(...slots.map(s => s.start)), grab = aim.x - aim.dx - home.x - lead.start * scale;
  const snapped = over ? snapSpan(Math.max(0, (aim.x - grab - over.x) / scale), lead.end - lead.start, near(over), reach, grid) : { ms: lead.start - first, guide: null };
  const shift = Math.max(-first, snapped.ms - lead.start), starts = new Map(slots.map(s => [s.anim.id, s.start + shift]));
  const target = !over ? timing.tl.steps.length : isMain(over.track) ? over.index : { object: over.elementId!, step: over.number - 1 };
  return { animations: setStep(slide, plan.ids, target, starts, timing.tl), step: over?.index ?? plan.sections.length, guide: snapped.guide, start: lead.start + shift, duration: lead.anim.duration, over: over?.track ?? null };
}
