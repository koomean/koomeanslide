/** Selecting with a frame. Everything it touches is selected, live. */
import type { Id, Pt, SlideElement } from '../../../model/types';
import { corners } from '../../../model/transform';
import { currentSlide, useEditor } from '../../store';
import { showDrag } from '../canvasStore';
import { elementsInArea, polygonsTouch } from '../hit';
import { toSlide } from '../onScreen';
import { activeMatrix, locate } from '../tree';
import type { Session } from './session';

const same = (a: Id[], b: Id[]) => a.length === b.length && a.every((v, i) => v === b[i]);

export function marqueeSession(from: Pt, keep: boolean, onClick: () => void, slack: number): Session {
  let before: { selection: Id[]; groupId: Id | null } = { selection: [], groupId: null };
  return {
    busy: 'marquee', cursor: 'crosshair', slack,
    start() { const { selection, groupId } = useEditor.getState(); before = { selection, groupId }; },
    move(s) {
      const slide = currentSlide(), to = toSlide(s);
      if (!slide) return;
      const area = { x: Math.min(from.x, to.x), y: Math.min(from.y, to.y), w: Math.abs(to.x - from.x), h: Math.abs(to.y - from.y) };
      showDrag({ marquee: area });
      let { groupId } = before, list: SlideElement[] = slide.elements;
      const open = groupId ? locate(slide, groupId) : null;
      if (open?.el.type === 'group') {
        // A frame that starts outside the open group selects from the whole slide.
        if (polygonsTouch(corners(open.el, open.parent), [from, from, from])) list = open.el.children; else groupId = null;
      } else groupId = null;
      const found = elementsInArea(list, area, activeMatrix(slide, groupId)), selection = keep && groupId === before.groupId ? [...new Set([...before.selection, ...found])] : found;
      const now = useEditor.getState();
      if (!same(selection, now.selection) || groupId !== now.groupId) useEditor.setState({ selection, groupId });
    },
    end(_s, moved) { if (!moved) onClick(); },
    cancel() { useEditor.setState(before); },
  };
}
