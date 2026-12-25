/** Keyframe tracks: reading, writing, and turning a change made on the canvas into keys. Pure. */
import { mixColor, paintColor, resolveColor } from '../../model/color';
import { ease } from '../../engine';
import { apply, IDENTITY, type Mat } from '../../model/transform';
import type { Animation, AnimProp, Easing, Id, Keyframe, SlideElement, Theme, Track } from '../../model/types';

/** A key is known by its place, because two keys of one track never share a time. */
export interface KeyRef { anim: Id; prop: AnimProp; at: number }
export const keyName = (k: KeyRef): string => `${k.anim}|${k.prop}|${k.at.toFixed(5)}`;
const SAME = 0.0005;
export const sameAt = (a: number, b: number): boolean => Math.abs(a - b) < SAME;
const place = (at: number): number => Math.round(Math.min(1, Math.max(0, at)) * 1e5) / 1e5;

export const COLOR_PROPS: ReadonlySet<AnimProp> = new Set(['fill', 'stroke', 'textColor']);
const FACTORS: ReadonlySet<AnimProp> = new Set(['scale', 'scaleX', 'scaleY', 'opacity', 'brightness', 'saturate', 'draw']);

/** What a property is while nothing animates it. */
export function restValue(prop: AnimProp, el: SlideElement | undefined, theme: Theme): number | string {
  if (!COLOR_PROPS.has(prop)) return FACTORS.has(prop) ? 1 : 0;
  if (prop === 'fill') return el && 'fill' in el ? paintColor(theme, el.fill, '#245beb') : '#245beb';
  if (prop === 'stroke') return el && 'stroke' in el && el.stroke ? paintColor(theme, el.stroke.paint, '#16233a') : '#16233a';
  const text = el && (el.type === 'text' || el.type === 'shape') ? el.text : undefined;
  return resolveColor(theme, text?.paragraphs[0]?.runs[0]?.style?.color ?? text?.style.color ?? '@text');
}

export const sortKeys = (keys: Keyframe[]): Keyframe[] => keys.toSorted((a, b) => a.at - b.at);

/** Value of a track at a share of the duration, the same way the engine reads it. */
export function sampleTrack(track: Pick<Track, 'keys'>, at: number, fallback: Easing, theme: Theme): number | string | undefined {
  const keys = sortKeys(track.keys);
  if (!keys.length) return undefined;
  const next = keys.findIndex(k => k.at > at);
  if (next === 0) return keys[0].value;
  if (next < 0) return keys.at(-1)!.value;
  const a = keys[next - 1], b = keys[next], t = ease(b.easing ?? fallback, (at - a.at) / (b.at - a.at));
  return typeof a.value === 'number' && typeof b.value === 'number' ? a.value + (b.value - a.value) * t
    : mixColor(resolveColor(theme, String(a.value)), resolveColor(theme, String(b.value)), t);
}

const round = (v: number | string): number | string => (typeof v === 'number' ? Math.round(v * 1000) / 1000 + 0 : v);

/** Writes one key. A key at the same time is replaced and keeps its easing. */
export function setKey(tracks: Track[], prop: AnimProp, at: number, value: number | string, easing?: Easing): Track[] {
  const key: Keyframe = { at: place(at), value: round(value) };
  const track = tracks.find(t => t.prop === prop);
  const old = track?.keys.find(k => sameAt(k.at, key.at));
  if (easing ?? old?.easing) key.easing = easing ?? old!.easing;
  if (!track) return [...tracks, { prop, keys: [key] }];
  return tracks.map(t => (t === track ? { prop, keys: sortKeys([...t.keys.filter(k => k !== old), key]) } : t));
}
export function removeKeys(tracks: Track[], refs: readonly Pick<KeyRef, 'prop' | 'at'>[]): Track[] {
  return tracks.map(t => {
    const gone = refs.filter(r => r.prop === t.prop);
    return gone.length ? { ...t, keys: t.keys.filter(k => !gone.some(g => sameAt(g.at, k.at))) } : t;
  }).filter(t => t.keys.length);
}
export function editKeys(tracks: Track[], refs: readonly Pick<KeyRef, 'prop' | 'at'>[], change: (k: Keyframe, prop: AnimProp) => Keyframe): Track[] {
  return tracks.map(t => {
    const hit = refs.filter(r => r.prop === t.prop);
    return hit.length ? { ...t, keys: t.keys.map(k => (hit.some(h => sameAt(h.at, k.at)) ? change(k, t.prop) : k)) } : t;
  });
}
/** Moves keys by a share of the duration. The group stops at the ends together; a key that lands on another replaces it. */
export function shiftKeys(tracks: Track[], refs: readonly Pick<KeyRef, 'prop' | 'at'>[], by: number): { tracks: Track[]; by: number } {
  if (!refs.length) return { tracks, by: 0 };
  const lowest = Math.min(...refs.map(r => r.at)), highest = Math.max(...refs.map(r => r.at));
  const step = Math.min(1 - highest, Math.max(-lowest, by));
  return {
    by: step,
    tracks: tracks.map(t => {
      const hit = refs.filter(r => r.prop === t.prop), moving = (k: Keyframe) => hit.some(h => sameAt(h.at, k.at));
      if (!hit.length) return t;
      const moved = t.keys.filter(moving).map(k => ({ ...k, at: place(k.at + step) }));
      return { ...t, keys: sortKeys([...t.keys.filter(k => !moving(k) && !moved.some(m => sameAt(m.at, k.at))), ...moved]) };
    }),
  };
}

/* ------------------------------------------------------------------- time */

/**
 * Share of the duration that is showing `ms` after the start of the animation, or null outside of it.
 * Later passes and the way back show the same keys.
 */
export function shareAt(anim: Pick<Animation, 'duration' | 'autoReverse' | 'repeat'>, ms: number): number | null {
  const { duration, autoReverse, repeat } = anim, cycle = duration * (autoReverse ? 2 : 1);
  if (ms < 0 || duration <= 0) return null;
  const total = repeat.mode === 'count' ? cycle * (repeat.count || 1) : Infinity;
  if (ms > total + 0.5) return null;
  const local = ms >= total ? total - Math.max(0, Math.ceil(total / cycle - 1e-9) - 1) * cycle : ms % cycle;
  return local > duration ? 1 - (local - duration) / duration : local / duration;
}

/** Makes room for a key outside the present duration. Keys keep their moment in time. Animations that loop stay as they are. */
export function reach(anim: Animation, start: number, ms: number): { start: number; duration: number; tracks: Track[] } {
  const tracks = anim.tracks ?? [], end = start + anim.duration;
  const from = Math.min(start, ms), to = Math.max(end, ms), duration = Math.max(1, to - from);
  if (from === start && to === end) return { start, duration: anim.duration, tracks };
  return { start: from, duration, tracks: tracks.map(t => ({ ...t, keys: t.keys.map(k => ({ ...k, at: place((start + k.at * anim.duration - from) / duration) })) })) };
}

/* -------------------------------------------------------------- recording */

/** Fields of an element that recording can turn into keys. */
const RECORDED = ['x', 'y', 'w', 'h', 'rotation', 'opacity'] as const;
const same = (a: unknown, b: unknown): boolean => a === b || JSON.stringify(a) === JSON.stringify(b);
const plainColor = (el: SlideElement, key: 'fill' | 'stroke'): string | undefined => {
  const paint = key === 'fill' ? ('fill' in el ? el.fill : undefined) : 'stroke' in el ? el.stroke?.paint : undefined;
  return paint?.type === 'solid' ? paint.color : undefined;
};

/**
 * What changed between two versions of an element, as differences to an animated state: offsets and turns add, the rest multiply,
 * colours replace. Null when nothing that can be animated changed. `parent` is the matrix of the groups around it, because
 * offsets are measured along the slide. A group fits itself around a child that moves, so its matrix can differ afterwards.
 */
export function changeOf(before: SlideElement, now: SlideElement, parent: Mat = IDENTITY, theme?: Theme, parentNow: Mat = parent): Partial<Record<AnimProp, number | string>> | null {
  if (before.type !== now.type) return null;
  const out: Partial<Record<AnimProp, number | string>> = {};
  if (parent !== parentNow || RECORDED.some(k => Math.abs(before[k] - now[k]) > 1e-6)) {
    const from = apply(parent, { x: before.x + before.w / 2, y: before.y + before.h / 2 }), to = apply(parentNow, { x: now.x + now.w / 2, y: now.y + now.h / 2 });
    if (Math.abs(to.x - from.x) > 0.01) out.x = to.x - from.x;
    if (Math.abs(to.y - from.y) > 0.01) out.y = to.y - from.y;
    const turn = ((((now.rotation - before.rotation) % 360) + 540) % 360) - 180;
    if (Math.abs(turn) > 0.01) out.rotate = turn;
    let kx = before.w > 0.5 ? now.w / before.w : 1, ky = before.h > 0.5 ? now.h / before.h : 1;
    if (Math.abs(kx - 1) > 0.002 || Math.abs(ky - 1) > 0.002) {
      const quarter = Math.abs(before.rotation % 180);
      // Animated scaling happens along the slide. On a turned box only quarter turns can keep width and height apart.
      if (Math.abs(quarter - 90) < 0.5) [kx, ky] = [ky, kx];
      else if (quarter > 0.5 && quarter < 179.5) kx = ky = Math.sqrt(kx * ky);
      if (Math.abs(kx - ky) < 0.004) out.scale = (kx + ky) / 2; else { out.scaleX = kx; out.scaleY = ky; }
    }
    if (Math.abs(now.opacity - before.opacity) > 0.001) out.opacity = before.opacity > 0.001 ? now.opacity / before.opacity : now.opacity;
  }
  const colour = (key: 'fill' | 'stroke') => {
    const a = plainColor(before, key), b = plainColor(now, key);
    if (a !== undefined && b !== undefined && a !== b) out[key] = theme ? resolveColor(theme, b) : b;
  };
  colour('fill'); colour('stroke');
  return Object.keys(out).length ? out : null;
}

/** Text that was typed or restyled. Text that only grew with its box while resizing does not count. */
function textEdited(before: SlideElement, now: SlideElement): boolean {
  const a = 'text' in before ? before.text : undefined, b = 'text' in now ? now.text : undefined;
  if (same(a, b)) return false;
  const words = (t: typeof a) => t?.paragraphs.map(p => p.runs.map(r => r.text).join('')).join('\n');
  return words(a) !== words(b) || Math.abs(before.w - now.w) < 0.01;
}

/** True when something changed that recording cannot express, such as the text or the picture. Such edits stay ordinary edits. */
export function changesOther(before: SlideElement, now: SlideElement): boolean {
  if (textEdited(before, now)) return true;
  const skip = new Set<string>([...RECORDED, 'fill', 'stroke', 'a', 'b', 'c1', 'c2', 'children', 'text']);
  const keys = new Set([...Object.keys(before), ...Object.keys(now)] as (keyof SlideElement)[]);
  for (const k of keys) if (!skip.has(k) && !same(before[k], now[k])) return true;
  const strokeWidth = (e: SlideElement) => ('stroke' in e && e.stroke ? { ...e.stroke, paint: 0 } : 0);
  return !same(strokeWidth(before), strokeWidth(now));
}

/**
 * Writes a change as keys at a share of the duration. A property that was not animated yet also gets a key at the start with its
 * resting value, so the element moves from where it was. `fresh` counts the change from rest instead of from the present value.
 */
export function record(anim: Animation, at: number, change: Partial<Record<AnimProp, number | string>>, rest: (p: AnimProp) => number | string, theme: Theme, fresh = false): Track[] {
  let tracks = anim.tracks ?? [];
  for (const [prop, by] of Object.entries(change) as [AnimProp, number | string][]) {
    const base = rest(prop), track = tracks.find(t => t.prop === prop);
    if (!track && at > SAME) tracks = setKey(tracks, prop, 0, base);
    const present = (!fresh && track && sampleTrack(track, at, anim.easing, theme)) ?? base;
    let value: number | string = by;
    if (typeof by === 'number' && typeof base === 'number') {
      const v = typeof present === 'number' ? present : base;
      value = FACTORS.has(prop) ? v * by : v + by;
      if (prop === 'opacity') value = Math.min(1, Math.max(0, value));
    }
    tracks = setKey(tracks, prop, at, value);
  }
  return tracks;
}
