import { useRef, type PointerEvent, type RefObject } from 'react';
import { uid } from '../model/factory';
import type { Id, Pt } from '../model/types';
import type { InkOp, InkPoint, InkTool, Laser } from './ink';
import type { SlidePlayerHandle } from './SlidePlayer';

export interface Brush { tool: InkTool | null; color: string }

/**
 * Pointer handlers for drawing on the slide or pointing at it. Each returns true when the event was used, so what is left
 * can go on to turn pages.
 */
export function useInkTool({ player, slideId, size, brush, onInk, onLaser }: {
  player: RefObject<SlidePlayerHandle | null>; slideId: Id; size: { w: number; h: number }; brush: Brush;
  onInk(change: InkOp): void; onLaser(laser: Laser | null): void;
}) {
  const stroke = useRef<{ id: string; slideId: Id; pointer: number; last: Pt } | null>(null);
  /** The stroke ends, whatever the brush is by now. True when there was one. */
  const lift = (e: PointerEvent): boolean => { const had = !!stroke.current; if (stroke.current?.pointer === e.pointerId) stroke.current = null; return had; };
  const place = (e: PointerEvent): Pt | null => player.current?.toSlide(e.clientX, e.clientY) ?? null;
  const point = (e: globalThis.PointerEvent | PointerEvent): InkPoint | null => {
    const at = player.current?.toSlide(e.clientX, e.clientY);
    return at ? { x: round(at.x), y: round(at.y), ...(e.pointerType === 'pen' ? { p: round(e.pressure, 100) } : {}) } : null;
  };

  return {
    down(e: PointerEvent): boolean {
      if (!brush.tool || e.button !== 0) return false;
      const at = point(e);
      if (!at) return false;
      e.currentTarget.setPointerCapture(e.pointerId);
      if (brush.tool === 'laser') { onLaser({ slideId, at }); return true; }
      if (stroke.current) return true;   // a palm resting on the screen while the pen draws
      const id = uid(8), width = Math.min(size.w, size.h) * (brush.tool === 'pen' ? 0.0065 : 0.032);
      stroke.current = { id, slideId, pointer: e.pointerId, last: at };
      onInk({ op: 'begin', slideId, stroke: { id, tool: brush.tool, color: brush.color, width, points: [at] } });
      return true;
    },
    move(e: PointerEvent): boolean {
      if (brush.tool === 'laser') {
        const at = place(e);
        // On touch the dot is there only while the finger is down.
        if (at && (e.pointerType !== 'touch' || e.buttons)) onLaser({ slideId, at });
        return true;
      }
      const s = stroke.current;
      if (!s || s.pointer !== e.pointerId) return !!s;
      const events = e.nativeEvent.getCoalescedEvents?.() ?? [], points: InkPoint[] = [];
      for (const each of events.length ? events : [e]) {
        const at = point(each);
        if (!at || Math.hypot(at.x - s.last.x, at.y - s.last.y) < 1.2) continue;
        points.push(at); s.last = at;
      }
      if (points.length) onInk({ op: 'extend', slideId: s.slideId, id: s.id, points });
      return true;
    },
    up(e: PointerEvent): boolean {
      const drew = lift(e);
      if (brush.tool === 'laser' && e.pointerType === 'touch') onLaser(null);
      return drew || !!brush.tool;
    },
    /** The system took the pointer away, for a gesture of its own or because it was a palm. */
    cancel(e: PointerEvent): void { lift(e); if (brush.tool === 'laser') onLaser(null); },
    leave(): void { if (brush.tool === 'laser') onLaser(null); },
  };
}
const round = (v: number, by = 10): number => Math.round(v * by) / by;
