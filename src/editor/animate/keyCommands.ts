/** Edits of keyframes that the time line and the inspector share. */
import type { Animation, AnimProp, Easing, Id, Keyframe, Track } from '../../model/types';
import { currentSlide, useEditor } from '../store';
import { editAnimations, placedOf, timelineOf, timingOf } from './facts';
import { editKeys, type KeyRef, reach, removeKeys, restValue, sameAt, sampleTrack, setKey, shareAt, shiftKeys } from './keys';
import { retime } from './moves';
import { type Moment, playhead, seek } from './preview';
import type { Slot } from './timing';
import { animUi, setAnimUi, toggleOpen } from './ui';

const themeNow = () => useEditor.getState().deck!.theme;
const slotOf = (id: Id): Slot | undefined => { const slide = currentSlide(); return slide && timingOf(slide).byId.get(id); };

/** Number of the step a slot plays in, as the playhead counts. */
export function stepOf(slot: Slot): number {
  const slide = currentSlide();
  if (!slide || slot.track[0] === 'm') return slot.step.index;
  const { steps, sequences } = timelineOf(slide);
  let at = steps.length;
  for (const s of sequences) { const i = s.steps.indexOf(slot.step); if (i >= 0) return at + i; at += s.steps.length; }
  return 0;
}

/** Where the playhead is inside an animation: ms from its start, never outside of a loop. */
export function insideAt(slot: Slot, at: Moment = playhead()): { ms: number; share: number; within: boolean } {
  const { anim } = slot, here = stepOf(slot) === at.step, raw = here ? at.ms - slot.start : 0;
  const share = shareAt(anim, raw);
  return { ms: Math.max(0, raw), share: share ?? (raw < 0 ? 0 : 1), within: here && share !== null };
}

const loops = (a: Animation): boolean => a.autoReverse || a.repeat.mode !== 'count' || a.repeat.count !== 1;
export function valueAt(anim: Animation, prop: AnimProp, share: number): number | string {
  const slide = currentSlide(), theme = themeNow(), track = anim.tracks?.find(t => t.prop === prop);
  return (track && sampleTrack(track, share, anim.easing, theme)) ?? restValue(prop, slide && placedOf(slide).get(anim.target)?.el, theme);
}

function setTracks(id: Id, change: (tracks: Track[], anim: Animation) => Track[], key?: string): void {
  editAnimations(slide => slide.animations.map(a => (a.id === id ? { ...a, tracks: change(a.tracks ?? [], a) } : a)), key);
}

/** Writes values at the playhead. Outside of the animation it gets longer, so the key lands exactly there. */
export function keyAtPlayhead(id: Id, values: Partial<Record<AnimProp, number | string>> | 'all', key?: string): void {
  const slot = slotOf(id), slide = currentSlide();
  if (!slot || !slide) return;
  const { anim, start } = slot, at = playhead(), here = stepOf(slot) === at.step;
  const room = here && !loops(anim) ? reach(anim, start, at.ms) : { start, duration: anim.duration, tracks: anim.tracks ?? [] };
  const share = here ? shareAt({ ...anim, duration: room.duration }, at.ms - room.start) ?? 1 : 0;
  const el = placedOf(slide).get(anim.target)?.el, theme = themeNow();
  const wanted = values === 'all' ? Object.fromEntries(room.tracks.map(t => [t.prop, sampleTrack(t, share, anim.easing, theme)!])) : values;
  let { tracks } = room;
  for (const [prop, value] of Object.entries(wanted) as [AnimProp, number | string][]) {
    if (share > 0.0005 && !tracks.some(t => t.prop === prop)) tracks = setKey(tracks, prop, 0, restValue(prop, el, theme));
    tracks = setKey(tracks, prop, share, value);
  }
  editAnimations(s => {
    const next = room.start === start && room.duration === anim.duration ? s.animations : retime(s, new Map([[id, { start: room.start, duration: room.duration }]]), timelineOf(s));
    return next.map(a => (a.id === id ? { ...a, tracks } : a));
  }, key);
  if (!key) setAnimUi({ keys: tracks.filter(t => t.prop in wanted).map(t => ({ anim: id, prop: t.prop, at: t.keys.find(k => sameAt(k.at, share))?.at ?? share })) });
}

/** Adds a key with the value the property has at that moment, so nothing moves until it is changed. */
export function addKeyAt(id: Id, prop: AnimProp, share: number): void {
  const slot = slotOf(id);
  if (!slot) return;
  const value = valueAt(slot.anim, prop, share);
  let at = share;
  setTracks(id, tracks => { const next = setKey(tracks, prop, share, value); at = next.find(t => t.prop === prop)!.keys.find(k => sameAt(k.at, share))!.at; return next; });
  setAnimUi({ keys: [{ anim: id, prop, at }] });
}
export function addProp(id: Id, prop: AnimProp): void {
  toggleOpen(id, true);
  const slot = slotOf(id);
  if (slot) setTracks(id, (tracks, a) => setKey(setKey(tracks, prop, 0, valueAt(a, prop, 0)), prop, 1, valueAt(a, prop, 1)));
}
export const removeProp = (id: Id, prop: AnimProp): void => {
  setTracks(id, tracks => tracks.filter(t => t.prop !== prop));
  setAnimUi({ keys: animUi().keys.filter(k => k.anim !== id || k.prop !== prop) });
};

const byAnim = (keys: readonly KeyRef[]): Map<Id, KeyRef[]> => {
  const out = new Map<Id, KeyRef[]>();
  for (const k of keys) out.set(k.anim, [...out.get(k.anim) ?? [], k]);
  return out;
};
export function removePickedKeys(): void {
  const groups = byAnim(animUi().keys);
  editAnimations(slide => slide.animations.map(a => (groups.has(a.id) ? { ...a, tracks: removeKeys(a.tracks ?? [], groups.get(a.id)!) } : a)));
  setAnimUi({ keys: [] });
}
export function changePickedKeys(change: (k: Keyframe, prop: AnimProp) => Keyframe, key?: string): void {
  const groups = byAnim(animUi().keys);
  editAnimations(slide => slide.animations.map(a => (groups.has(a.id) ? { ...a, tracks: editKeys(a.tracks ?? [], groups.get(a.id)!, change) } : a)), key);
}
/** Moves the picked keys in time. Pure, for a preview while dragging. */
export function movedKeys(anims: readonly Animation[], keys: readonly KeyRef[], ms: number): { anims: Animation[]; keys: KeyRef[] } {
  const groups = byAnim(keys), moved: KeyRef[] = [];
  const next = anims.map(a => {
    const refs = groups.get(a.id);
    if (!refs) return a;
    const { tracks, by } = shiftKeys(a.tracks ?? [], refs, ms / a.duration);
    moved.push(...refs.map(r => ({ ...r, at: Math.round(Math.min(1, Math.max(0, r.at + by)) * 1e5) / 1e5 })));
    return { ...a, tracks };
  });
  return { anims: next, keys: moved };
}
export function movePickedKeys(ms: number, key?: string): void {
  const slide = currentSlide();
  if (!slide || !ms) return;
  const made = movedKeys(slide.animations, animUi().keys, ms);
  editAnimations(() => made.anims, key);
  setAnimUi({ keys: made.keys });
}

/** Puts the playhead on the previous or next key of an animation and picks what is there. */
export function goToKey(id: Id, by: -1 | 1): void {
  const slot = slotOf(id);
  if (!slot) return;
  const { share } = insideAt(slot), all = [...new Set((slot.anim.tracks ?? []).flatMap(t => t.keys.map(k => k.at)))].sort((a, b) => a - b);
  const to = by > 0 ? all.find(a => a > share + 0.0005) : all.findLast(a => a < share - 0.0005);
  if (to !== undefined) pickKeysAt(slot, to);
}
export function pickKeysAt(slot: Slot, share: number): void {
  const { anim } = slot;
  setAnimUi({ keys: (anim.tracks ?? []).filter(t => t.keys.some(k => sameAt(k.at, share))).map(t => ({ anim: anim.id, prop: t.prop, at: t.keys.find(k => sameAt(k.at, share))!.at })) });
  seek(stepOf(slot), slot.start + share * anim.duration);
}
export const setPickedEasing = (easing: Easing | undefined): void => changePickedKeys(({ easing: _, ...k }) => (easing === undefined ? k : { ...k, easing }), 'anim-key-ease');
