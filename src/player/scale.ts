import { scaledCopy } from '../engine/scale';
import type { Paint, SlideElement } from '../model/types';

export { scaledCopy };

/** Fields that say where an element is or what it is called, not what it looks like. */
const PLACE = new Set(['id', 'name', 'morphKey', 'link', 'alt', 'locked', 'x', 'y', 'rotation', 'opacity']);
const NAMES = new Set(['id', 'name', 'morphKey', 'link', 'alt', 'locked']);

function alike(a: unknown, b: unknown, skip: Set<string>, slack: number): boolean {
  if (a === b) return true;
  if (typeof a === 'number' && typeof b === 'number') return Math.abs(a - b) <= slack;
  if (typeof a !== 'object' || typeof b !== 'object' || !a || !b) return false;
  if (Array.isArray(a)) return Array.isArray(b) && a.length === b.length && a.every((v, i) => alike(v, b[i], NAMES, slack));
  const p = a as Record<string, unknown>, q = b as Record<string, unknown>;
  for (const key of new Set([...Object.keys(p), ...Object.keys(q)])) if (!skip.has(key) && !alike(p[key], q[key], NAMES, slack)) return false;
  return true;
}

/**
 * How many times larger b is than a when they look the same otherwise, wherever they are and however they are turned.
 * Null when they differ, so one cannot stand in for the other.
 */
export function sameLook(a: SlideElement, b: SlideElement): number | null {
  if (a.type !== b.type) return null;
  const k = a.w >= a.h ? b.w / a.w : b.h / a.h;
  if (!Number.isFinite(k) || k <= 0) return null;
  return alike(Math.abs(k - 1) < 1e-6 ? a : scaledCopy(a, k), b, PLACE, 0.02 * Math.max(1, k)) ? k : null;
}

/** Opacity of a colour paint, for elements recoloured by an animation. */
export const solidPaint = (color: string): Paint => ({ type: 'solid', color });
