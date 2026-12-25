/**
 * Recording: while it is on, moving, resizing, turning, fading or recolouring an element writes keyframes at the playhead instead
 * of changing the element itself. The canvas knows nothing about it. Each finished change is read as the difference between two
 * versions of the slide, taken back, and written as keys, all in one undo step.
 */
import type { Animation, AnimProp, Id, Slide } from '../../model/types';
import { makeAnimation } from '../../model/factory';
import { t, toast } from '../../ui';
import { currentSlide, inGesture, mutateSlide, undo, useEditor, type EditorState } from '../store';
import { pickAnims, targetOf } from './commands';
import { placedOf, timingOf } from './facts';
import { changeOf, changesOther, reach, record, restValue, shareAt } from './keys';
import { seconds } from './labels';
import { insertAnims, retime } from './moves';
import { isPlaying, playhead, seek, stopPreview, type Moment } from './preview';
import type { Slot } from './timing';
import { animUi, setAnimUi, toggleOpen } from './ui';

export type Change = Partial<Record<AnimProp, number | string>>;

/** the slide as it was before the change that is going on */
let base: Slide | null = null;
/** the element was dragged on the canvas, seen from where it was at the playhead */
let dragged = false;
/** the canvas showed the slide at rest while the element was dragged */
let atRest = false;
let busy = false;
let moment: Moment = { step: 0, ms: 0 };
/** the person moved the playhead while recording, so it stays where it is */
let chosen = false;

export function startRecording(): void {
  if (!currentSlide()) return;
  const at = playhead();
  setAnimUi({ recording: true });
  moment = { ...at };
  chosen = false;
  seek(at.step, at.ms);
  base = currentSlide() ?? null;
  makeRoom(useEditor.getState().selection);
}

/** Length of a movement that is recorded from nothing. */
const FIRST = 1000;
/**
 * Before a change of these elements is recorded. At the start of a step an element without keyframes would only get one, which
 * moves nothing. So the playhead goes on, and the element starts from where it is now.
 */
export function makeRoom(ids: readonly Id[]): void {
  const slide = currentSlide();
  if (!slide || chosen || moment.ms >= 1 || isPlaying()) return;
  const mine = ids.map(id => keyframesAt(slide, id, moment));
  if (mine.some(s => s?.anim.tracks?.some(x => x.keys.length))) return;
  const slot = mine.find(s => s), once = slot?.anim.repeat.mode === 'count' && slot.anim.repeat.count === 1;
  // The end of a pass that repeats is already the start of the next one.
  moment = { step: moment.step, ms: slot ? slot.start + slot.anim.duration - (once ? 0 : 1) : FIRST };
  seek(moment.step, moment.ms);
}
export const stopRecording = (): void => { if (animUi().recording) setAnimUi({ recording: false }); };
/** Puts the slide at rest, which also ends recording. */
export function stopAll(): void { stopRecording(); stopPreview(); }
export const toggleRecording = (): void => { if (animUi().recording) stopRecording(); else startRecording(); };

/** Connects recording to the store. CanvasPreview does this once. */
export function connectRecorder(): () => void {
  const stop = useEditor.subscribe(listen);
  return () => { stop(); stopRecording(); base = null; };
}

function listen(s: EditorState, before: EditorState): void {
  if (busy || !animUi().recording) return;
  if (s.slideId !== before.slideId || !s.deck) { stopRecording(); return; }
  if (s.scrub && !s.scrub.playing && s.scrub !== before.scrub && !inGesture()) {
    if (s.scrub.step !== moment.step || s.scrub.ms !== moment.ms) chosen = true;
    moment = { step: s.scrub.step, ms: s.scrub.ms };
  }
  if (s.tool !== before.tool && s.tool.id !== 'select') { stopRecording(); return; }
  // A press on the empty slide puts it at rest. While recording, the moment that is being recorded stays on screen.
  if (!s.scrub && before.scrub && s.deck === before.deck) queueMicrotask(() => { if (animUi().recording && !useEditor.getState().scrub && !inGesture()) seek(moment.step, moment.ms); });
  if (s.deck === before.deck && s.revision === before.revision) return;
  if (s.revision === before.revision) { dragged = true; if (!s.scrub) atRest = true; return; }
  const last = s.past.at(-1);
  if (s.future.length > before.future.length || (last !== undefined && last === before.future[0])) { base = currentSlide(s) ?? null; dragged = atRest = false; return; }
  // Arrow keys move by steps, which count from where the element is seen.
  if (last?.key?.startsWith('canvas')) dragged = true;
  queueMicrotask(convert);
}

/** The recorded part of the last edit, by element. Null when it was something else, which then stays an ordinary edit. */
function read(from: Slide, now: Slide, ids: readonly Id[]): Map<Id, Change> | null {
  const { deck } = useEditor.getState(), a = placedOf(from), b = placedOf(now), out = new Map<Id, Change>();
  if (!deck || a.size !== b.size || [...a.keys()].some(id => !b.has(id))) return null;
  for (const id of ids) {
    const was = a.get(id), is = b.get(id);
    if (!was || !is || was.el === is.el) continue;
    if (changesOther(was.el, is.el)) return null;
    const change = changeOf(was.el, is.el, was.matrix, deck.theme, is.matrix);
    if (change) out.set(id, change);
  }
  return out.size ? out : null;
}

function convert(): void {
  const s = useEditor.getState(), now = currentSlide(s), from = base, { deck, selection, selectedAnims, groupId } = s;
  const relative = dragged && !atRest;
  dragged = atRest = false;
  if (!now || !from || !deck || now === from || busy || !animUi().recording) return;
  base = now;
  if (now.elements === from.elements) return;
  const changes = read(from, now, selection);
  if (!changes) return;

  makeRoom([...changes.keys()]);
  const at = { ...moment };
  busy = true;
  const key = s.past.at(-1)?.key, touched: Id[] = [];
  try {
    // A slider keeps adding to one undo step as long as the key is the same. A drag has no key, so its step is replaced.
    if (key === undefined) undo();
    let slide: Slide = { ...now, elements: from.elements };
    for (const [id, change] of changes) {
      const made = write(slide, id, change, at, !relative);
      slide = made.slide;
      touched.push(made.anim);
    }
    const { animations } = slide;
    mutateSlide(draft => { draft.elements = from.elements; draft.animations = animations; }, { key });
    useEditor.setState({ selection, groupId, selectedAnims });
    pickAnims(touched);
    for (const id of touched) toggleOpen(id, true);
  } finally {
    base = currentSlide() ?? null;
    busy = false;
  }
  seek(at.step, at.ms);
}

/** The keyframe animation of an element that is running at a moment, or the nearest one in that step. */
export function keyframesAt(slide: Slide, target: Id, at: Moment): Slot | undefined {
  const { slots } = timingOf(slide), step = targetOf(slide, at.step);
  const track = typeof step === 'number' ? `m${step}` : 'object' in step ? `o:${step.object}:${step.step}` : '';
  const mine = slots.filter(s => s.anim.cls === 'keyframes' && s.anim.target === target && s.track === track);
  const picked = mine.find(s => useEditor.getState().selectedAnims.includes(s.anim.id));
  const far = (s: Slot) => Math.max(0, s.start - at.ms, at.ms - s.end);
  return picked ?? mine.toSorted((a, b) => far(a) - far(b))[0];
}

/** The slide with a keyframe animation for an element at a moment. A new one begins with the step. */
export function ensure(slide: Slide, target: Id, at: Moment): { slide: Slide; anim: Id } {
  const slot = keyframesAt(slide, target, at);
  if (slot) return { slide, anim: slot.anim.id };
  const made = makeAnimation(target, { cls: 'keyframes', effect: 'keyframes', easing: 'sineInOut', duration: Math.max(1000, at.ms), tracks: [], start: { on: 'with' } });
  return { slide: { ...slide, animations: insertAnims(slide, [made], { step: targetOf(slide, at.step), ms: 0 }) }, anim: made.id };
}

/** Writes a change of one element as keys. `fresh` counts it from the element at rest, not from where it is at that moment. */
export function write(from: Slide, target: Id, change: Change, at: Moment, fresh: boolean): { slide: Slide; anim: Id } {
  const { slide, anim: id } = ensure(from, target, at), { theme } = useEditor.getState().deck!, el = placedOf(slide).get(target)?.el;
  const { anim, start } = timingOf(slide).byId.get(id)!, loops = anim.autoReverse || anim.repeat.mode !== 'count' || anim.repeat.count !== 1;
  const room = loops ? { start, duration: anim.duration, tracks: anim.tracks ?? [] } : reach(anim, start, at.ms);
  const share = shareAt({ ...anim, duration: room.duration }, at.ms - room.start) ?? 1;
  const tracks = record({ ...anim, tracks: room.tracks }, share, change, p => restValue(p, el, theme), theme, fresh);
  const animations = room.start === start && room.duration === anim.duration ? slide.animations
    : retime(slide, new Map([[id, { start: room.start, duration: room.duration }]]));
  return { slide: { ...slide, animations: animations.map((a): Animation => (a.id === id ? { ...a, tracks } : a)) }, anim: id };
}

/** The record button. */
export function recordNow(): void {
  if (isPlaying()) seek(playhead().step, playhead().ms);
  toggleRecording();
  if (animUi().recording && !useEditor.getState().selection.length) toast(t('Recording is on. Move an element to where it should be at {time}.', 'เริ่มบันทึกแล้ว ลากวัตถุไปยังจุดที่อยากให้อยู่ตอน {time}', { time: seconds(moment.ms) }));
}
