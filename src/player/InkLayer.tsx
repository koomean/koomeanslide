import { useEffect, useLayoutEffect, useRef, useSyncExternalStore } from 'react';
import type { Id, Pt } from '../model/types';
import { paintStrokes, type InkStore } from './ink';

const TRAIL = 190;

/** Pen strokes and the laser dot over the slide. Lies inside the player's stage, so it is in slide px. */
export function InkLayer({ ink, slideId, size }: { ink: InkStore; slideId: Id; size: { w: number; h: number } }) {
  const version = useSyncExternalStore(ink.subscribe, ink.getVersion);
  const drawing = useRef<HTMLCanvasElement>(null), light = useRef<HTMLCanvasElement>(null);
  const trail = useRef<(Pt & { t: number })[]>([]), raf = useRef(0);
  // Sharp on the screen it is shown on, without going beyond what a phone can hold.
  const density = Math.min(3, Math.max(1, (Math.max(innerWidth, innerHeight) * (devicePixelRatio || 1)) / Math.max(size.w, size.h)));
  const bitmap = { width: Math.round(size.w * density), height: Math.round(size.h * density) };
  const strokes = ink.on(slideId), laser = ink.laser?.slideId === slideId ? ink.laser : null;

  useLayoutEffect(() => {
    const ctx = drawing.current?.getContext('2d');
    if (!ctx) return;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, ctx.canvas.width, ctx.canvas.height);
    ctx.setTransform(density, 0, 0, density, 0, 0);
    paintStrokes(ctx, strokes);
  }, [strokes, density]);

  useEffect(() => {
    if (laser) trail.current.push({ ...laser.at, t: performance.now() });
    const draw = () => {
      raf.current = 0;
      const ctx = light.current?.getContext('2d');
      if (!ctx) return;
      const now = performance.now(), points = trail.current = trail.current.filter(p => now - p.t < TRAIL), r = Math.max(size.w, size.h) * 0.0065;
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.clearRect(0, 0, ctx.canvas.width, ctx.canvas.height);
      ctx.setTransform(density, 0, 0, density, 0, 0);
      ctx.lineCap = 'round';
      for (let i = 1; i < points.length; i++) {
        const life = 1 - (now - points[i].t) / TRAIL;
        ctx.strokeStyle = `rgba(255, 48, 38, ${0.55 * life})`;
        ctx.lineWidth = r * 2 * life;
        ctx.beginPath(); ctx.moveTo(points[i - 1].x, points[i - 1].y); ctx.lineTo(points[i].x, points[i].y); ctx.stroke();
      }
      const at = ink.laser?.slideId === slideId ? ink.laser.at : null;
      if (at) {
        const glow = ctx.createRadialGradient(at.x, at.y, 0, at.x, at.y, r * 2.6);
        glow.addColorStop(0, '#fff2ee'); glow.addColorStop(0.26, '#ff3b30'); glow.addColorStop(0.42, 'rgba(255, 48, 38, 0.5)'); glow.addColorStop(1, 'rgba(255, 48, 38, 0)');
        ctx.fillStyle = glow;
        ctx.beginPath(); ctx.arc(at.x, at.y, r * 2.6, 0, Math.PI * 2); ctx.fill();
      }
      if (points.length) raf.current = requestAnimationFrame(draw);
    };
    if (!raf.current) raf.current = requestAnimationFrame(draw);
  }, [laser, version, density, size, slideId, ink]);
  useEffect(() => () => cancelAnimationFrame(raf.current), []);

  return <><canvas ref={drawing} className="pl-ink" {...bitmap} /><canvas ref={light} className="pl-ink" {...bitmap} /></>;
}
