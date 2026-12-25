import { useMemo } from 'react';
import type { Pt } from '../../../model/types';
import { useEditor } from '../../store';
import { useCanvas } from '../canvasStore';
import { originOf } from '../view';

/** Where the slide is on the canvas. Overlays draw in canvas px, so their lines stay crisp and equally thin at every zoom. */
export interface ViewBox {
  zoom: number;
  /** the slide's top left corner */
  o: Pt;
  canvas: { w: number; h: number; cover?: number };
  slide: { w: number; h: number };
  /** slide coordinates to canvas px */
  at(p: Pt): Pt;
}

export function useViewBox(): ViewBox {
  const zoom = useEditor(s => s.view.zoom), x = useEditor(s => s.view.x), y = useEditor(s => s.view.y), canvas = useCanvas(s => s.size);
  const w = useEditor(s => s.deck?.size.w ?? 1280), h = useEditor(s => s.deck?.size.h ?? 720);
  return useMemo(() => {
    const slide = { w, h }, o = originOf({ zoom, x, y, fit: false }, canvas, slide);
    return { zoom, o, canvas, slide, at: p => ({ x: o.x + p.x * zoom, y: o.y + p.y * zoom }) };
  }, [zoom, x, y, canvas, w, h]);
}

const n = (v: number) => Math.round(v * 100) / 100;
export const polygon = (pts: Pt[]): string => `M${pts.map(p => `${n(p.x)} ${n(p.y)}`).join('L')}Z`;
