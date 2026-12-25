import type { Draft } from 'immer';
import type { Deck, GroupElement, Slide, SlideElement } from '../model/types';
import { elementBounds, findElement, refitGroup, unionRects } from '../model/transform';

type Groups = Map<string, GroupElement>;

/**
 * After an edit inside a group, its frame fits what it holds again, so that aligning, snapping and resizing go by what one
 * sees. Nothing moves on screen. A group that was resized as a whole keeps the size it was given, unless it was only its text
 * that grew: `edited` is the deck before text boxes got their heights.
 */
export function fitGroups(before: Deck, edited: Deck, after: Deck, draft: Draft<Deck>): void {
  after.slides.forEach((slide, i) => {
    const old = before.slides[i]?.id === slide.id ? before.slides[i] : before.slides.find(s => s.id === slide.id);
    if (!old || old.elements === slide.elements) return;
    const groups = index(old.elements);
    if (groups.size) visit(slide.elements, groups, edited.slides[i] === slide ? groups : index(edited.slides[i].elements), draft.slides[i] as Slide);
  });
}

function index(list: SlideElement[], into: Groups = new Map()): Groups {
  for (const el of list) if (el.type === 'group') { into.set(el.id, el); index(el.children, into); }
  return into;
}

/** True when a frame changed, because then the group around it has to follow. */
function visit(list: SlideElement[], groups: Groups, edited: Groups, slide: Slide): boolean {
  let changed = false;
  for (const el of list) {
    if (el.type !== 'group') continue;
    const old = groups.get(el.id), mid = edited.get(el.id);
    if (old === el) continue;
    const inside = visit(el.children, groups, edited, slide);
    const touched = old && old.w === el.w && old.h === el.h && (inside || moved(old.children, el.children));
    // A frame that fitted before the edit still has to: turned items keep it from fitting right after the group was resized.
    if (!touched && ![old, mid].some(g => g && g !== el && fits(g))) continue;
    const group = findElement(slide, el.id)?.el;
    if (group?.type === 'group' && !fits(group)) { refitGroup(group); changed = true; }
  }
  return changed;
}

const SHAPE = ['id', 'x', 'y', 'w', 'h', 'rotation', 'skewX', 'skewY', 'flipX', 'flipY'] as const;
const moved = (a: SlideElement[], b: SlideElement[]): boolean => a.length !== b.length || a.some((el, i) => el !== b[i] && SHAPE.some(key => el[key] !== b[i][key]));

function fits(group: GroupElement): boolean {
  if (!group.children.length) return true;
  const b = unionRects(group.children.map(c => elementBounds(c)));
  return Math.max(Math.abs(b.x), Math.abs(b.y), Math.abs(Math.max(1, b.w) - group.w), Math.abs(Math.max(1, b.h) - group.h)) < 0.01;
}
