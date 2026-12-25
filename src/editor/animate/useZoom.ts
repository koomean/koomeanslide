import { useCallback, useEffect, useLayoutEffect, useRef, useState, type RefObject } from 'react';
import type { Timeline } from '../../engine';
import type { Id } from '../../model/types';
import { NEW_CLICK_W } from './drag';
import { fitScale, MAX_SCALE, MIN_SCALE, sectionsOf, timeAt } from './layout';

export interface Zoom {
  scale: number;
  /** 0..1 for the slider */
  share: number;
  setShare(share: number): void;
  /** px per ms, keeping the moment at clientX where it is */
  zoomTo(scale: number, clientX?: number): void;
  fit(): void;
}
const clamp = (v: number): number => Math.min(MAX_SCALE, Math.max(MIN_SCALE, v));
const RANGE = Math.log(MAX_SCALE / MIN_SCALE);

/** Zoom of the time line: buttons and slider, Ctrl or Command with the wheel, and two fingers. */
export function useZoom(scroller: RefObject<HTMLElement | null>, tl: Timeline, slideId: Id, side: number): Zoom {
  const [scale, setScale] = useState(0.1), now = useRef({ scale, tl, side }), anchor = useRef<{ index: number; ms: number; x: number } | null>(null);
  useLayoutEffect(() => { now.current = { scale, tl, side }; });

  const zoomTo = useCallback((next: number, clientX?: number) => {
    const box = scroller.current, { scale: old, tl: line, side: left } = now.current, to = clamp(next);
    if (!box || to === old) return;
    const rect = box.getBoundingClientRect(), x = clientX === undefined ? (rect.width - left) / 2 : Math.max(0, clientX - rect.left - left);
    const { section, ms } = timeAt(sectionsOf(line, old), x + box.scrollLeft, old);
    anchor.current = { index: section.index, ms, x };
    now.current.scale = to;
    setScale(to);
  }, [scroller]);
  useLayoutEffect(() => {
    const a = anchor.current, box = scroller.current;
    if (!a || !box) return;
    anchor.current = null;
    box.scrollLeft = sectionsOf(now.current.tl, scale)[a.index].x + a.ms * scale - a.x;
  }, [scale, scroller]);

  const fit = useCallback(() => {
    const box = scroller.current;
    if (!box) return;
    setScale(clamp(fitScale(now.current.tl, box.clientWidth - now.current.side - (box.clientWidth > 700 ? NEW_CLICK_W : 24))));
    box.scrollLeft = 0;
  }, [scroller]);
  useLayoutEffect(fit, [fit, slideId]);

  useEffect(() => {
    const box = scroller.current;
    if (!box) return;
    const wheel = (e: WheelEvent) => {
      if (!e.ctrlKey && !e.metaKey) return;
      e.preventDefault();
      zoomTo(now.current.scale * Math.exp(-e.deltaY * (e.deltaMode ? 0.05 : Math.abs(e.deltaY) < 30 ? 0.011 : 0.0022)), e.clientX);
    };
    let pinch: { gap: number; scale: number } | null = null;
    const read = (e: TouchEvent) => ({ gap: Math.hypot(e.touches[0].clientX - e.touches[1].clientX, e.touches[0].clientY - e.touches[1].clientY), x: (e.touches[0].clientX + e.touches[1].clientX) / 2 });
    const start = (e: TouchEvent) => { pinch = e.touches.length === 2 ? { gap: read(e).gap, scale: now.current.scale } : null; };
    const move = (e: TouchEvent) => {
      if (!pinch || e.touches.length !== 2) return;
      if (e.cancelable) e.preventDefault();
      const { gap, x } = read(e);
      zoomTo((pinch.scale * gap) / Math.max(20, pinch.gap), x);
    };
    const end = () => { pinch = null; };
    box.addEventListener('wheel', wheel, { passive: false });
    box.addEventListener('touchstart', start, { passive: true });
    box.addEventListener('touchmove', move, { passive: false });
    box.addEventListener('touchend', end); box.addEventListener('touchcancel', end);
    return () => {
      box.removeEventListener('wheel', wheel); box.removeEventListener('touchstart', start); box.removeEventListener('touchmove', move);
      box.removeEventListener('touchend', end); box.removeEventListener('touchcancel', end);
    };
  }, [scroller, zoomTo]);
  return { scale, share: Math.log(scale / MIN_SCALE) / RANGE, setShare: s => zoomTo(MIN_SCALE * Math.exp(s * RANGE)), zoomTo, fit };
}
