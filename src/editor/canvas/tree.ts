/** Finding and changing elements by position in the tree. A drag looks elements up once and then goes straight to them. */
import type { Id, Pt, Rect, Slide, SlideElement } from '../../model/types';
import { apply, elementBounds, elementMatrix, IDENTITY, invert, multiply, refitGroup, type Mat } from '../../model/transform';
import { useEditor } from '../store';

/** path: index in the slide, then in each group on the way down. */
export interface Located { id: Id; el: SlideElement; path: number[]; parent: Mat }

export function locate(slide: Pick<Slide, 'elements'>, id: Id): Located | null {
  const search = (list: SlideElement[], parent: Mat, path: number[]): Located | null => {
    for (let i = 0; i < list.length; i++) {
      const el = list[i];
      if (el.id === id) return { id, el, path: [...path, i], parent };
      if (el.type === 'group') {
        const hit = search(el.children, multiply(parent, elementMatrix(el)), [...path, i]);
        if (hit) return hit;
      }
    }
    return null;
  };
  return search(slide.elements, IDENTITY, []);
}

/** Works on drafts too: only the objects on the way are touched, so moving 200 elements stays quick. */
export function elementAt(slide: Pick<Slide, 'elements'>, path: number[]): SlideElement {
  let list = slide.elements, el = list[path[0]];
  for (let i = 1; i < path.length; i++) {
    list = (el as Extract<SlideElement, { type: 'group' }>).children;
    el = list[path[i]];
  }
  return el;
}

/** After children changed: fits every group on the way up to its children, without moving anything on screen. */
export function refitAncestors(slide: Pick<Slide, 'elements'>, path: number[]): void {
  for (let depth = path.length - 1; depth > 0; depth--) {
    const group = elementAt(slide, path.slice(0, depth));
    if (group.type === 'group') refitGroup(group);
  }
}

export const slideIndex = (): number => {
  const { deck, slideId } = useEditor.getState();
  return deck ? deck.slides.findIndex(s => s.id === slideId) : -1;
};

/** Bounds on the slide of an element whose parent has the given matrix. */
export const boundsOn = (at: Pick<Located, 'el' | 'parent'>): Rect => elementBounds(at.el, at.parent);

/** A movement on the slide, in the space of a parent. */
export function deltaIn(parent: Mat, d: Pt): Pt {
  if (parent === IDENTITY) return d;
  const inv = invert(parent);
  return { x: inv[0] * d.x + inv[2] * d.y, y: inv[1] * d.x + inv[3] * d.y };
}

/** Matrix of the group being edited, or of the slide. */
export function activeMatrix(slide: Pick<Slide, 'elements'>, groupId: Id | null): Mat {
  const at = groupId ? locate(slide, groupId) : null;
  return at ? multiply(at.parent, elementMatrix(at.el)) : IDENTITY;
}

export const toLocal = (at: Pick<Located, 'el' | 'parent'>, p: Pt): Pt => apply(invert(multiply(at.parent, elementMatrix(at.el))), p);

export const isInside = (at: Pick<Located, 'el' | 'parent'>, p: Pt, pad = 0): boolean => {
  const q = toLocal(at, p);
  return q.x >= -pad && q.y >= -pad && q.x <= at.el.w + pad && q.y <= at.el.h + pad;
};
