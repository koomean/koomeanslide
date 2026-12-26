import { ink } from '../home/templates/kit';
import type { Color, Rect, SlideElement } from '../model/types';
import type { Beat } from './layouts';
import type { AiSlide, Item } from './read';
import type { Sheet } from './sheet';

const HUES: Color[] = ['@accent1', '@accent2', '@accent3', '@accent4', '@accent5', '@accent6'];
const lines = (...parts: string[]): string => parts.filter(Boolean).join('\n');
const both = (i: Item): string => lines(i.title && `**${i.title}**`, i.text);

/** Cycle, pyramid, funnel, venn or a matrix of four. */
export function drawDiagram(s: Sheet, a: AiSlide, box: Rect, mark: Color, radius: number): Beat[] {
  const items = a.items, kind = a.kind;
  if (/pyramid|funnel/.test(kind)) return layers(s, items, box, /funnel/.test(kind), mark);
  if (/venn/.test(kind) && items.length <= 3) return venn(s, items, box);
  if (/matrix|quadrant|swot/.test(kind) && items.length === 4) return matrix(s, items, box, radius);
  return cycle(s, items, box, a.icon, mark);
}

/** Text to the right of a drawing, one line of sight for each part. */
function layers(s: Sheet, items: Item[], box: Rect, funnel: boolean, mark: Color): Beat[] {
  const n = items.length, h = box.h / n, x = box.x;
  let wide = Math.min(520, box.h * 1.25), air = 16, words = both;
  const fitted = () => s.fit(items.map(i => ({ words: words(i), w: box.w - wide - 60, h: h - air })), { lh: 1.36 }, 28, 13);
  let size = fitted();
  // Many words get more room than the drawing, and at last the name goes in front of the text instead of above it.
  if (size < 17) air = 6;
  while (size < 17 && wide > 320) { wide -= 40; size = fitted(); }
  if (size < 17) { words = i => [i.title && `**${i.title}**`, i.text].filter(Boolean).join(' '); size = fitted(); }
  const side = x + wide + 60, tw = box.w - wide - 60, half = (t: number) => (funnel ? 1 - 0.66 * t : t) * (wide / 2), cx = x + wide / 2;
  return items.map((item, i) => {
    const y = box.y + i * h, a = half(i / n), b = half((i + 1) / n), fill = s.mix(mark, '@bg', funnel ? (i / n) * 0.6 : ((n - 1 - i) / n) * 0.6 * (n > 1 ? 1 : 0)), my = y + h / 2, edge = cx + (a + b) / 2;
    const shape = s.draw(`M${cx - a} ${y + 3}L${cx + a} ${y + 3}L${cx + b} ${y + h - 3}L${cx - b} ${y + h - 3}Z`, fill), els: SlideElement[] = [shape];
    els.push(s.say(String(i + 1), cx - 40, i || funnel ? y : y + h * 0.28, 80, { font: '@heading', size: Math.min(36, h * 0.38), weight: 700, color: s.on(fill), align: 'center', v: 'middle', lh: 1.1 }, i || funnel ? h : h * 0.7));
    els.push(s.line(edge + 10, my, side - 14, my, ink(s.mix('@text2', '@bg', 0.6), 1.5, { dash: 'dot' })), s.say(words(item), side, y, tw, { size, lh: 1.36, v: 'middle' }, h));
    return { els };
  });
}

function venn(s: Sheet, items: Item[], box: Rect): Beat[] {
  const n = items.length, r = n === 3 ? Math.min(box.h / 3.5, 150) : Math.min(box.h / 2.2, 180), cx = box.x + box.w / 2, cy = box.y + box.h / 2;
  const at: [number, number][] = n === 3 ? [[cx - r * 0.6, cy - r * 0.45], [cx + r * 0.6, cy - r * 0.45], [cx, cy + r * 0.55]] : [[cx - r * 0.62, cy], [cx + r * 0.62, cy]].slice(0, n) as [number, number][];
  const w = (box.w - 3.4 * r) / 2 - 20, place: Rect[] = [{ x: box.x, y: cy - r * 1.2, w, h: r * 1.6 }, { x: box.x + box.w - w, y: cy - r * 1.2, w, h: r * 1.6 }, { x: cx + r * 1.1, y: cy + r * 0.62, w: box.x + box.w - cx - r * 1.1, h: box.y + box.h - cy - r * 0.62 }];
  const size = s.fit(items.map((i, k) => ({ words: both(i), w: place[k].w, h: place[k].h })), { lh: 1.4 }, 28, 14);
  return items.map((item, i) => ({ els: [s.dot(at[i][0], at[i][1], r, HUES[i], { opacity: 0.72 }), s.say(both(item), place[i].x, place[i].y, place[i].w, { size, lh: 1.4, v: i < 2 ? 'middle' : 'top', align: i === 0 ? 'right' : 'left' }, place[i].h)] }));
}

function matrix(s: Sheet, items: Item[], box: Rect, radius: number): Beat[] {
  const gap = 16, w = (box.w - gap) / 2, h = (box.h - gap) / 2, size = s.fit(items.map(i => ({ words: both(i), w: w - 56, h: h - 40 })), { lh: 1.4 }, 28, 14);
  return items.map((item, i) => {
    const x = box.x + (i % 2) * (w + gap), y = box.y + Math.floor(i / 2) * (h + gap), hue = HUES[i];
    return { els: [s.round(x, y, w, h, radius, s.mix(hue, '@bg', 0.78)), s.rect(x, y + Math.min(radius, h / 4), 7, h - 2 * Math.min(radius, h / 4), hue), s.say(both(item), x + 30, y + 20, w - 56, { size, lh: 1.4 }, h - 40)] };
  });
}

function cycle(s: Sheet, items: Item[], box: Rect, icon: string, mark: Color): Beat[] {
  const n = items.length, r = Math.min(box.h / 2 - 46, 175), cx = box.x + box.w / 2, cy = box.y + box.h / 2, node = 38, turn = n % 2 && n > 1 ? -Math.PI / 2 : -Math.PI / 2 + Math.PI / n, angle = (i: number) => turn + (i / n) * 2 * Math.PI;
  if (s.has(icon)) s.icon(icon, cx - 48, cy - 48, 96, s.mix(mark, '@bg', 0.35), 1.6);
  // Words stand left or right of their point, or above and below for the ones in the middle.
  const spots = items.map((_, i) => { const x = cx + Math.cos(angle(i)) * r, y = cy + Math.sin(angle(i)) * r; return { x, y, right: Math.cos(angle(i)) > -0.05 }; });
  const wide = box.w / 2 - r - node - 24, high = Math.min(170, (box.h / Math.max(1, Math.ceil(n / 2))) - 8);
  const room = spots.map(p => { const w = p.right ? box.x + box.w - p.x - node - 18 : p.x - node - 18 - box.x; return { w: Math.max(200, Math.min(w, wide + r * 0.6, n > 5 ? 398 : 420)), h: high }; });
  let size = s.fit(items.map((i, k) => ({ words: both(i), ...room[k] })), { lh: 1.36 }, 27, 13);
  // Neighbours on one side share the height between their points.
  const at = (i: number) => Math.min(box.y + box.h - high / 2, Math.max(box.y + high / 2, spots[i].y)), tall = (i: number) => s.height(both(items[i]), room[i].w, { size, lh: 1.36 });
  while (size > 13 && items.some((_, i) => { const k = (i + 1) % n; return k !== i && spots[i].right === spots[k].right && (tall(i) + tall(k)) / 2 > Math.abs(at(i) - at(k)); })) size--;
  // Near the top and the bottom the arrows run past the side of a point, so tall words start further out.
  const reach = (i: number) => { const near = Math.max(0, Math.abs(at(i) - cy) - tall(i) / 2); return Math.max(node + 18, Math.sqrt(Math.max(0, r * r - near * near)) + 18 - Math.abs(spots[i].x - cx)); };
  return items.map((item, i) => {
    const p = spots[i], hue = mark, els: SlideElement[] = [], a = angle(i) + (node + 12) / r, b = angle(i + 1) - (node + 18) / r;
    if (n > 1 && b > a) els.push(s.draw(`M${cx + Math.cos(a) * r} ${cy + Math.sin(a) * r}A${r} ${r} 0 ${b - a > Math.PI ? 1 : 0} 1 ${cx + Math.cos(b) * r} ${cy + Math.sin(b) * r}`, undefined, { stroke: ink(s.mix(hue, '@bg', 0.45), 5) }), head(s, cx, cy, r, b, s.mix(hue, '@bg', 0.45)));
    els.push(s.dot(p.x, p.y, node, hue));
    els.push(s.has(item.icon) ? s.icon(item.icon, p.x - 20, p.y - 20, 40, s.on(hue), 2.1)! : s.say(String(i + 1), p.x - node, p.y - node, 2 * node, { font: '@heading', size: 34, weight: 700, color: s.on(hue), align: 'center', v: 'middle', lh: 1.1 }, 2 * node));
    const { w, h } = room[i], y = at(i) - h / 2;
    els.push(s.say(both(item), p.right ? p.x + reach(i) : p.x - reach(i) - w, y, w, { size, lh: 1.36, v: 'middle', align: p.right ? 'left' : 'right' }, h));
    return { els };
  });
}
/** The tip of an arrow that follows the circle. */
function head(s: Sheet, cx: number, cy: number, r: number, a: number, color: Color): SlideElement {
  const p = (angle: number, d: number) => `${cx + Math.cos(angle) * d} ${cy + Math.sin(angle) * d}`;
  return s.draw(`M${p(a + 13 / r, r)}L${p(a - 8 / r, r - 12)}L${p(a - 8 / r, r + 12)}Z`, color);
}
