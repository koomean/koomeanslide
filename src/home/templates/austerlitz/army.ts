import { headingOn } from '../../../engine/path';
import type { Animation, Easing, GroupElement, Pt, ShapeElement, SlideElement } from '../../../model/types';
import { scaledCopy } from '../../../player/scale';
import { grouped, ink, lin, Page, solid, t, UNTIL_CLICK, type Key, type Play } from '../kit';
import { ALLIED, FRENCH, theme } from './map';

export type Arm = 'foot' | 'horse' | 'guard';
interface Unit { side: string; arm: Arm; x: number; y: number; /** degrees, 0 faces east */ turn: number }
/** Where a slide looks at the map: this map point at this slide point, k times as large. */
export interface Camera { x: number; y: number; atX: number; atY: number; k: number; unit: number }
export const WHOLE: Camera = { x: 0, y: 0, atX: 0, atY: 0, k: 1, unit: 1 };

/** What each unit is called in the timeline. */
const commander = (id: string): string => ({
  lannes: t('Lannes', 'ลาน'), murat: t('Murat', 'มูรา'), bernadotte: t('Bernadotte', 'แบร์นาดอต'), guard: t('Imperial Guard', 'กองทหารรักษาพระองค์'),
  vandamme: t('Vandamme', 'วองดาม'), sthilaire: t('St-Hilaire', 'แซงต์-อีแลร์'), legrand: t('Legrand', 'เลอกร็อง'), davout: t('Davout', 'ดาวู'),
  bagration: t('Bagration', 'บากราติออน'), constantine: t('Constantine', 'คอนสแตนติน'), liechtenstein: t('Liechtenstein', 'ลิกเตนสไตน์'),
  kollowrat: t('Kollowrat', 'คอลโลวรัท'), przyb: t('Przybyszewski', 'พชือบือเชฟสกี'), langeron: t('Langeron', 'ล็องเฌอรง'),
  dokhturov: t('Dokhturov', 'ดอคตูรอฟ'), kienmayer: t('Kienmayer', 'คีนไมเออร์'),
}[id] ?? id);
const unitName = (key: string): string => { const [id, i] = key.split('-'); return `${commander(id)} ${Number(i) + 1}`; };

const RAD = Math.PI / 180;
/** A turn between -90 and 90, because a unit looks the same from both ends. */
const flat = (deg: number): number => ((((deg + 90) % 180) + 180) % 180) - 90;
const place = (cam: Camera, x: number, y: number): Pt => ({ x: cam.atX + (x - cam.x) * cam.k, y: cam.atY + (y - cam.y) * cam.k });

export interface Order extends Pick<Play, 'on' | 'delay'> {
  to: [x: number, y: number];
  /** the way the line faces when it arrives, in degrees */
  face?: number;
  via?: [x: number, y: number][];
  ms?: number;
  gap?: number;
  ease?: Easing;
  /** delay between one unit and the next */
  ripple?: number;
}

/** Both armies across the whole deck. Every slide starts where the last one ended, so the battle never jumps. */
export class Field {
  private readonly units = new Map<string, Unit>();
  private drawn = new Map<string, { el: ShapeElement; from: Pt; base: number; offset: Pt }>();
  private page!: Page;
  /** Flashes and arrows of the phase that is playing. */
  private passing: SlideElement[] = [];
  private cam: Camera = WHOLE;

  /** A line of n units, `gap` apart, across the way it faces. */
  raise(name: string, n: number, side: string, arm: Arm | Arm[], at: [number, number], face: number, gap = 23): void {
    this.slots(at, face, n, gap).forEach((p, i) => this.units.set(`${name}-${i}`, { side, arm: Array.isArray(arm) ? arm[i] : arm, ...p, turn: flat(face) }));
  }
  private slots([x, y]: [number, number], face: number, n: number, gap: number): Pt[] {
    return Array.from({ length: n }, (_, i) => { const d = (i - (n - 1) / 2) * gap; return { x: x - Math.sin(face * RAD) * d, y: y + Math.cos(face * RAD) * d }; });
  }

  /** Draws every unit where it stands now. */
  deploy(page: Page, cam: Camera, leaveOut: string[] = []): void {
    this.page = page; this.cam = cam; this.drawn = new Map(); this.passing = [];
    for (const [id, u] of this.units) {
      if (leaveOut.some(name => id.startsWith(`${name}-`))) { this.units.delete(id); continue; }
      const c = place(cam, u.x, u.y), k = cam.unit, w = 11 * k, h = 20 * k;
      const fill = u.arm === 'horse' ? lin(28, [0, u.side], [0.36, u.side], [0.36, '#ffffff'], [0.64, '#ffffff'], [0.64, u.side], [1, u.side]) : solid(u.side);
      const el = page.rect(c.x - w / 2, c.y - h / 2, w, h, fill, { name: unitName(id), rotation: u.turn, stroke: ink(u.arm === 'guard' ? '@accent3' : '#ffffff', (u.arm === 'guard' ? 2 : 1.3) * k, { join: 'miter' }) }, id);
      this.drawn.set(id, { el, from: { x: u.x, y: u.y }, base: u.turn, offset: { x: 0, y: 0 } });
    }
  }
  members(name: string): string[] { return [...this.drawn.keys()].filter(id => id.startsWith(`${name}-`)); }
  elements(...namesOf: string[]): SlideElement[] { return namesOf.flatMap(n => this.members(n)).map(id => this.drawn.get(id)!.el); }

  /** Sends a line somewhere. Units leave one after the other and keep their order. */
  march(name: string, { to, face, via = [], ms = 5000, gap = 23, ease = 'sineInOut', ripple = 110, on, delay = 0 }: Order): Animation {
    const ids = this.members(name), k = this.cam.k, here = this.units.get(ids[Math.floor(ids.length / 2)])!;
    const last = via.at(-1) ?? [here.x, here.y], course = Math.atan2(to[1] - last[1], to[0] - last[0]) / RAD;
    let toward = face ?? course;
    if (Math.cos((toward - course) * RAD) < 0) toward += 180; // giving ground: walk backward, still facing the enemy
    const spots = this.slots(to, face ?? course, ids.length, gap);
    let first: Animation | undefined;
    // The line keeps its order from one flank to the other, whichever way it turns.
    const order = [...ids].sort((a, b) => { const p = this.units.get(a)!, q = this.units.get(b)!, sx = spots.at(-1)!.x - spots[0].x, sy = spots.at(-1)!.y - spots[0].y; return (p.x - q.x) * sx + (p.y - q.y) * sy; });
    order.forEach((id, i) => {
      const unit = this.units.get(id)!, mark = this.drawn.get(id)!, spot = spots[i], lane = { x: (spot.x - to[0]) * 0.7, y: (spot.y - to[1]) * 0.7 };
      const stops: Pt[] = [{ x: unit.x, y: unit.y }, ...via.map(([x, y]) => ({ x: x + lane.x, y: y + lane.y })), spot], rel = stops.map(p => ({ x: (p.x - mark.from.x) * k, y: (p.y - mark.from.y) * k }));
      const play: Play = { on: first ?? on, delay: first ? i * ripple : delay, ms: ms - i * ripple * 0.5, ease };
      const orient = mark.base === 0, made = this.page.move(mark.el, course2path(rel, unit.turn, toward), { ...play, orient });
      first ??= made;
      if (!orient) {
        const at = (u: number) => headingOn(made.path!, u), begin = at(0), keys: Key[] = [];
        let turned = 0, before = begin;
        for (let s = 0; s <= 8; s++) { const now = at(eased(s / 8)); turned += ((((now - before) % 360) + 540) % 360) - 180; before = now; keys.push([s / 8, turned]); }
        this.page.keys(mark.el, { rotate: keys }, { ms: play.ms, on: made });
      }
      unit.x = spot.x; unit.y = spot.y; unit.turn = flat(toward);
    });
    return first!;
  }

  /** A fight between lines: units shake, flashes and smoke go on until the next click. */
  clash(at: [number, number], { on, delay = 0, size = 1, shake = [] }: { on?: Play['on']; delay?: number; size?: number; shake?: string[] }): void {
    const { page: p, cam } = this, c = place(cam, at[0], at[1]), k = cam.unit * size;
    const flash = p.shape('burst', c.x - 15 * k, c.y - 15 * k, 30 * k, 30 * k, '@accent3', { stroke: ink('#ffffff', 1.6 * k) }, { points: 9, inner: 0.5 });
    this.passing.push(flash);
    const shown = p.enter(flash, 'zoomIn', { on, delay, ms: 400 });
    p.keys(flash, { scale: [[0, 1], [0.3, 1.35, 'backOut'], [0.6, 0.85], [1, 1]], rotate: [[0, 0], [0.5, 24], [1, 0]] }, { on: shown, delay: 400, ms: 900, repeat: UNTIL_CLICK });
    [[-20, -6, 24], [16, -14, 28], [4, 12, 22], [-8, -24, 20]].forEach(([dx, dy, r], i) => {
      const puff = p.dot(c.x + dx * k, c.y + dy * k, r * k, { type: 'radial', cx: 0.5, cy: 0.5, r: 0.5, stops: [{ at: 0, color: '#ffffffe6' }, { at: 0.45, color: '#f3f4f4a8' }, { at: 1, color: '#eef0f000' }] });
      p.enter(puff, 'appear', { on: shown, delay: 250 + i * 420 });
      p.keys(puff, { opacity: [[0, 0], [0.25, 1, 'sineOut'], [1, 0]], scale: [[0, 0.5], [1, 1.7, 'quadOut']], y: [[0, 0], [1, -22 * k]], x: [[0, 0], [1, (i % 2 ? 12 : -8) * k]] }, { on: shown, delay: 250 + i * 420, ms: 2100 + i * 170, repeat: UNTIL_CLICK });
    });
    this.elements(...shake).forEach((el, i) => p.stress(el, 'shake', { on: shown, delay: (i % 4) * 90, ms: 700, repeat: UNTIL_CLICK, options: { amount: 2 + cam.unit, axis: i % 2 ? 'vertical' : 'horizontal' } }));
  }

  /** The stroke of a plan: an arrow that draws itself over the map and fades at the next click. */
  arrow(points: [a: [number, number], c1: [number, number], c2: [number, number], b: [number, number]], side: string, play: Play = {}): SlideElement {
    const [a, c1, c2, b] = points.map(q => place(this.cam, q[0], q[1]));
    const arrow = sweep(this.page, a, c1, c2, b, side, play);
    this.passing.push(arrow);
    return arrow;
  }

  /** Clears the arrows and flashes of the last phase. The first of them starts the next one when `on` is a click. */
  calm(on: Play['on']): Animation {
    const [first, ...rest] = this.passing.splice(0);
    const start = this.page.leave(first, 'fadeOut', { on, ms: 500 });
    for (const el of rest) this.page.leave(el, 'fadeOut', { on: start, ms: 500 });
    return start;
  }
}

const eased = (u: number): number => 0.5 - Math.cos(Math.PI * u) / 2;

function sweep(p: Page, a: Pt, c1: Pt, c2: Pt, b: Pt, side: string, play: Play): SlideElement {
  const arrow = p.line(a.x, a.y, b.x, b.y, ink(side, 7), { kind: 'curve', endHead: 'triangle', opacity: 0.45 });
  arrow.c1 = { x: c1.x - arrow.x, y: c1.y - arrow.y }; arrow.c2 = { x: c2.x - arrow.x, y: c2.y - arrow.y };
  p.enter(arrow, 'draw', { ms: 1700, ease: 'cubicInOut', ...play });
  return arrow;
}

/** A path through points that leaves the way the unit faces and arrives facing `end`. */
function course2path(points: Pt[], startDeg: number, endDeg: number): string {
  const n = points.length, dir = (deg: number): Pt => ({ x: Math.cos(deg * RAD), y: Math.sin(deg * RAD) }), gapOf = (i: number) => Math.hypot(points[i + 1].x - points[i].x, points[i + 1].y - points[i].y);
  let start = dir(startDeg);
  if (start.x * (points[1].x - points[0].x) + start.y * (points[1].y - points[0].y) < 0) start = { x: -start.x, y: -start.y };
  const tangents = points.map((_, i): Pt => {
    if (i === 0) return start;
    if (i === n - 1) return dir(endDeg);
    const dx = points[i + 1].x - points[i - 1].x, dy = points[i + 1].y - points[i - 1].y, l = Math.hypot(dx, dy) || 1;
    return { x: dx / l, y: dy / l };
  });
  return `M${points[0].x} ${points[0].y}` + points.slice(1).map((q, i) => {
    const l = gapOf(i) * 0.36, p = points[i], u = tangents[i], v = tangents[i + 1];
    return `C${p.x + u.x * l} ${p.y + u.y * l} ${q.x - v.x * l} ${q.y - v.y * l} ${q.x} ${q.y}`;
  }).join('');
}

/** Something drawn in map units, as one element where the camera sees it. */
export function mapped(page: Page, cam: Camera, key: string, draw: (p: Page) => void): GroupElement {
  const inner = new Page(theme);
  draw(inner);
  const whole = scaledCopy(grouped(inner.elements), cam.k);
  return page.add({ ...whole, x: whole.x - cam.x * cam.k + cam.atX, y: whole.y - cam.y * cam.k + cam.atY }, key);
}

export { ALLIED, FRENCH };
