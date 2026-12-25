/** Small moving pictures in the galleries. They only run while someone looks at one of them. */
import { useEffect, useRef, type RefObject } from 'react';

const calm = (): boolean => matchMedia('(prefers-reduced-motion: reduce)').matches;
const GAP = 650;

/**
 * Calls draw(ms) every frame while active, over and over with a short rest in between. draw(null) shows the still picture.
 * People who asked for less motion see it once.
 */
export function useDemoLoop(active: boolean, length: number, draw: (ms: number | null) => void): void {
  const latest = useRef(draw);
  useEffect(() => { latest.current = draw; });
  useEffect(() => {
    if (!active) { latest.current(null); return; }
    let frame = 0;
    const from = performance.now(), once = calm();
    const tick = (now: number) => {
      const passed = Math.max(0, now - from), cycle = length + GAP;
      if (once && passed > length) { latest.current(null); return; }
      latest.current(Math.min(length, passed % cycle));
      frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [active, length]);
}

/** Scales a fixed drawing area to the width of its frame. */
export function useFit(frame: RefObject<HTMLElement | null>, inner: RefObject<HTMLElement | null>, width: number): void {
  useEffect(() => {
    const box = frame.current;
    if (!box) return;
    const fit = () => { if (inner.current && box.clientWidth) inner.current.style.transform = `scale(${box.clientWidth / width})`; };
    fit();
    const watch = new ResizeObserver(fit);
    watch.observe(box);
    return () => watch.disconnect();
  }, [frame, inner, width]);
}
