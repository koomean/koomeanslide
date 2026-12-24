import { EXIT_OF } from '../../engine/presets';
import type { Animation, AnimClass } from '../../model/types';

/* PowerPoint's numbered effects, by class, and what they become here. */

type Options = Animation['options'];
interface Rule {
  id: string;
  /** What PowerPoint calls it, for the note shown when it is not the same effect. */
  name: string;
  /** false when only the general character is kept */
  same?: boolean;
  options?: (subtype: number, exit: boolean) => Options;
  /** keep the effect's own easing instead of PowerPoint's */
  ownEasing?: boolean;
}

const SIDE: Record<number, string> = {
  1: 'up', 2: 'right', 4: 'down', 8: 'left', 3: 'upRight', 9: 'upLeft', 6: 'downRight', 12: 'downLeft',
};
const OPPOSITE: Record<string, string> = { up: 'down', down: 'up', left: 'right', right: 'left' };
const straight = (subtype: number, fallback: string): string => {
  const side = SIDE[subtype] ?? fallback;
  return OPPOSITE[side] ? side : side.startsWith('up') ? 'up' : 'down';
};

const from = (fallback: string) => (subtype: number): Options => ({ direction: SIDE[subtype] ?? fallback });
const fromSide = (fallback: string) => (subtype: number): Options => ({ direction: straight(subtype, fallback) });
const iris = (shape: string) => (subtype: number, exit: boolean): Options => ({ shape, direction: (subtype === 32) !== exit ? 'out' : 'in' });
const bars = (count: number) => (subtype: number): Options => ({ axis: subtype === 5 ? 'vertical' : 'horizontal', count });
const SPLITS: Record<number, string> = { 21: 'verticalIn', 37: 'verticalOut', 26: 'horizontalIn', 42: 'horizontalOut' };
/** Something that closes towards the middle is an opening from the middle played backwards. */
const flipSplit = (mode: string, exit: boolean) => (!exit ? mode : mode.endsWith('In') ? mode.replace('In', 'Out') : mode.replace('Out', 'In'));
const zoom = (subtype: number): Options => ({ from: subtype === 32 || subtype === 36 ? 4 : subtype === 288 ? 1.5 : subtype === 272 ? 0.7 : 0 });

/** Numbers shared by entrances and exits. */
const IN_OUT: Record<number, Rule> = {
  1: { id: 'appear', name: 'Appear', same: true },
  2: { id: 'flyIn', name: 'Fly', same: true, options: from('down') },
  3: { id: 'blinds', name: 'Blinds', same: true, options: bars(6) },
  4: { id: 'iris', name: 'Box', same: true, options: iris('box') },
  5: { id: 'checker', name: 'Checkerboard', same: true, options: subtype => ({ direction: subtype === 5 ? 'up' : 'left' }) },
  6: { id: 'iris', name: 'Circle', same: true, options: iris('circle') },
  7: { id: 'flyIn', name: 'Crawl', same: true, options: from('down') },
  8: { id: 'iris', name: 'Diamond', same: true, options: iris('diamond') },
  9: { id: 'dissolve', name: 'Dissolve', same: true },
  10: { id: 'fade', name: 'Fade', same: true },
  11: { id: 'appear', name: 'Flash Once' },
  12: { id: 'peekIn', name: 'Peek', same: true, options: fromSide('down') },
  13: { id: 'iris', name: 'Plus', options: iris('box') },
  14: { id: 'blinds', name: 'Random Bars', options: bars(24) },
  15: { id: 'spinIn', name: 'Spiral', ownEasing: true },
  16: { id: 'split', name: 'Split', same: true, options: (subtype, exit) => ({ direction: flipSplit(SPLITS[subtype] ?? 'verticalIn', exit) }) },
  17: { id: 'stretch', name: 'Stretch', same: true, options: subtype => ({ direction: subtype === 10 ? 'center' : straight(subtype, 'left') }) },
  18: { id: 'strips', name: 'Strips', same: true, options: subtype => ({ direction: (SIDE[subtype] ?? '').length > 5 ? SIDE[subtype] : 'downLeft' }) },
  19: { id: 'swivel', name: 'Swivel', same: true, options: subtype => ({ axis: subtype === 5 ? 'horizontal' : 'vertical' }) },
  20: { id: 'clock', name: 'Wedge', options: () => ({ spokes: 2 }) },
  21: { id: 'clock', name: 'Wheel', same: true, options: subtype => ({ spokes: Math.min(8, Math.max(1, subtype || 1)) }) },
  // An exit wipe names the side that goes first; here it is the entrance played backwards.
  22: { id: 'wipe', name: 'Wipe', same: true, options: (subtype, exit) => { const s = straight(subtype, 'left'); return { direction: exit ? OPPOSITE[s] : s }; } },
  23: { id: 'zoomIn', name: 'Zoom', same: true, options: zoom },
  24: { id: 'fade', name: 'Random Effects' },
  25: { id: 'spinIn', name: 'Boomerang', ownEasing: true },
  26: { id: 'dropIn', name: 'Bounce', same: true, ownEasing: true },
  27: { id: 'typewriter', name: 'Color Typewriter' },
  28: { id: 'flyIn', name: 'Credits', same: true, options: () => ({ direction: 'down' }) },
  29: { id: 'flyIn', name: 'Ease In', options: from('left') },
  30: { id: 'floatIn', name: 'Float', ownEasing: true },
  31: { id: 'growTurn', name: 'Grow & Turn', same: true, ownEasing: true },
  34: { id: 'whip', name: 'Light Speed', ownEasing: true, options: () => ({ direction: 'right' }) },
  35: { id: 'spinIn', name: 'Pinwheel', ownEasing: true },
  37: { id: 'rise', name: 'Rise Up', same: true, ownEasing: true, options: () => ({ direction: 'down' }) },
  38: { id: 'whip', name: 'Swish', ownEasing: true },
  39: { id: 'stretch', name: 'Thread', ownEasing: true, options: () => ({ direction: 'center' }) },
  40: { id: 'expand', name: 'Unfold' },
  41: { id: 'whip', name: 'Whip', same: true, ownEasing: true },
  42: { id: 'floatIn', name: 'Float', same: true, options: () => ({ direction: 'down' }) },
  43: { id: 'swivel', name: 'Center Revolve' },
  45: { id: 'swivel', name: 'Swivel', same: true },
  47: { id: 'floatIn', name: 'Float', same: true, options: () => ({ direction: 'up' }) },
  48: { id: 'whip', name: 'Sling', ownEasing: true },
  49: { id: 'spinIn', name: 'Spinner', ownEasing: true },
  50: { id: 'expand', name: 'Compress' },
  51: { id: 'stretch', name: 'Zip', ownEasing: true },
  52: { id: 'floatIn', name: 'Curve Up', ownEasing: true },
  53: { id: 'zoomIn', name: 'Zoom', same: true, options: zoom },
  54: { id: 'flyIn', name: 'Glide', options: from('left') },
  55: { id: 'expand', name: 'Expand', same: true },
  56: { id: 'flipIn', name: 'Flip' },
  58: { id: 'flipIn', name: 'Fold', ownEasing: true },
};

/** Options taken from the effect's own values, such as the angle of a spin, are added by timing.ts. */
const EMPHASIS: Record<number, Rule> = {
  1: { id: 'colorFill', name: 'Fill Color', same: true },
  2: { id: 'pulse', name: 'Change Font' },
  3: { id: 'colorText', name: 'Font Color', same: true },
  4: { id: 'grow', name: 'Font Size' },
  5: { id: 'pulse', name: 'Font Style' },
  6: { id: 'grow', name: 'Grow/Shrink', same: true },
  7: { id: 'colorStroke', name: 'Line Color', same: true },
  8: { id: 'spin', name: 'Spin', same: true },
  9: { id: 'transparency', name: 'Transparency', same: true },
  10: { id: 'pulse', name: 'Bold Flash' },
  14: { id: 'pulse', name: 'Blast' },
  15: { id: 'pulse', name: 'Bold Reveal' },
  16: { id: 'colorText', name: 'Brush Color', same: true },
  18: { id: 'pulse', name: 'Underline' },
  19: { id: 'colorFill', name: 'Object Color', same: true },
  20: { id: 'colorText', name: 'Color Wave' },
  21: { id: 'colorFill', name: 'Complementary Color', same: true },
  22: { id: 'colorFill', name: 'Complementary Color 2', same: true },
  23: { id: 'colorFill', name: 'Contrasting Color', same: true },
  24: { id: 'brighten', name: 'Darken', same: true, options: () => ({ amount: 0.65 }) },
  25: { id: 'desaturate', name: 'Desaturate', same: true, options: () => ({ amount: 0.7 }) },
  26: { id: 'pulse', name: 'Pulse', same: true, options: () => ({ amount: 1.05 }) },
  27: { id: 'colorFill', name: 'Color Pulse', same: true },
  28: { id: 'grow', name: 'Grow with Color' },
  30: { id: 'brighten', name: 'Lighten', same: true, options: () => ({ amount: 1.35 }) },
  31: { id: 'pulse', name: 'Style Emphasis' },
  32: { id: 'teeter', name: 'Teeter', same: true, ownEasing: true },
  33: { id: 'grow', name: 'Vertical Grow', options: () => ({ axis: 'vertical' }) },
  34: { id: 'wave', name: 'Wave', same: true, ownEasing: true },
  35: { id: 'blink', name: 'Blink', same: true, ownEasing: true },
  36: { id: 'flash', name: 'Shimmer', ownEasing: true },
};

/** Filters of p:animEffect, used when an effect has no number we know. */
const FILTERS: [RegExp, number][] = [
  [/^fade/, 10], [/^wipe/, 22], [/^blinds/, 3], [/^box/, 4], [/^checkerboard/, 5], [/^circle/, 6], [/^diamond/, 8], [/^dissolve/, 9],
  [/^slide/, 12], [/^plus/, 13], [/^(randombar|barn)/, 16], [/^strips/, 18], [/^wedge/, 20], [/^wheel/, 21],
];

export interface Match { effect: string; options: Options; same: boolean; name: string; ownEasing: boolean }

export function matchEffect(cls: Exclude<AnimClass, 'path' | 'keyframes'>, preset: number, subtype: number, filter?: string): Match {
  const exit = cls === 'exit';
  if (cls === 'emphasis') {
    const rule = EMPHASIS[preset];
    return rule
      ? { effect: rule.id, options: rule.options?.(subtype, false) ?? {}, same: !!rule.same, name: rule.name, ownEasing: !!rule.ownEasing }
      : { effect: 'pulse', options: {}, same: false, name: `#${preset}`, ownEasing: false };
  }
  let rule = IN_OUT[preset];
  if (!rule && filter) rule = IN_OUT[FILTERS.find(([test]) => test.test(filter))?.[1] ?? 10];
  if (!rule) rule = { id: 'fade', name: `#${preset}` };
  return {
    effect: exit ? EXIT_OF[rule.id] ?? 'fadeOut' : rule.id, options: rule.options?.(subtype, exit) ?? {},
    same: !!rule.same && !!IN_OUT[preset], name: rule.name, ownEasing: !!rule.ownEasing,
  };
}
