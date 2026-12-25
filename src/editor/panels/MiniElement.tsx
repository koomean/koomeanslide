import { memo } from 'react';
import type { SlideElement, Theme } from '../../model/types';
import { elementBounds } from '../../model/transform';
import { ElementView } from '../../render/ElementView';
import { LiveContext } from '../../render/live';

/** One element drawn small, for galleries. It is the real renderer, so the tile shows exactly what will be inserted. */
export const MiniElement = memo(function MiniElement({ el, theme, w, h, pad = 6 }: { el: SlideElement; theme: Theme; w: number; h: number; pad?: number }) {
  const b = elementBounds(el), k = Math.min((w - 2 * pad) / Math.max(1, b.w), (h - 2 * pad) / Math.max(1, b.h));
  return (
    <span className="ed-mini" style={{ width: w, height: h }} aria-hidden>
      <span style={{ transform: `translate(${w / 2 - (b.x + b.w / 2) * k}px, ${h / 2 - (b.y + b.h / 2) * k}px) scale(${k})` }}>
        <LiveContext value={false}><ElementView el={el} theme={theme} mode="static" /></LiveContext>
      </span>
    </span>
  );
});
