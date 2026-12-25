import { useEffect, useRef } from 'react';
import type { Pt, SlideElement } from '../../../model/types';
import { addElements } from '../../actions';
import { useEditor } from '../../store';

/** Screen position to slide coordinates, read from the slide on the canvas. null when the point is not over the canvas. */
export function slidePoint(x: number, y: number): Pt | null {
  const node = document.querySelector<HTMLElement>('.ed-canvas .ks-slide.ks-edit'), size = useEditor.getState().deck?.size;
  const area = document.querySelector('.ed-canvas')?.getBoundingClientRect();
  if (!node || !size || !area || x < area.left || x > area.right || y < area.top || y > area.bottom) return null;
  const box = node.getBoundingClientRect();
  return box.width ? { x: ((x - box.left) / box.width) * size.w, y: ((y - box.top) / box.height) * size.h } : null;
}

export function dropAt(el: SlideElement, at: Pt): void {
  el.x = at.x - el.w / 2;
  el.y = at.y - el.h / 2;
  addElements([el]);
}

const START = 6, HOLD = 260;

/**
 * Lets a tile be dragged onto the slide. Mouse and pen drag at once. On touch a short hold picks the tile up, because
 * a plain swipe scrolls the panel. A click that is not a drag goes to the tile's own onClick.
 */
export function useDragOut(onDrop: (at: Pt) => void): { onPointerDown(e: React.PointerEvent<HTMLElement>): void } {
  const stop = useRef<(() => void) | null>(null);
  const drop = useRef(onDrop);
  drop.current = onDrop;
  useEffect(() => () => stop.current?.(), []);
  return {
    onPointerDown(e) {
      if (e.button !== 0) return;
      stop.current?.();
      const tile = e.currentTarget, from = { x: e.clientX, y: e.clientY }, touch = e.pointerType === 'touch', { pointerId } = e;
      let ghost: HTMLElement | null = null;
      const lift = (x: number, y: number) => {
        ghost = tile.cloneNode(true) as HTMLElement;
        ghost.removeAttribute('id');
        ghost.setAttribute('aria-hidden', 'true');
        ghost.className += ' ed-drag-ghost';
        const box = tile.getBoundingClientRect();
        Object.assign(ghost.style, { width: `${box.width}px`, height: `${box.height}px` });
        document.body.append(ghost);
        document.documentElement.classList.add('ed-dragging');
        move(x, y);
      };
      const move = (x: number, y: number) => {
        if (!ghost) return;
        ghost.style.left = `${x}px`; ghost.style.top = `${y}px`;
        ghost.classList.toggle('is-over', slidePoint(x, y) !== null);
      };
      const hold = touch ? window.setTimeout(() => lift(from.x, from.y), HOLD) : 0;
      const onMove = (ev: PointerEvent) => {
        if (ev.pointerId !== pointerId) return;
        const far = Math.hypot(ev.clientX - from.x, ev.clientY - from.y) > START;
        if (!ghost && far) { if (touch) { end(); return; } lift(ev.clientX, ev.clientY); }
        move(ev.clientX, ev.clientY);
      };
      const onUp = (ev: PointerEvent) => {
        if (ev.pointerId !== pointerId) return;
        const dragged = ghost !== null, at = dragged ? slidePoint(ev.clientX, ev.clientY) : null;
        end();
        if (!dragged) return;
        // The browser still sends a click to the tile after a drag that ends on it.
        const swallow = (c: MouseEvent) => { c.stopPropagation(); c.preventDefault(); };
        window.addEventListener('click', swallow, { capture: true, once: true });
        setTimeout(() => window.removeEventListener('click', swallow, true));
        if (at) drop.current(at);
      };
      const onTouch = (ev: TouchEvent) => { if (ghost) ev.preventDefault(); };
      const onKey = (ev: KeyboardEvent) => { if (ev.key === 'Escape' && ghost) { ev.stopPropagation(); end(); } };
      const noMenu = (ev: Event) => { if (ghost) ev.preventDefault(); };
      const end = () => {
        clearTimeout(hold);
        ghost?.remove(); ghost = null;
        document.documentElement.classList.remove('ed-dragging');
        window.removeEventListener('pointermove', onMove);
        window.removeEventListener('pointerup', onUp);
        window.removeEventListener('pointercancel', end);
        window.removeEventListener('touchmove', onTouch);
        window.removeEventListener('contextmenu', noMenu);
        window.removeEventListener('keydown', onKey, true);
        stop.current = null;
      };
      window.addEventListener('pointermove', onMove);
      window.addEventListener('pointerup', onUp);
      window.addEventListener('pointercancel', end);
      window.addEventListener('touchmove', onTouch, { passive: false });
      window.addEventListener('contextmenu', noMenu);
      window.addEventListener('keydown', onKey, true);
      stop.current = end;
    },
  };
}
