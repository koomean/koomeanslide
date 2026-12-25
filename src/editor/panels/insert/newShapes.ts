import type { LineElement, SlideElement } from '../../../model/types';
import { makeLine, makeStroke, presetShape, solid } from '../../../model/factory';
import { SHAPES } from '../../../render/shapes';
import { tl, type Label } from '../../../ui/i18n';

/** Shapes that are only an outline by nature. */
const OPEN = new Set(['bracketLeft', 'bracketRight', 'braceLeft', 'braceRight']);

export function newShape(preset: string): SlideElement {
  const info = SHAPES.find(s => s.id === preset), aspect = info?.aspect;
  const long = 220, w = !aspect ? 260 : aspect >= 1 ? long : long * aspect, h = !aspect ? 170 : aspect >= 1 ? long / aspect : long;
  return presetShape(preset, 0, 0, Math.round(w), Math.round(h), {
    name: info ? tl(info.label) : 'Shape', ...(OPEN.has(preset) ? { fill: { type: 'none' }, stroke: makeStroke('@text', 5) } : { fill: solid('@accent1') }),
  });
}

export interface LineSample { id: string; label: Label; also: string; build(): LineElement }
const line = (over: Partial<LineElement> = {}, w = 280, h = 0) => makeLine({ x: 0, y: 0 }, { x: w, y: h }, over);
const curved = (over: Partial<LineElement> = {}): LineElement => ({ ...line(over, 280, 120), kind: 'curve', c1: { x: 140, y: 0 }, c2: { x: 140, y: 120 } });
const s = (width = 4, over = {}) => makeStroke('@text', width, { cap: 'round', join: 'round', ...over });

export const LINES: LineSample[] = [
  { id: 'line', label: { en: 'Line', th: 'เส้นตรง' }, also: 'divider rule เส้นคั่น', build: () => line() },
  { id: 'curveLine', label: { en: 'Curved line', th: 'เส้นโค้ง' }, also: 'curve arc bend wave', build: () => curved() },
  { id: 'dashed', label: { en: 'Dashed line', th: 'เส้นประ' }, also: 'dash broken', build: () => line({ stroke: s(4, { dash: 'dash', cap: 'butt' }) }) },
  { id: 'dotted', label: { en: 'Dotted line', th: 'เส้นจุด' }, also: 'dots', build: () => line({ stroke: s(5, { dash: 'dot' }) }) },
  { id: 'thick', label: { en: 'Thick line', th: 'เส้นหนา' }, also: 'bold bar แถบ', build: () => line({ stroke: s(12, { cap: 'butt' }) }) },
  { id: 'arrow', label: { en: 'Arrow', th: 'ลูกศร' }, also: 'point', build: () => line({ endHead: 'triangle' }) },
  { id: 'arrowOpen', label: { en: 'Open arrow', th: 'ลูกศรหัวเปิด' }, also: 'point', build: () => line({ endHead: 'arrow' }) },
  { id: 'arrowBoth', label: { en: 'Two-way arrow', th: 'ลูกศรสองทาง' }, also: 'double', build: () => line({ startHead: 'triangle', endHead: 'triangle' }) },
  { id: 'dots', label: { en: 'Line with dots', th: 'เส้นปลายจุด' }, also: 'circle node', build: () => line({ startHead: 'circle', endHead: 'circle' }) },
  { id: 'measure', label: { en: 'Measure', th: 'เส้นบอกขนาด' }, also: 'bar width dimension', build: () => line({ startHead: 'bar', endHead: 'bar' }) },
  { id: 'curve', label: { en: 'Curved arrow', th: 'ลูกศรโค้ง' }, also: 'curve flow', build: () => curved({ endHead: 'triangle' }) },
  { id: 'elbow', label: { en: 'Elbow connector', th: 'เส้นเชื่อมหักมุม' }, also: 'step flow diagram ผังงาน', build: () => line({ kind: 'elbow', endHead: 'triangle' }, 280, 120) },
  { id: 'elbowPlain', label: { en: 'Elbow line', th: 'เส้นหักมุม' }, also: 'step', build: () => line({ kind: 'elbow' }, 280, 120) },
];
