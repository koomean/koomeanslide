/** What the buttons, menus and keys of the animation tools do. */
import { createEffect } from '../../engine';
import type { AnimClass, Animation, Id, Slide } from '../../model/types';
import { t, toast } from '../../ui';
import { currentSlide, mutateSlide, useEditor } from '../store';
import { editAnimations, placedOf, timelineOf, timingOf } from './facts';
import { duplicateAnims, insertAnims, pasteAnims, removeAnims, setStarts, setStep, type StepTarget } from './moves';
import { nextStart, placePath } from './paths';
import { playAnimations, stepAt, type Moment } from './preview';
import { animUi, setAnimUi } from './ui';

/* -------------------------------------------------------------- selection */

/** Selects animations together with the elements they belong to, so the canvas shows what is being edited. */
export function pickAnims(ids: Id[], options: { keys?: boolean } = {}): void {
  const slide = currentSlide();
  if (!slide) return;
  const placed = placedOf(slide), chosen = new Set(ids);
  const targets = [...new Set(slide.animations.filter(a => chosen.has(a.id)).map(a => a.target))];
  if (!options.keys && animUi().keys.length) setAnimUi({ keys: [] });
  if (!targets.length) { useEditor.setState({ selectedAnims: ids }); return; }
  // Only elements inside the same group can be selected together.
  const group = placed.get(targets.at(-1)!)?.parent?.id ?? null;
  useEditor.setState({ selectedAnims: ids, selection: targets.filter(id => (placed.get(id)?.parent?.id ?? null) === group), groupId: group, editingId: null });
}
/** Click, Shift or Ctrl click in a list: replace, extend to here, or switch one. */
export function pickFrom(all: readonly Id[], id: Id, e: { shiftKey: boolean; ctrlKey: boolean; metaKey: boolean }): void {
  const { selectedAnims: now } = useEditor.getState();
  if (e.shiftKey && now.length) {
    const from = all.indexOf(now[now.length - 1]), to = all.indexOf(id);
    if (from >= 0 && to >= 0) { pickAnims([...new Set([...now, ...all.slice(Math.min(from, to), Math.max(from, to) + 1)])]); return; }
  }
  if (e.ctrlKey || e.metaKey) pickAnims(now.includes(id) ? now.filter(x => x !== id) : [...now, id]);
  else pickAnims([id]);
}

/** Follows the canvas: animations of elements that are no longer selected are let go, and the painter paints. */
export function followSelection(): () => void {
  return useEditor.subscribe((s, before) => {
    if (s.selection === before.selection && s.slideId === before.slideId) return;
    const slide = currentSlide(s);
    const { painting, clip } = animUi();
    if (painting && slide) {
      // Only elements that were picked just now. Undo and the paste itself also change the selection, and must not paint again.
      const fresh = s.deck === before.deck ? s.selection.filter(id => !before.selection.includes(id) && !clip?.animations.some(a => a.target === id)) : [];
      if (fresh.length) queueMicrotask(() => pasteOnto(fresh));
      return;
    }
    if (!s.selectedAnims.length || !slide || s.selectedAnims !== before.selectedAnims) return;
    const chosen = new Set(s.selection), kept = slide.animations.filter(a => s.selectedAnims.includes(a.id) && chosen.has(a.target)).map(a => a.id);
    if (kept.length !== s.selectedAnims.length) { useEditor.setState({ selectedAnims: kept }); setAnimUi({ keys: [] }); }
  });
}

/* -------------------------------------------------------------------- add */

/** A step number of the playhead as a target for moves. */
export function targetOf(slide: Slide, step: number): StepTarget {
  const at = stepAt(timelineOf(slide), step);
  return at?.elementId ? { object: at.elementId, step: at.index } : step;
}
/** The paused playhead, where new animations begin. Without one they become the next click. */
function pausedAt(slide: Slide): { step: StepTarget; ms: number } | undefined {
  const { scrub } = useEditor.getState();
  return scrub && !scrub.playing ? { step: targetOf(slide, scrub.step), ms: scrub.ms } : undefined;
}

export function buildEffect(slide: Slide, cls: AnimClass, effect: string, target: Id, except?: Id): Animation {
  const made = createEffect(cls, effect, target);
  if (made.path) made.path = placePath(made.path, nextStart(slide.animations, target, except));
  if (cls === 'keyframes' && effect === 'blank') { made.tracks = []; made.duration = 2000; }
  return made;
}

/** Adds animations for the first time: together, on the next click or at the playhead. Selects and plays them. */
export function addAnims(anims: Animation[], at?: { step: StepTarget; ms: number }): Id[] {
  const slide = currentSlide();
  if (!slide || !anims.length) return [];
  const ready = anims.map((a, i): Animation => (i ? { ...a, start: { on: 'with' }, delay: 0 } : a));
  editAnimations(s => insertAnims(s, ready, at ?? pausedAt(s)));
  const ids = ready.map(a => a.id);
  pickAnims(ids);
  autoPlay(ids);
  return ids;
}
export function addEffect(cls: AnimClass, effect: string, targets: readonly Id[] = useEditor.getState().selection): Id[] {
  const slide = currentSlide();
  return slide ? addAnims(targets.map(id => buildEffect(slide, cls, effect, id))) : [];
}
/** Gives animations another effect. Their place, start and delay stay. */
export function swapEffect(ids: readonly Id[], cls: AnimClass, effect: string): void {
  editAnimations(slide => slide.animations.map(a => (ids.includes(a.id) ? { ...buildEffect(slide, cls, effect, a.target, a.id), id: a.id, start: a.start, delay: a.delay } : a)));
  autoPlay(ids);
}
export function autoPlay(ids: readonly Id[]): void { if (animUi().autoPreview) playAnimations(ids); }

/* --------------------------------------------------- copy, paste, remove */

const chosen = (): Id[] => useEditor.getState().selectedAnims;
const count = (n: number, en: string, th: string): string => t(n === 1 ? `1 animation ${en}` : `{n} animations ${en}`, th, { n });

export function copyAnims(ids: readonly Id[] = chosen()): boolean {
  const slide = currentSlide(), { selection } = useEditor.getState();
  const animations = slide?.animations.filter(a => (ids.length ? ids.includes(a.id) : selection.includes(a.target))) ?? [];
  if (!animations.length) return false;
  setAnimUi({ clip: { animations: structuredClone(animations) } });
  toast(count(animations.length, 'copied', 'คัดลอกแล้ว {n} แอนิเมชัน'));
  return true;
}
export function pasteOnto(targets: readonly Id[], at?: Moment): void {
  const { clip } = animUi();
  if (!clip || !targets.length) return;
  let ids: Id[] = [];
  editAnimations(slide => {
    const own = new Set(clip.animations.map(a => a.target));
    // Pasting onto the element they came from repeats them; at the playhead when there is one.
    const same = targets.length === 1 && own.size === 1 && own.has(targets[0]);
    const made = same && clip.animations.every(a => slide.animations.some(b => b.id === a.id)) ? duplicateAnims(slide, clip.animations.map(a => a.id)) : pasteAnims(slide, clip.animations, targets);
    ids = made.ids;
    return at ? moveTo({ ...slide, animations: made.animations }, ids, at) : made.animations;
  });
  pickAnims(ids);
}
function moveTo(slide: Slide, ids: Id[], at: Moment): Animation[] {
  const { byId } = timingOf(slide), first = Math.min(...ids.map(id => byId.get(id)!.start));
  return setStep(slide, ids, targetOf(slide, at.step), new Map(ids.map(id => [id, at.ms + byId.get(id)!.start - first])), undefined, true);
}
export function duplicatePicked(): void {
  let ids: Id[] = [];
  if (!chosen().length) return;
  editAnimations(slide => { const made = duplicateAnims(slide, chosen(), timelineOf(slide)); ids = made.ids; return made.animations; });
  pickAnims(ids);
}
export function removePicked(ids: readonly Id[] = chosen()): void {
  if (!ids.length) return;
  editAnimations(slide => removeAnims(slide, ids, timelineOf(slide)));
  useEditor.setState(s => ({ selectedAnims: s.selectedAnims.filter(id => !ids.includes(id)) }));
  setAnimUi({ keys: [] });
}

/** Copies the animations of the selection and pastes them onto everything that is selected next, until it is switched off. */
export function togglePainter(): void {
  if (animUi().painting) { setAnimUi({ painting: false }); return; }
  if (!copyAnims()) { toast(t('Select an element that has animations first.', 'เลือกวัตถุที่มีแอนิเมชันก่อน')); return; }
  setAnimUi({ painting: true });
}

/* ------------------------------------------------------------------- time */

/** Moves the chosen animations in time. The group stops at the start of the step together. */
export function nudge(by: number, ids: readonly Id[] = chosen()): void {
  if (!ids.length) return;
  editAnimations(slide => {
    const { byId } = timingOf(slide), slots = ids.map(id => byId.get(id)).filter(s => !!s);
    const step = Math.max(by, -Math.min(...slots.map(s => s.start)));
    return setStarts(slide, new Map(slots.map(s => [s.anim.id, s.start + step])), timelineOf(slide));
  }, 'anim-nudge');
}

/** Changes the slide's animations one by one, for fields in the settings. */
export function tune(ids: readonly Id[], change: (a: Animation) => Animation, key?: string): void {
  mutateSlide(draft => {
    const slide = currentSlide();
    if (slide) draft.animations = slide.animations.map(a => (ids.includes(a.id) ? change(a) : a));
  }, { key });
}
