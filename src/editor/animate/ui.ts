/** State of the animation tools that is not part of the deck. */
import { create } from 'zustand';
import type { Animation, Id } from '../../model/types';
import type { KeyRef } from './keys';

export interface AnimUi {
  /** keyframes picked on the time line, edited in the inspector */
  keys: KeyRef[];
  /** elements folded to one line */
  closed: ReadonlySet<Id>;
  /** keyframe animations that show a line per property */
  open: ReadonlySet<Id>;
  recording: boolean;
  /** plays an effect as soon as it is chosen */
  autoPreview: boolean;
  loop: boolean;
  speed: number;
  /** pastes the copied animations onto whatever is selected next */
  painting: boolean;
  clip: { animations: Animation[] } | null;
  /** element under the pointer in the list or on the time line */
  hover: Id | null;
}

const KEY = 'ks-anim-preview';
const saved = typeof localStorage === 'undefined' ? null : localStorage.getItem(KEY);
export const useAnimUi = create<AnimUi>(() => ({
  keys: [], closed: new Set(), open: new Set(), recording: false, autoPreview: saved !== 'off', loop: false, speed: 1, painting: false, clip: null, hover: null,
}));
export const setAnimUi = useAnimUi.setState;
export const animUi = useAnimUi.getState;

export function setAutoPreview(autoPreview: boolean): void {
  setAnimUi({ autoPreview });
  try { localStorage.setItem(KEY, autoPreview ? 'on' : 'off'); } catch { /* private window: lasts until it closes */ }
}

const flip = (set: ReadonlySet<Id>, id: Id, on = !set.has(id)): ReadonlySet<Id> => {
  const next = new Set(set);
  if (on) next.add(id); else next.delete(id);
  return next;
};
export const toggleClosed = (id: Id): void => setAnimUi(s => ({ closed: flip(s.closed, id) }));
export const toggleOpen = (id: Id, on?: boolean): void => setAnimUi(s => ({ open: flip(s.open, id, on) }));
