import type { Frame } from '../engine/frame';
import { headAt } from '../engine/timeline';
import { isUnseen } from '../model/placeholder';
import { walk } from '../model/transform';
import type { Id, Slide, SlideElement } from '../model/types';
import { framesAt, type FrameDeck } from './painter';
import { timelineOf } from './timelines';

const FAINT = 0.02;
const pictures = new WeakMap<Slide, Slide>();
const gone = (f: Frame): boolean => !f.visible || f.opacity < FAINT;

/**
 * The slide as a single picture, for exports, previews and shared links.
 *
 * Elements that take each other's place during the show would be drawn on top of each other. So this shows the end of the
 * slide, but before any closing steps that only take things away. What is hidden at that moment is left out, and what has
 * moved stands where it moved to. A slide that looks as designed comes back as it is.
 */
export function keySlide(deck: FrameDeck, slide: Slide): Slide {
  if (!slide.animations.length) return slide;
  let picture = pictures.get(slide);
  if (!picture) {
    const elements = settle(slide.elements, pictureFrames(deck, slide));
    pictures.set(slide, picture = elements === slide.elements ? slide : { ...slide, elements });
  }
  return picture;
}

function pictureFrames(deck: FrameDeck, slide: Slide): Map<Id, Frame> {
  const tl = timelineOf(slide);
  const unseen = new Set<Id>();
  walk(slide.elements, (el, parent) => { if (isUnseen(el) || (parent && unseen.has(parent.id))) unseen.add(el.id); });
  const endOf = (step: number) => new Map([...framesAt(deck, slide, { ...headAt(tl, step, tl.steps[step].duration), frozen: true })].filter(([id]) => !unseen.has(id)));
  let step = tl.steps.length - 1, frames = endOf(step);
  while (step > 0) {
    const before = endOf(step - 1), ids = [...frames.keys()], isGone = (id: Id, at: Map<Id, Frame>) => gone(at.get(id)!);
    const leaves = ids.some(id => isGone(id, frames) && !isGone(id, before)), comes = ids.some(id => !isGone(id, frames) && isGone(id, before));
    if (!leaves || comes) break;
    step--;
    frames = before;
  }
  // Things that come and go without a click leave nothing at the end. Then the slide is drawn as designed.
  return [...frames.values()].every(gone) ? new Map() : frames;
}

/** The same array when nothing in it differs. */
function settle(list: SlideElement[], frames: Map<Id, Frame>): SlideElement[] {
  const out = list.flatMap((el): SlideElement[] => {
    const f = frames.get(el.id);
    if (f && gone(f)) return [];
    const children = el.type === 'group' ? settle(el.children, frames) : undefined;
    let next = el;
    if (f && (Math.abs(f.x) > 0.01 || Math.abs(f.y) > 0.01 || Math.abs(f.rotate % 360) > 0.01 || f.opacity < 0.999)) {
      next = { ...el, x: el.x + f.x, y: el.y + f.y, rotation: el.rotation + (f.rotate % 360), opacity: el.opacity * Math.min(1, f.opacity) };
    }
    if (next.type === 'group' && children !== next.children) next = { ...next, children: children! };
    return [next];
  });
  return out.length === list.length && out.every((el, i) => el === list[i]) ? list : out;
}
