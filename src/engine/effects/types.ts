import type { Animation, Color, Pt, Rect } from '../../model/types';
import type { PartialFrame } from '../frame';

export interface Label { en: string; th: string }

export interface EffectOption {
  key: string;
  kind: 'direction' | 'number' | 'color' | 'choice' | 'toggle';
  default: string | number | boolean;
  choices?: string[];
  min?: number; max?: number; step?: number;
  /** a length on the slide, which grows with the slide size */
  px?: true;
}

export interface EffectCtx {
  options: Animation['options'];
  /** Upright bounds of the element on the slide. */
  box: Rect;
  slide: { w: number; h: number };
  color(c: Color): string;
  /** position and number of text parts when split; 0 and 1 for the whole element */
  index: number;
  count: number;
  /** How far drawing (outline, shadow, glow) reaches outside `box`, px. Default 0. */
  ink?: number;
  /** Room to leave around the element's own box when clipping, px. Default 0. */
  pad?: Pt;
  /** Colours the element has right now, before this effect. */
  fill?: string;
  stroke?: string;
  text?: string;
  /** The element has an outline that can draw itself. */
  outline?: boolean;
  /** Besides its outline the element is one plain colour or empty, so the inside can fade separately. */
  plainFill?: boolean;
}

export interface EffectDef {
  id: string;
  cls: 'entrance' | 'emphasis' | 'exit';
  label: Label;
  /** lucide-react icon name, as in its `icons` export */
  icon: string;
  defaults: Partial<Animation>;
  options: EffectOption[];
  /** p is eased progress 0..1 (may overshoot). Entrance: 1 = at rest. Exit: 0 = at rest. Emphasis: 0 = at rest. */
  frame(p: number, ctx: EffectCtx): PartialFrame;
}
