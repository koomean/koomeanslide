import { useEffect, useRef, useState, type PointerEvent as ReactPointer, type RefObject } from 'react';
import type { Id } from '../../model/types';
import { t } from '../../ui';
import { beginGesture, cancelGesture, endGesture, setPanel, updateGesture, useEditor } from '../store';
import { pickAnims, pickFrom } from './commands';
import { type DragPlan, dragBars, type Grip } from './drag';
import { timingOf } from './facts';
import { movedKeys, stepOf } from './keyCommands';
import { keyName, type KeyRef, sameAt } from './keys';
import { seconds } from './labels';
import { barBox, type Row, type Section, snapTime } from './layout';
import { type Board, HEAD_H, sectionIn } from './board';
import type { Track } from './timing';
import { playhead } from './preview';
import { animUi, setAnimUi, toggleOpen } from './ui';
import type { AnimProp } from '../../model/types';

export interface DragView {
  /** sections stay where they were while something is dragged, and so do the bars that are not */
  sections: Section[];
  tracks: ReadonlyMap<Id, Track | null>;
  /** px on the board */
  guide: number | null;
  hint: { x: number; y: number; text: string };
  toNew: boolean;
  moving: boolean;
}
export interface Box { x: number; y: number; w: number; h: number }

interface Session {
  mode: 'bar' | 'key' | 'box';
  pointer: number;
  x: number; y: number;
  now: { clientX: number; clientY: number; alt: boolean; shift: boolean };
  going: boolean;
  touch: boolean;
  plan?: DragPlan;
  /** picks only this one when the pointer never moved */
  tap?(): void;
  keys?: { refs: KeyRef[]; lead: number; start: number };
  add?: boolean;
}

const EDGE = 34;
const tracksOf = (plan: DragPlan, over: Track | null): Map<Id, Track | null> => new Map(plan.timing.slots.map(s => [s.anim.id, plan.ids.includes(s.anim.id) && plan.grip === 'move' ? over : s.track]));

/** Every drag on the board: bars and their edges, keyframes, and the selection rectangle. */
export function useBoardPointer(scroller: RefObject<HTMLElement | null>, board: Board, rows: Row[]) {
  const [view, setView] = useState<DragView | null>(null), [box, setBox] = useState<Box | null>(null);
  const live = useRef({ board, rows }), session = useRef<Session | null>(null), frame = useRef(0);
  useEffect(() => { live.current = { board, rows }; });

  const laneX = (clientX: number): number => { const el = scroller.current!; return clientX - el.getBoundingClientRect().left - live.current.board.side + el.scrollLeft; };
  const laneY = (clientY: number): number => { const el = scroller.current!; return clientY - el.getBoundingClientRect().top - HEAD_H + el.scrollTop; };

  const stop = (cancel: boolean) => {
    const s = session.current;
    session.current = null;
    cancelAnimationFrame(frame.current);
    if (s?.going && s.mode !== 'box') { if (cancel) cancelGesture(); else endGesture(); }
    setView(null); setBox(null);
  };
  useEffect(() => {
    const key = (e: KeyboardEvent) => { if (e.key === 'Escape' && session.current?.going) { e.stopPropagation(); e.preventDefault(); stop(true); } };
    addEventListener('keydown', key, true);
    return () => { removeEventListener('keydown', key, true); if (session.current?.going) stop(true); };
  }, []);

  const loop = () => {
    const s = session.current, el = scroller.current;
    if (!s?.going || !el) return;
    // Near an edge the board scrolls on by itself.
    const r = el.getBoundingClientRect(), left = r.left + live.current.board.side, { clientX: x, clientY: y } = s.now;
    const sx = x > r.right - EDGE ? x - r.right + EDGE : x < left + EDGE ? x - left - EDGE : 0, sy = y > r.bottom - EDGE ? y - r.bottom + EDGE : y < r.top + HEAD_H + 12 ? y - r.top - HEAD_H - 12 : 0;
    if (sx) el.scrollLeft += Math.max(-24, Math.min(24, sx * 0.4));
    if (sy && s.mode === 'box') el.scrollTop += Math.max(-18, Math.min(18, sy * 0.4));
    apply(s);
    frame.current = requestAnimationFrame(loop);
  };

  let last = '';
  const apply = (s: Session) => {
    const x = laneX(s.now.clientX), y = laneY(s.now.clientY), print = `${x}|${y}|${s.now.alt}|${s.now.shift}`;
    if (print === last) return;
    last = print;
    if (s.mode === 'box') {
      const next = { x: Math.min(s.x, x), y: Math.min(s.y, y), w: Math.abs(x - s.x), h: Math.abs(y - s.y) };
      setBox(next);
      pickBox(next, s);
      return;
    }
    const hint = { x: s.now.clientX, y: s.now.clientY, text: '' };
    if (s.mode === 'key') { dragKeys(s, x, hint); return; }
    const plan = s.plan!, result = dragBars(plan, { dx: x - s.x, x, playhead: useEditor.getState().scrub ? playhead() : null, snap: !s.now.alt, stay: s.now.shift });
    updateGesture(deck => { const slide = deck.slides.find(d => d.id === plan.slide.id); if (slide) slide.animations = result.animations; });
    const target = plan.sections[result.step];
    hint.text = plan.grip === 'move' ? `${seconds(result.start)}` : t('{start} to {end}, {length}', '{start} ถึง {end} นาน {length}', { start: seconds(result.start), end: seconds(result.start + result.duration), length: seconds(result.duration) });
    setView({ sections: plan.sections, tracks: tracksOf(plan, result.over), guide: result.guide !== null && target ? target.x + result.guide * plan.scale : null, hint, toNew: !target, moving: plan.grip === 'move' });
  };

  const dragKeys = (s: Session, x: number, hint: DragView['hint']) => {
    const plan = s.plan!, slot = plan.timing.byId.get(plan.lead)!, home = sectionIn(plan.sections, slot.track), { refs, lead, start } = s.keys!;
    const others = [0, ...plan.timing.slots.filter(o => o.track === slot.track).flatMap(o => [o.start, o.end]),
      ...(slot.anim.tracks ?? []).flatMap(tr => tr.keys.filter(k => !refs.some(r => r.prop === tr.prop && sameAt(r.at, k.at))).map(k => slot.start + k.at * slot.anim.duration))];
    const at = playhead();
    if (useEditor.getState().scrub && at.step === stepOf(slot)) others.push(at.ms);
    const raw = start + (x - s.x) / plan.scale, snapped = snapTime(raw, s.now.alt ? [] : others, 7 / plan.scale, s.now.alt ? 10 : 100);
    const made = movedKeys(plan.slide.animations, refs, snapped.ms - start);
    updateGesture(deck => { const slide = deck.slides.find(d => d.id === plan.slide.id); if (slide) slide.animations = made.anims; });
    setAnimUi({ keys: made.keys });
    hint.text = seconds(slot.start + (made.keys[lead]?.at ?? 0) * slot.anim.duration);
    setView({ sections: plan.sections, tracks: tracksOf(plan, home.track), guide: snapped.guide === null ? null : home.x + snapped.guide * plan.scale, hint, toNew: false, moving: false });
  };

  const pickBox = (b: Box, s: Session) => {
    const { board: { sections, scale, rowH }, rows: list } = live.current, bars: Id[] = [], keys: KeyRef[] = [];
    for (let i = Math.max(0, Math.floor(b.y / rowH)); i < list.length && i * rowH < b.y + b.h; i++) {
      const row = list[i];
      if (row.kind === 'element' && row.open) continue;
      for (const slot of row.slots) {
        const section = sectionIn(sections, slot.track), { left, width } = barBox(slot, slot.anim, section, scale), x = section.x + left;
        if (row.kind !== 'prop') { if (x < b.x + b.w && x + Math.max(4, width) > b.x) bars.push(slot.anim.id); continue; }
        for (const k of slot.anim.tracks?.find(tr => tr.prop === row.prop)?.keys ?? []) {
          const kx = x + k.at * slot.anim.duration * scale;
          if (kx > b.x && kx < b.x + b.w) keys.push({ anim: slot.anim.id, prop: row.prop, at: k.at });
        }
      }
    }
    const before = s.add ? s.plan!.ids : [];
    if (keys.length && !bars.length) { pickAnims([...new Set(keys.map(k => k.anim))], { keys: true }); setAnimUi({ keys }); return; }
    const next = [...new Set([...before, ...bars])], now = useEditor.getState().selectedAnims;
    if (next.join() !== now.join() || animUi().keys.length) pickAnims(next);
  };

  const down = (e: ReactPointer) => {
    const target = e.target as Element, { board: b, rows: list } = live.current;
    if (e.button === 2) { const id = target.closest<HTMLElement>('[data-bar]')?.dataset.bar; if (id && !useEditor.getState().selectedAnims.includes(id)) pickAnims([id]); return; }
    if (e.button || !e.isPrimary || target.closest('.an-ruler, .an-fold')) return;
    const el = scroller.current!;
    // Focus for the keyboard, without the ring that keyboard users need.
    el.dataset.quiet = '';
    el.focus({ preventScroll: true });
    const touch = e.pointerType === 'touch', picked = useEditor.getState().selectedAnims, slide = b.slide, timing = timingOf(slide);
    const base = { pointer: e.pointerId, x: laneX(e.clientX), y: laneY(e.clientY), now: { clientX: e.clientX, clientY: e.clientY, alt: e.altKey, shift: false }, going: false, touch };
    const plan = (lead: Id, ids: readonly Id[], grip: Grip): DragPlan => ({ grip, slide, timing, sections: b.sections, lead, ids, scale: b.scale });
    const order = [...new Set(list.flatMap(r => (r.kind === 'prop' || (r.kind === 'element' && r.open) ? [] : r.slots.map(s => s.anim.id))))];

    const name = target.closest<HTMLElement>('[data-name]')?.dataset.name;
    if (name) {
      const row = list.find(r => r.key === name);
      if (!row) return;
      const ids = row.slots.map(s => s.anim.id);
      if (row.kind === 'element' && !row.alone) pickAnims(e.shiftKey || e.ctrlKey || e.metaKey ? [...new Set([...picked, ...ids])] : ids); else pickFrom(order, ids[0], e);
      setPanel({ inspector: 'animate' });
      return;
    }
    const key = target.closest<HTMLElement>('[data-key]')?.dataset.key;
    if (key) {
      const [anim, prop, at] = key.split('|') as [Id, AnimProp, string], ref: KeyRef = { anim, prop, at: Number(at) }, now = animUi().keys, had = now.some(k => keyName(k) === keyName(ref));
      const many = e.shiftKey || e.ctrlKey || e.metaKey, refs = many ? (had ? now.filter(k => keyName(k) !== keyName(ref)) : [...now, ref]) : had ? now : [ref];
      pickAnims([...new Set(refs.map(k => k.anim))], { keys: true });
      setAnimUi({ keys: refs });
      setPanel({ inspector: 'animate' });
      const slot = timing.byId.get(anim), lead = refs.findIndex(k => keyName(k) === keyName(ref));
      if (!slot || lead < 0) return;
      session.current = { ...base, mode: 'key', plan: plan(anim, [anim], 'move'), keys: { refs, lead, start: slot.start + ref.at * slot.anim.duration }, tap: had && !many ? () => setAnimUi({ keys: [ref] }) : undefined };
      return;
    }
    const id = target.closest<HTMLElement>('[data-bar]')?.dataset.bar;
    if (id) {
      const had = picked.includes(id), many = e.shiftKey || e.ctrlKey || e.metaKey, grip = ((target as HTMLElement).dataset.edge as Grip | undefined) ?? 'move';
      // One finger scrolls the board. Only a bar that is already picked follows it.
      if (touch && !had) { session.current = { ...base, mode: 'bar', tap: () => { pickAnims([id]); setPanel({ inspector: 'animate' }); } }; return; }
      if (!had || many) pickFrom(order, id, e);
      setPanel({ inspector: 'animate' });
      const ids = useEditor.getState().selectedAnims;
      if (ids.includes(id)) session.current = { ...base, mode: 'bar', plan: plan(id, ids, grip), tap: had && !many ? () => pickAnims([id]) : undefined };
      return;
    }
    const add = e.shiftKey || e.ctrlKey || e.metaKey;
    session.current = { ...base, mode: 'box', add, plan: plan('', picked, 'move'), tap: add ? undefined : () => pickAnims([]) };
  };

  const move = (e: ReactPointer) => {
    const s = session.current;
    if (!s || e.pointerId !== s.pointer) return;
    s.now = { clientX: e.clientX, clientY: e.clientY, alt: e.altKey, shift: e.shiftKey };
    if (s.going || (s.touch && (s.mode === 'box' || !s.plan))) return;
    if (Math.hypot(laneX(e.clientX) - s.x, laneY(e.clientY) - s.y) < (s.touch ? 7 : 3)) return;
    s.going = true;
    scroller.current?.setPointerCapture(e.pointerId);
    if (s.mode !== 'box') beginGesture();
    frame.current = requestAnimationFrame(loop);
  };
  const up = (e: ReactPointer) => {
    const s = session.current;
    if (!s || e.pointerId !== s.pointer) return;
    if (s.going) { s.now = { ...s.now, clientX: e.clientX, clientY: e.clientY }; apply(s); stop(false); return; }
    const still = Math.hypot(laneX(e.clientX) - s.x, laneY(e.clientY) - s.y) < 10;
    session.current = null;
    if (still) s.tap?.();
  };
  const double = (e: React.MouseEvent) => {
    const id = (e.target as Element).closest<HTMLElement>('[data-bar]')?.dataset.bar;
    if (id && timingOf(live.current.board.slide).byId.get(id)?.anim.cls === 'keyframes') toggleOpen(id);
  };
  return { view, box, handlers: { onPointerDown: down, onPointerMove: move, onPointerUp: up, onPointerCancel: () => stop(true), onDoubleClick: double } };
}
