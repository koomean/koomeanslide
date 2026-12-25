/**
 * Plays animations on the canvas. The clock lives here and writes straight to the nodes of the elements. The store only hears
 * about it when playing starts, pauses, enters a new step or ends, so nothing else on the page redraws while things move.
 */
import { useSyncExternalStore } from 'react';
import { applyFrame, buildTimeline, evaluate, type Frame, headAt, type Playhead, type Step, type Timeline } from '../../engine';
import type { Animation, Id, Slide, SlideElement, TextSplit } from '../../model/types';
import { currentSlide, setScrub, useEditor, type EditorState, type Scrub } from '../store';
import { partCounter, placedOf, splitsOf, timelineOf } from './facts';
import { animUi } from './ui';

export interface Moment { step: number; ms: number }
type Watcher = (at: Moment, playing: boolean) => void;

/** Pause between two clicks while everything plays, and after the last effect. */
const CLICK_PAUSE = 500, END_PAUSE = 700;
/** Longest time a loop holds up the preview. */
const LOOP_TIME = 3000;

interface Solo { timeline: Timeline; slide: Slide; shift: number; before: Scrub | null }
interface Run { head: Playhead; last: number; at: Moment; only: boolean }

let nodeOf: ((id: Id) => HTMLElement | null) | null = null;
let run: Run | null = null;
let solo: Solo | null = null;
let frame = 0, redraw = 0;
/** where the playhead stays while the slide is at rest */
let cursor: Moment = { step: 0, ms: 0 };
let written: Scrub | null = null;
const touched = new Map<Id, { node: HTMLElement; el: SlideElement }>();
let drawn: ReadonlyMap<Id, Frame> = new Map();
const watchers = new Set<Watcher>(), viewers = new Set<() => void>();

/* ------------------------------------------------------------------ steps */

/** Main steps first, then the clicks on objects: the numbering the time line and store.scrub share. */
export const stepCount = (tl: Timeline): number => tl.steps.length + tl.sequences.reduce((n, s) => n + s.steps.length, 0);
export function stepAt(tl: Timeline, step: number): { step: Step; elementId?: Id; index: number } | undefined {
  if (step < tl.steps.length) return tl.steps[step] && { step: tl.steps[step], index: step };
  let at = step - tl.steps.length;
  for (const s of tl.sequences) { if (at < s.steps.length) return { step: s.steps[at], elementId: s.elementId, index: at }; at -= s.steps.length; }
  return undefined;
}
export const isObjectStep = (tl: Timeline, step: number): boolean => step >= tl.steps.length;

/** The playhead for a step. Clicks on objects are shown on the slide as it is after its last step. */
function headFor(tl: Timeline, step: number, ms: number): Playhead {
  const target = stepAt(tl, step);
  if (!target?.elementId) return headAt(tl, step, ms);
  const base = headAt(tl, tl.steps.length - 1, tl.steps.at(-1)!.duration), steps = tl.sequences.find(s => s.elementId === target.elementId)!.steps;
  const starts: number[] = [];
  let clock = base.now;
  for (let i = 0; i <= target.index; i++) { starts.push(clock); if (i < target.index) clock += steps[i].duration; }
  return { ...base, now: clock + ms, settled: tl.steps.length, sequences: { [target.elementId]: { step: target.index, starts } } };
}

/** How long a step is shown: until its effects have ended, and long enough to see what its loops do. */
export function showTime(step: Step): number {
  let time = step.duration;
  for (const i of step.items) if (i.infinite) time = Math.max(time, Math.min(i.start + LOOP_TIME, i.start + Math.max(2 * i.pass, 1200)));
  return time;
}

/* ---------------------------------------------------------------- drawing */

function draw(head: Playhead): void {
  const { deck } = useEditor.getState(), slide = currentSlide();
  if (!deck || !slide || !nodeOf) return;
  const frames = evaluate(solo?.timeline ?? timelineOf(slide), solo?.slide ?? slide, deck, head), placed = placedOf(slide);
  drawn = frames;
  for (const [id, was] of touched) if (!frames.has(id) || nodeOf(id) !== was.node) { applyFrame(was.node, was.el, undefined); touched.delete(id); }
  for (const [id, f] of frames) {
    const node = nodeOf(id), el = placed.get(id)?.el;
    if (!node || !el) continue;
    applyFrame(node, el, f);
    touched.set(id, { node, el });
  }
  for (const v of viewers) v();
}
function rest(): void {
  for (const { node, el } of touched.values()) applyFrame(node, el, undefined);
  touched.clear();
  drawn = new Map();
  for (const v of viewers) v();
}
/** What the canvas shows of an element right now. Undefined when it is at rest. */
export const frameOf = (id: Id): Frame | undefined => drawn.get(id);
/** For parts that draw around what the canvas shows, so they are never a step behind it. */
export const useFrames = (): ReadonlyMap<Id, Frame> => useSyncExternalStore(view, framesNow);
const view = (viewer: () => void): (() => void) => { viewers.add(viewer); return () => viewers.delete(viewer); };
const framesNow = (): ReadonlyMap<Id, Frame> => drawn;

/** Draws the present moment again, after the slide or its text parts were drawn anew. */
export function refresh(): void {
  const { scrub } = useEditor.getState(), slide = currentSlide();
  if (!scrub || !slide) return;
  if (run) { draw(run.head); return; }
  const tl = timelineOf(slide);
  draw(headFor(tl, Math.min(cursor.step, stepCount(tl) - 1), cursor.ms));
}
function refreshSoon(): void {
  redraw ||= requestAnimationFrame(() => { redraw = 0; refresh(); });
}

/* ------------------------------------------------------------------ clock */

const tell = () => { for (const w of watchers) w(cursor, run !== null); };
/** Hears every movement of the playhead, up to once per frame. Returns the way to stop. */
export function watchTime(watcher: Watcher): () => void {
  watchers.add(watcher);
  watcher(cursor, run !== null);
  return () => watchers.delete(watcher);
}
export const playhead = (): Moment => cursor;
export const isPlaying = (): boolean => run !== null;

function publish(scrub: Scrub | null): void { written = scrub; setScrub(scrub); }

function halt(): void {
  cancelAnimationFrame(frame);
  run = null;
  solo = null;
}

function begin(at: Moment, only: boolean): void {
  const slide = currentSlide();
  if (!slide) return;
  const tl = solo?.timeline ?? timelineOf(slide);
  run = { head: headFor(tl, at.step, at.ms), last: performance.now(), at: { ...at }, only };
  if (!solo) cursor = { ...at };
  publish({ ...cursor, playing: true });
  cancelAnimationFrame(frame);
  frame = requestAnimationFrame(tick);
  draw(run.head);
  tell();
}

function tick(now: number): void {
  const r = run, slide = currentSlide();
  if (!r || !slide) return;
  // A hidden tab stops the frames. Going on where it was is better than jumping ahead.
  const dt = Math.min(100, Math.max(0, now - r.last)) * animUi().speed;
  r.last = now;
  r.at.ms += dt;
  r.head.now += dt;
  const tl = solo?.timeline ?? timelineOf(slide), here = stepAt(tl, r.at.step);
  if (!here) { stopPreview(); return; }
  const time = showTime(here.step), last = r.only || animUi().loop || r.at.step >= tl.steps.length - 1;
  if (r.at.ms >= time + (last ? (solo ? 250 : END_PAUSE) : here.step.items.length ? CLICK_PAUSE : 0)) {
    if (last) {
      if (animUi().loop && !solo && here.step.items.length) { r.at.ms = 0; r.head = headFor(tl, r.at.step, 0); } else { finish(); return; }
    } else {
      r.at = { step: r.at.step + 1, ms: 0 };
      r.head.starts[r.at.step] = r.head.now;
      publish({ ...r.at, playing: true });
    }
  }
  cursor = solo ? { step: cursor.step, ms: solo.shift + Math.min(r.at.ms, time) } : { step: r.at.step, ms: Math.min(r.at.ms, showTime(stepAt(tl, r.at.step)!.step)) };
  draw(r.head);
  tell();
  frame = requestAnimationFrame(tick);
}

let parked: Moment = cursor;
function finish(): void {
  const back = solo?.before ?? null, wasSolo = solo !== null;
  halt();
  if (wasSolo && back) { seek(back.step, back.ms); return; }
  cursor = parked;
  rest();
  publish(null);
  tell();
}

/** Shows one moment and stays there. */
export function seek(step: number, ms: number, commit = true): void {
  const slide = currentSlide();
  if (!slide) return;
  halt();
  const tl = timelineOf(slide);
  cursor = { step: Math.min(Math.max(0, step), stepCount(tl) - 1), ms: Math.max(0, ms) };
  const { scrub } = useEditor.getState();
  if (commit || !scrub || scrub.playing) publish({ ...cursor, playing: false });
  draw(headFor(tl, cursor.step, cursor.ms));
  tell();
}

/* --------------------------------------------------------------- commands */

/** Plays every step from a moment on, or from the start. Ends with the slide at rest again. */
export function playPreview(from?: Moment): void {
  const slide = currentSlide();
  if (!slide) return;
  if (useEditor.getState().editingId) useEditor.setState({ editingId: null });
  halt();
  const tl = timelineOf(slide);
  let at = from ?? { step: 0, ms: 0 };
  // An empty automatic step would only look like a delay.
  if (at.step === 0 && !tl.steps[0].items.length && tl.steps.length > 1) at = { step: 1, ms: 0 };
  const step = stepAt(tl, at.step);
  if (step && at.ms >= showTime(step.step) - 1 && step.step.items.length) at = at.step + 1 < tl.steps.length ? { step: at.step + 1, ms: 0 } : { step: from && isObjectStep(tl, at.step) ? at.step : 0, ms: 0 };
  parked = from ? { ...from } : { step: 0, ms: 0 };
  begin(at, isObjectStep(tl, at.step));
}
/** Back to the slide at rest, ready to edit. */
export function stopPreview(): void {
  halt();
  rest();
  if (useEditor.getState().scrub) publish(null);
  tell();
}
export function pausePreview(): void {
  if (!run) return;
  if (solo) { finish(); return; }
  seek(cursor.step, cursor.ms);
}
export function togglePreview(): void {
  if (run) pausePreview(); else playPreview(cursor);
}

/** Plays only the given animations, together and once, wherever they sit on the time line. The rest of the slide stays as it is. */
export function playAnimations(ids: readonly Id[]): void {
  const slide = currentSlide();
  if (!slide || !ids.length) return;
  const slots = timelineSlots(slide, ids);
  if (!slots.length) return;
  const before = run && solo ? solo.before : useEditor.getState().scrub, from = Math.min(...slots.map(s => s.start));
  halt();
  // Each one gets its own start, so none of them depends on an animation that is left out.
  const animations = slots.map(({ anim, start }, i): Animation => ({
    ...anim, start: { on: 'with', ...(i ? { ref: slots[0].anim.id } : {}) }, delay: i ? start - slots[0].start : start - from,
  }));
  const alone = { ...slide, animations };
  solo = { slide: alone, timeline: buildTimeline(alone, partCounter(slide)), shift: from, before: before && !before.playing ? before : null };
  const step = slots[0].step;
  parked = cursor;
  cursor = { step, ms: from };
  begin({ step: 0, ms: 0 }, true);
}
function timelineSlots(slide: Slide, ids: readonly Id[]): { anim: Animation; start: number; step: number }[] {
  const tl = timelineOf(slide), out: { anim: Animation; start: number; step: number }[] = [];
  const order = new Map(slide.animations.map((a, i) => [a.id, i]));
  for (let i = 0; i < stepCount(tl); i++) for (const item of stepAt(tl, i)!.step.items) if (ids.includes(item.anim.id)) out.push({ anim: item.anim, start: item.start, step: i });
  return out.sort((a, b) => order.get(a.anim.id)! - order.get(b.anim.id)!);
}

/* ------------------------------------------------------------------ store */

let users = 0, stopWatching: (() => void) | null = null;
/** Connects the clock to the canvas. CanvasPreview does this once. */
export function connect(find: (id: Id) => HTMLElement | null): () => void {
  nodeOf = find;
  if (!users++) stopWatching = useEditor.subscribe(onStore);
  return () => {
    if (!--users) { stopWatching?.(); stopWatching = null; halt(); touched.clear(); nodeOf = null; written = null; cursor = parked = { step: 0, ms: 0 }; tell(); }
  };
}

function onStore(s: EditorState, before: EditorState): void {
  if (s.slideId !== before.slideId) { halt(); touched.clear(); cursor = parked = { step: 0, ms: 0 }; tell(); }
  if (s.scrub !== before.scrub && s.scrub !== written) {
    // Someone else moved the playhead: another part of the page, a new tool, or undo.
    written = s.scrub;
    const undone = !s.scrub && s.revision !== before.revision && before.scrub && !before.scrub.playing;
    // Undo clears the playhead. On the time line people expect to stay at the moment they are working on.
    if (undone && s.slideId === before.slideId) seek(before.scrub!.step, before.scrub!.ms);
    else if (!s.scrub) { halt(); rest(); tell(); }
    else if (s.scrub.playing) { const { step, ms } = s.scrub; halt(); parked = { step, ms }; begin({ step, ms }, false); } else seek(s.scrub.step, s.scrub.ms);
    return;
  }
  if (s.deck !== before.deck && s.scrub) {
    if (solo && currentSlide(s) !== currentSlide(before)) { const { before: back } = solo; halt(); rest(); if (back) seek(back.step, back.ms); else publish(null); return; }
    refreshSoon();
  }
}

/* ----------------------------------------------------------------- splits */

let lastSplits: Map<Id, TextSplit['by']> | undefined;
function previewSplits(s: EditorState): Map<Id, TextSplit['by']> | undefined {
  const slide = s.scrub ? currentSlide(s) : undefined, next = slide && splitsOf(slide);
  if (!next) return (lastSplits = undefined);
  const same = lastSplits?.size === next.size && [...next].every(([id, by]) => lastSplits!.get(id) === by);
  return same ? lastSplits : (lastSplits = next);
}
/** Text that has to be drawn in parts right now. Undefined while the slide is at rest. The canvas passes it to SlideView. */
export const usePreviewSplits = (): Map<Id, TextSplit['by']> | undefined => useEditor(previewSplits);
