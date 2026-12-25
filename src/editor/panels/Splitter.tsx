import { useRef } from 'react';
import { PANEL_LIMITS, setSize, useLayout, type PanelSize } from './uiStore';

/** Drag handle between panels. Arrow keys work too, and a double click goes back to the usual size. */
export function Splitter({ size, label, side, shown }: { size: PanelSize; label: string; /** where the panel lies as seen from the handle */ side: 'left' | 'right' | 'below'; /** size on screen when the window made it smaller than the saved one */ shown?: number }) {
  const value = useLayout(s => s[size]);
  const drag = useRef<{ at: number; start: number } | null>(null);
  const flat = side === 'below', sign = side === 'left' ? 1 : -1;
  const from = shown ?? value;
  return (
    <div className={`ed-splitter is-${side}`} role="separator" tabIndex={0} aria-label={label} aria-orientation={flat ? 'horizontal' : 'vertical'}
      aria-valuenow={from} aria-valuemin={PANEL_LIMITS[size].min} aria-valuemax={PANEL_LIMITS[size].max}
      onPointerDown={e => { if (e.button) return; drag.current = { at: flat ? e.clientY : e.clientX, start: from }; e.currentTarget.setPointerCapture(e.pointerId); }}
      onPointerMove={e => { if (drag.current) setSize(size, drag.current.start + sign * ((flat ? e.clientY : e.clientX) - drag.current.at)); }}
      onPointerUp={() => { drag.current = null; }} onPointerCancel={() => { drag.current = null; }}
      onDoubleClick={() => setSize(size, PANEL_LIMITS[size].start)}
      onKeyDown={e => {
        const step = flat ? (e.key === 'ArrowUp' ? 1 : e.key === 'ArrowDown' ? -1 : 0) : (e.key === 'ArrowRight' ? sign : e.key === 'ArrowLeft' ? -sign : 0);
        if (!step) return;
        e.preventDefault(); e.stopPropagation();
        setSize(size, value + step * (e.shiftKey ? 48 : 12));
      }} />
  );
}
