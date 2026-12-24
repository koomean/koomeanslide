import type { Pt, TextSplit } from '../model/types';

/** How an element differs from its resting state at one moment. */
export interface Frame {
  visible: boolean;
  opacity: number;
  /** px, in the axes of the element's parent */
  x: number; y: number;
  /** Extra offset in percent of the element's (or text part's) own size. Left out means 0. */
  xPct?: number; yPct?: number;
  scaleX: number; scaleY: number;
  rotate: number; rotateX: number; rotateY: number;
  skewX: number; skewY: number;
  blur: number;
  brightness: number;
  saturate: number;
  /** CSS clip-path in percentages, with px added where the drawing sticks out of its box */
  clip?: string;
  /** 0..1 part of the outline that is drawn */
  draw?: number;
  fill?: string;
  stroke?: string;
  textColor?: string;
  /** em added */
  letterSpacing?: number;
  /** transform origin as fractions of the box */
  origin?: Pt;
  parts?: { by: TextSplit['by']; frames: Frame[] };
}
export type PartialFrame = Partial<Omit<Frame, 'parts'>>;

export const restFrame = (): Frame => ({
  visible: true, opacity: 1, x: 0, y: 0, scaleX: 1, scaleY: 1, rotate: 0, rotateX: 0, rotateY: 0,
  skewX: 0, skewY: 0, blur: 0, brightness: 1, saturate: 1,
});

/** Adds one effect on top of another: offsets add, factors multiply, clip and colours replace. Changes base. */
export function combine(base: Frame, add: PartialFrame): void {
  if (add.visible === false) base.visible = false;
  if (add.opacity !== undefined) base.opacity *= add.opacity;
  if (add.x !== undefined) base.x += add.x;
  if (add.y !== undefined) base.y += add.y;
  if (add.xPct !== undefined) base.xPct = (base.xPct ?? 0) + add.xPct;
  if (add.yPct !== undefined) base.yPct = (base.yPct ?? 0) + add.yPct;
  if (add.scaleX !== undefined) base.scaleX *= add.scaleX;
  if (add.scaleY !== undefined) base.scaleY *= add.scaleY;
  if (add.rotate !== undefined) base.rotate += add.rotate;
  if (add.rotateX !== undefined) base.rotateX += add.rotateX;
  if (add.rotateY !== undefined) base.rotateY += add.rotateY;
  if (add.skewX !== undefined) base.skewX += add.skewX;
  if (add.skewY !== undefined) base.skewY += add.skewY;
  if (add.blur !== undefined) base.blur += add.blur;
  if (add.brightness !== undefined) base.brightness *= add.brightness;
  if (add.saturate !== undefined) base.saturate *= add.saturate;
  if (add.draw !== undefined) base.draw = (base.draw ?? 1) * add.draw;
  if (add.letterSpacing !== undefined) base.letterSpacing = (base.letterSpacing ?? 0) + add.letterSpacing;
  if (add.clip !== undefined) base.clip = add.clip;
  if (add.fill !== undefined) base.fill = add.fill;
  if (add.stroke !== undefined) base.stroke = add.stroke;
  if (add.textColor !== undefined) base.textColor = add.textColor;
  if (add.origin !== undefined) base.origin = add.origin;
}
