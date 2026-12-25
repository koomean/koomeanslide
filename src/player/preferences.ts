import { useSyncExternalStore } from 'react';

const KEY = 'ks-play-calm';
const listeners = new Set<() => void>();
let calm = typeof localStorage !== 'undefined' && localStorage.getItem(KEY) === '1';

/** Animation is part of a deck's content, so it plays even when the device asks for less motion, unless this is on. */
export const getReduceMotion = (): boolean => calm;
export function setReduceMotion(on: boolean): void {
  calm = on;
  if (on) localStorage.setItem(KEY, '1'); else localStorage.removeItem(KEY);
  listeners.forEach(cb => cb());
}
if (typeof window !== 'undefined') window.addEventListener('storage', e => { if (e.key === KEY) { calm = e.newValue === '1'; listeners.forEach(cb => cb()); } });
export const useReduceMotion = (): boolean =>
  useSyncExternalStore(cb => { listeners.add(cb); return () => { listeners.delete(cb); }; }, getReduceMotion);
