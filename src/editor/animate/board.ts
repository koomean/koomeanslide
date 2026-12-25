/** Sizes and shared values of the time line board. */
import { createContext, use } from 'react';
import type { Id, Slide } from '../../model/types';
import { NEW_CLICK_W } from './drag';
import { GUTTER, type Section } from './layout';
import type { Slot, Timing } from './timing';

export interface Board {
  slide: Slide;
  timing: Timing;
  sections: Section[];
  /** px per ms */
  scale: number;
  names: ReadonlyMap<Id, string>;
  rowH: number;
  /** width of the column with the names */
  side: number;
  /** the section a bar is drawn in */
  place(slot: Slot): Section;
}
export const BoardContext = createContext<Board | null>(null);
export function useBoard(): Board {
  const board = use(BoardContext);
  if (!board) throw new Error('useBoard outside the time line');
  return board;
}

export const HEAD_H = 42;
/** The section of a track. A track that is not there yet is a click about to be made, behind all others. */
export function sectionIn(sections: readonly Section[], track: string | null): Section {
  const last = sections[sections.length - 1];
  return sections.find(s => s.track === track) ?? { ...last, track: 'new', x: last.x + last.w + GUTTER, w: NEW_CLICK_W - 2 * GUTTER };
}

/** Small lines along a stretch of time, drawn as one background instead of hundreds of elements. */
export const linesEvery = (px: number, color: string): string => `repeating-linear-gradient(to right, ${color} 0 1px, transparent 1px ${px}px)`;
