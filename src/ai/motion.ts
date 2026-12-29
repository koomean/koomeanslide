import { effectsFor, PATH_PRESETS } from '../engine/presets';
import { repeatCount } from '../engine/schedule';
import { LOOP, type Key } from '../home/templates/kit';
import { startsAt } from '../home/templates/steps';
import type { Animation, Pt, SlideElement } from '../model/types';
import { parsePathData, toPathData } from '../render/pathdata';
import { has, keysOf, wayOf, within } from './extras';
import { isRaw, numberOf, words, type Raw } from './read';
import type { Sheet } from './sheet';

/* How the things an assistant places come, move and go. */

const effectName = (cls: 'entrance' | 'emphasis' | 'exit', v: unknown): string | undefined => { const key = words(v).toLowerCase().replace(/[^a-z]/g, ''); return key ? effectsFor(cls).find(e => e.id.toLowerCase() === key)?.id : undefined; };
const clickOf = (v: unknown): number => Math.min(99, Math.max(0, Math.round(numberOf(v) || 0)));

/** Movement written as a distance [dx, dy], as several places [[dx, dy], …], as the name of a ready-made path, or as an outline that starts where the thing rests. */
function moveOf(v: unknown): string | undefined {
  if (Array.isArray(v) && v.some(Array.isArray)) { const stops = v.filter(Array.isArray).slice(0, 200).map(p => `${numberOf(p[0])} ${numberOf(p[1])}`).filter((p, i) => i || p !== '0 0'); return stops.length ? `M0 0L${stops.join('L')}` : undefined; }
  if (Array.isArray(v) && v.length >= 2) return `M0 0L${numberOf(v[0])} ${numberOf(v[1])}`;
  const d = words(v), key = d.length < 30 ? d.toLowerCase().replace(/[^a-z]/g, '') : '', ready = PATH_PRESETS.find(p => p.id.toLowerCase() === key);
  if (ready) return toPathData([ready]);
  return d.length < 5000 && /^\s*m/i.test(d) && parsePathData(d)[0]?.nodes.length > 1 ? d : undefined;
}

/** Once around a point, as an outline that starts at the middle of a box. */
function orbitOf(box: { x: number; y: number; w: number; h: number }, v: unknown): string | undefined {
  if (!Array.isArray(v) || v.length < 2) return undefined;
  const cx = numberOf(v[0]) - box.x - box.w / 2, cy = numberOf(v[1]) - box.y - box.h / 2, k = 0.5523, at = (x: number, y: number) => `${(cx + x).toFixed(1)} ${(cy + y).toFixed(1)}`;
  if (Math.hypot(cx, cy) < 5) return undefined;
  let [x, y] = [-cx, -cy], d = 'M0 0';
  for (let i = 0; i < 4; i++) { const [p, q] = [-y, x]; d += `C${at(x + k * p, y + k * q)} ${at(p + k * x, q + k * y)} ${at(p, q)}`; [x, y] = [p, q]; }
  return d;
}

/** The same outline begun somewhere else, and where it ends. */
function begunAt(d: string, { x, y }: Pt): { d: string; end: Pt } {
  const [{ nodes, closed }] = parsePathData(d), by = (p: Pt): Pt => ({ x: p.x + x, y: p.y + y });
  const moved = nodes.map(({ hin, hout, ...n }) => ({ ...n, ...by(n), ...(hin && { hin: by(hin) }), ...(hout && { hout: by(hout) }) })), { x: ex, y: ey } = moved[closed ? 0 : moved.length - 1];
  return { d: toPathData([{ nodes: moved, closed }]), end: { x: ex, y: ey } };
}

/** How long it plays. What goes on until the slide ends keeps nothing waiting. */
const lasting = (a: Animation): number => (a.repeat.mode === 'until-slide-end' ? 0 : a.duration * (a.autoReverse ? 2 : 1) * repeatCount(a));

export interface Placed { el: SlideElement; r: Raw }
/** What happens at one moment of a slide: `at` ms after the click number `step`, on the slide or on the thing `on`. */
interface Act { step: number; on?: SlideElement; at: number; anim: Animation }

/** What one element does: first what is written in it, then each part of `then`, which goes on from where it stands. */
function actsOf(s: Sheet, { el, r }: Placed, named: Map<string, SlideElement>): Act[] {
  const acts: Act[] = [], later = (Array.isArray(r.then) ? r.then : [r.then]).filter(isRaw).slice(0, 40);
  let on: SlideElement | undefined, step = 0, over = 0;
  // How far paths and keyframes have led it. The engine adds the two up.
  let way: Pt = { x: 0, y: 0 }, keyed = way;
  for (const [i, p] of [r, ...later].entries()) {
    const lead = has(p, 'on') ? named.get(words(p.on)) : on, goesOn = i > 0 && lead === on, asked = has(p, 'step') || has(p, 'click') ? clickOf(p.step ?? p.click) : undefined;
    const n = Math.max(goesOn ? step : lead ? 1 : 0, asked ?? (goesOn ? step + 1 : i ? 1 : 0)), wait = within(p.delay, 0, 60_000, 0) + (goesOn && n === step ? over : 0);
    const { coming, again, orient } = wayOf(p), here = { x: el.x + way.x + keyed.x, y: el.y + way.y + keyed.y, w: el.w, h: el.h }, orbit = orbitOf(here, p.orbit), keys = keysOf(p.keys);
    const move = moveOf(p.move) ?? (i && (has(p, 'x') || has(p, 'y')) ? moveOf([within(p.x, -4000, 5000, here.x) - here.x, within(p.y, -4000, 5000, here.y) - here.y]) : undefined);
    const enter = effectName('entrance', p.in ?? p.enter ?? p.entrance) ?? (!i && n ? 'fade' : undefined), stress = effectName('emphasis', p.emphasis ?? (typeof p.effect === 'string' && !has(p, 'effects') ? p.effect : undefined)), loop = effectName('emphasis', p.loop), gone = effectName('exit', p.out ?? p.exit);
    // `ms` is the time of the first of these it does: come, move, stress.
    const ms = !orbit && (has(p, 'ms') || has(p, 'duration')) ? within(p.ms ?? p.duration, 50, 60_000, 600) : undefined, after = wait + (enter ? ms ?? 600 : 0), going = enter ? undefined : ms, beat = going && !move && !keys ? { ms: going } : {}, endless = p.loop === true;
    const act = (at: number, anim: Animation, click = { step: n, ...(lead && { on: lead }) }) => { acts.push({ ...click, at, anim }); over = Math.max(over, at + lasting(anim)); };
    on = lead; step = n; over = after;
    if (enter) act(wait, s.enter(el, enter, { ...coming, ...(ms !== undefined && { ms }) }));
    if (move) {
      const { d, end } = begunAt(move, way);
      act(after, s.move(el, d, { ...again, orient, ms: going ?? 1600, ...(endless && { repeat: LOOP, auto: true }) }));
      if (!again.auto && !endless) way = end;
    }
    if (orbit) act(wait, s.move(el, begunAt(orbit, way).d, { orient, ms: within(p.ms ?? p.duration, 500, 600_000, 12_000), ease: 'linear', repeat: LOOP }));
    if (keys) {
      act(after, s.keys(el, keys, { ...again, ms: within(p.keysMs, 50, 600_000, going ?? 1500), ...(endless && { repeat: LOOP }) }));
      const left = (list?: Key[]): number => Number(list?.at(again.auto ? 0 : -1)?.[1] ?? 0);
      keyed = { x: keyed.x + left(keys.x), y: keyed.y + left(keys.y) };
    }
    if (stress) act(after, s.stress(el, stress, { ...again, ...beat }));
    if (loop) act(after, s.stress(el, loop, { ...again, ...beat, repeat: LOOP }));
    const until = i ? 0 : clickOf(p.until);
    if (until > (lead ? 0 : n)) act(0, s.leave(el, gone ?? 'fadeOut', coming), { step: until });
    else if (gone) act(i ? over : Math.max(over, after + 1600), s.leave(el, gone, coming));
  }
  return acts;
}

/**
 * Gives things their motion. Those with `step` wait for a click: 1 for the first click, 2 for the next. `until` is the click that takes
 * them away, `on` names a thing that has to be clicked itself, and `then` lists what the same thing does later. What needs no click
 * begins `from` ms after the slide came.
 */
export function animate(s: Sheet, placed: Placed[], named: Map<string, SlideElement>, from: number): void {
  const layout = s.animations.splice(0), acts = placed.flatMap(p => actsOf(s, p, named)), own = acts.filter(a => !a.on), first = layout.findIndex(a => a.start.on === 'click');
  s.animations.splice(0);
  /** Every number that is used gets one click, also when numbers between them are left out. */
  const inTurn = (list: Act[], lead?: SlideElement): void => {
    let last = 0;
    for (const { step, at, anim } of list.sort((a, b) => a.step - b.step || a.at - b.at)) {
      if (step === last) startsAt(anim, at);
      else { anim.start = lead ? { on: 'object', elementId: lead.id } : { on: 'click' }; anim.delay = at; }
      s.animations.push(anim); last = step;
    }
  };
  // What needs no click comes before the clicks of the layout.
  s.animations.push(...(first < 0 ? layout : layout.slice(0, first)));
  for (const { step, at, anim } of own) if (!step) { startsAt(anim, from + at); s.animations.push(anim); }
  if (first >= 0) s.animations.push(...layout.slice(first));
  inTurn(own.filter(a => a.step));
  // Things that are clicked themselves have a sequence of their own each.
  for (const lead of new Set(acts.flatMap(a => a.on ?? []))) inTurn(acts.filter(a => a.on === lead), lead);
}
