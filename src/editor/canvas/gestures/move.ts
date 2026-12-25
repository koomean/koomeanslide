/** Moving elements, with smart guides, a copy with Alt and a straight path with Shift. */
import type { Id, Pt, Rect, Slide, SlideElement } from '../../../model/types';
import { cloneElements } from '../../../model/factory';
import { elementMatrix, multiply, unionRects, type Mat } from '../../../model/transform';
import { withCopies } from '../../animate/moves';
import { beginGesture, cancelGesture, currentSlide, endGesture, mutateSlide, updateGesture, useEditor } from '../../store';
import { showDrag } from '../canvasStore';
import { snapBox, snapTargets, tidy, type Targets } from '../snap';
import { toSlide } from '../onScreen';
import { boundsOn, deltaIn, elementAt, locate, refitAncestors, slideIndex, type Located } from '../tree';
import type { Session } from './session';

export const SNAP_PX = 6;

/** The elements a drag moves: the selection without what is locked. */
export function movable(slide: Slide, ids: Id[]): Located[] {
  return ids.map(id => locate(slide, id)).filter((at): at is Located => !!at && !at.el.locked);
}

/** Smart guide targets for a drag: neighbours in the open group, or everything on the slide. */
export function targetsFor(slide: Slide, items: Located[]): Targets {
  const { deck } = useEditor.getState(), moving = new Set(items.map(i => i.id)), depth = items[0]?.path.length ?? 1;
  if (!deck) return { x: [], y: [], boxes: [], grid: 0 };
  if (depth < 2) return snapTargets(slide.elements, deck, moving);
  const group = elementAt(slide, items[0].path.slice(0, -1)) as Extract<SlideElement, { type: 'group' }>;
  const siblings = group.children.filter(c => !moving.has(c.id) && !c.hidden).map(el => boundsOn({ el, parent: items[0].parent }));
  return snapTargets(slide.elements.filter((_, i) => i !== items[0].path[0]), deck, moving, siblings);
}

export function moveSession(from: Pt, onClick: () => void, slack: number): Session {
  let items: Located[] = [], box: Rect, targets: Targets, index = -1, ids: Id[] = [];
  let copy: { elements: SlideElement[]; animations: Slide['animations']; ids: Id[] } | null = null;
  return {
    slack, busy: 'move', cursor: 'move',
    start() {
      const slide = currentSlide();
      if (!slide) return;
      ids = useEditor.getState().selection;
      items = movable(slide, ids);
      if (!items.length) return;
      index = slideIndex();
      box = unionRects(items.map(boundsOn));
      targets = targetsFor(slide, items);
      beginGesture();
    },
    move(s) {
      if (!items.length) return;
      const at = toSlide(s), { zoom } = useEditor.getState().view;
      let d = { x: at.x - from.x, y: at.y - from.y };
      const along = s.shift ? (Math.abs(d.x) >= Math.abs(d.y) ? 'x' : 'y') : null;
      if (along) d = along === 'x' ? { x: d.x, y: 0 } : { x: 0, y: d.y };
      const snap = s.mod ? { dx: 0, dy: 0, guides: [] }
        : snapBox({ ...box, x: box.x + d.x, y: box.y + d.y }, targets, SNAP_PX / zoom, { x: along !== 'y', y: along !== 'x' });
      d = { x: snap.dx ? d.x + snap.dx : tidyMove(box.x, d.x, zoom), y: snap.dy ? d.y + snap.dy : tidyMove(box.y, d.y, zoom) };
      if (s.alt && !copy) copy = copyOf(items);
      const moved = copy, active = s.alt && moved;
      updateGesture(deck => {
        const slide = deck.slides[index] as Slide;
        if (active) {
          items.forEach((it, i) => { const m = deltaIn(it.parent, d), c = moved.elements[i]; c.x = clean(it.el.x + m.x); c.y = clean(it.el.y + m.y); });
          const list = items[0].path.length > 1 ? (elementAt(slide, items[0].path.slice(0, -1)) as Extract<SlideElement, { type: 'group' }>).children : slide.elements;
          list.push(...structuredClone(moved.elements));
          slide.animations = moved.animations;
        } else {
          for (const it of items) { const m = deltaIn(it.parent, d), el = elementAt(slide, it.path); el.x = clean(it.el.x + m.x); el.y = clean(it.el.y + m.y); }
        }
        refitAncestors(slide, items[0].path);
      });
      const selection = active ? moved.ids : ids;
      if (useEditor.getState().selection !== selection) useEditor.setState({ selection });
      const x = Math.round(box.x + d.x), y = Math.round(box.y + d.y);
      showDrag({ guides: snap.guides, readout: { text: `${x}, ${y}`, x: s.clientX, y: s.clientY } });
    },
    end(_s, moved) { if (moved) endGesture(); else onClick(); },
    cancel() { cancelGesture(); if (ids.length) useEditor.setState({ selection: ids }); },
  };
}

/** Without the noise of adding fractions up. */
const clean = (v: number) => Math.round(v * 1000) / 1000;
const tidyMove = (at: number, by: number, zoom: number) => (by ? tidy(at + by, zoom) - at : 0);

function copyOf(items: Located[]) {
  const originals = items.map(i => i.el), { elements, ids } = cloneElements(originals, false), slide = currentSlide()!;
  // Where the copies end up does not matter for the animations of the whole slide, so those are worked out once.
  const animations = withCopies({ ...slide, elements: [...slide.elements, ...structuredClone(elements)] }, { elements: originals, animations: slide.animations.filter(a => ids.has(a.target)) }, ids);
  return { elements, ids: elements.map(e => e.id), animations };
}

/** Element space to slide space. */
export const matrixOf = (at: Pick<Located, 'el' | 'parent'>): Mat => multiply(at.parent, elementMatrix(at.el));

/** Moves the selection by slide px, for the arrow keys. Quick repeats make one undo step. */
export function nudge(dx: number, dy: number): void {
  const slide = currentSlide();
  const items = slide ? movable(slide, useEditor.getState().selection) : [];
  if (!items.length) return;
  mutateSlide(draft => {
    for (const it of items) { const m = deltaIn(it.parent, { x: dx, y: dy }), el = elementAt(draft as Slide, it.path); el.x = clean(el.x + m.x); el.y = clean(el.y + m.y); }
    refitAncestors(draft as Slide, items[0].path);
  }, { key: `nudge-${items.map(i => i.id).join()}` });
}
