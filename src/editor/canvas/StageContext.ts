import { createContext, useContext } from 'react';
import type { Id, Pt } from '../../model/types';

/** What overlays on the canvas need. Overlays draw SVG in slide coordinates and divide handle sizes by scale. */
export interface StageApi {
  /** screen (client) position to slide coordinates */
  toSlide(client: { clientX: number; clientY: number }): Pt;
  /** screen pixels per slide pixel */
  scale: number;
  /** the .ks-el node of an element on the canvas */
  node(id: Id): HTMLElement | null;
}
export const StageContext = createContext<StageApi | null>(null);

export function useStage(): StageApi {
  const api = useContext(StageContext);
  if (!api) throw new Error('useStage must be used inside the canvas');
  return api;
}
