import { mixColor } from '../../model/color';
import type { Animation } from '../../model/types';
import type { PartialFrame } from '../frame';
import {
  blindsClip, checkerClip, clockClip, HIDDEN, insetClip, irisClip, type Pad, padOf, splitClip, stripsClip, tilesClip, wipeClip,
} from './clip';
import { choice, DIAGONALS, direction, EIGHT, number, pixels, read, SIDES, VECTORS } from './options';
import type { EffectCtx, EffectDef, EffectOption } from './types';

const clamp = (v: number): number => (v < 0 ? 0 : v > 1 ? 1 : v);
const positive = (v: number): number => (v < 0 ? 0 : v);

/** Offset that takes the element from where it rests to just outside the slide on the given side. */
export function offSlide(side: string, ctx: EffectCtx): { x: number; y: number } {
  const [vx, vy] = VECTORS[side] ?? VECTORS.left, { box, slide } = ctx, room = (ctx.ink ?? 0) + 2;
  return {
    x: vx < 0 ? -positive(box.x + box.w + room) : vx > 0 ? positive(slide.w - box.x + room) : 0,
    y: vy < 0 ? -positive(box.y + box.h + room) : vy > 0 ? positive(slide.h - box.y + room) : 0,
  };
}

/** The element slides out from behind its own edge: it moves while the clip stays put. rest 1 is fully behind. */
function behindEdge(rest: number, side: string, pad: Pad): PartialFrame {
  if (rest === 0) return {};
  const [vx, vy] = VECTORS[side] ?? VECTORS.down, part = pad.unit === '%';
  const spanX = part ? 100 + 2 * pad.x : 100, spanY = part ? 100 + 2 * pad.y : 100;
  const cut = clamp(rest);
  const frame: PartialFrame = {};
  if (vx) { frame.xPct = vx * spanX * rest; if (!part) frame.x = vx * 2 * pad.x * rest; }
  if (vy) { frame.yPct = vy * spanY * rest; if (!part) frame.y = vy * 2 * pad.y * rest; }
  if (cut >= 1) frame.clip = HIDDEN;
  else if (cut > 0) frame.clip = insetClip(vy < 0 ? cut : 0, vx > 0 ? cut : 0, vy > 0 ? cut : 0, vx < 0 ? cut : 0, pad);
  return frame;
}

const reveal = (clip: (p: number, ctx: EffectCtx, pad: Pad) => string) => (p: number, ctx: EffectCtx): PartialFrame =>
  p >= 1 ? {} : { clip: p <= 0 ? HIDDEN : clip(p, ctx, padOf(ctx)) };

const aspectOf = ({ box, pad }: EffectCtx): number => (box.w + (pad?.x ?? 0)) / Math.max(1, box.h + (pad?.y ?? 0));

const flyFrom = direction('left', EIGHT);
const floatFrom = direction('down', SIDES), floatBy = pixels('distance', 60, 10, 400, 5);
const zoomFrom = number('from', 0.4, 0, 4, 0.1);
const turnBy = number('degrees', 90, -360, 360, 15);
const spinTurns = number('turns', 1, 0.25, 6, 0.25), spinWay = choice('direction', 'clockwise', ['clockwise', 'counterclockwise']);
const wipeFrom = direction('left', SIDES);
const splitMode = choice('direction', 'verticalOut', ['verticalOut', 'verticalIn', 'horizontalOut', 'horizontalIn']);
const irisShape = choice('shape', 'circle', ['circle', 'box', 'diamond']), irisWay = choice('direction', 'out', ['out', 'in']);
const clockWay = choice('direction', 'clockwise', ['clockwise', 'counterclockwise']), clockHands = number('spokes', 1, 1, 8, 1);
const blindsAxis = choice('axis', 'horizontal', ['horizontal', 'vertical']), blindsCount = number('count', 8, 2, 30, 1);
const checkerFrom = direction('left', SIDES);
const stripsFrom = direction('upLeft', DIAGONALS);
const swivelAxis = choice('axis', 'vertical', ['vertical', 'horizontal']), swivelTurns = number('turns', 1, 0.5, 6, 0.5);
const hinge = direction('up', SIDES);
const stretchFrom = direction('center', ['center', ...SIDES]);
const riseFrom = direction('down', ['down', 'up']);
const blurBy = pixels('amount', 20, 2, 80, 1);
const peekFrom = direction('down', SIDES);
const whipFrom = direction('left', ['left', 'right']);

const make = (
  id: string, en: string, th: string, icon: string, defaults: Partial<Animation>, options: EffectOption[], frame: EffectDef['frame'],
): EffectDef => ({ id, cls: 'entrance', label: { en, th }, icon, defaults, options, frame });

export const ENTRANCES: EffectDef[] = [
  make('appear', 'Appear', 'ปรากฏทันที', 'Eye', { duration: 0, easing: 'linear' }, [], p => (p > 0 ? {} : { visible: false })),
  make('fade', 'Fade in', 'ค่อย ๆ ปรากฏ', 'Blend', { duration: 600, easing: 'sineInOut' }, [], p => ({ opacity: clamp(p) })),
  make('flyIn', 'Fly in', 'บินเข้า', 'Plane', { duration: 750, easing: { type: 'bezier', p: [0.16, 1, 0.3, 1] } }, [flyFrom], (p, ctx) => {
    const off = offSlide(read(ctx, flyFrom), ctx);
    return { x: off.x * (1 - p), y: off.y * (1 - p) };
  }),
  make('floatIn', 'Float in', 'ลอยเข้า', 'Feather', { duration: 800, easing: 'cubicOut' }, [floatFrom, floatBy], (p, ctx) => {
    const [vx, vy] = VECTORS[read(ctx, floatFrom)], by = read(ctx, floatBy) * (1 - p);
    return { x: vx * by, y: vy * by, opacity: clamp(p) };
  }),
  make('zoomIn', 'Zoom in', 'ซูมเข้า', 'ZoomIn', { duration: 550, easing: { type: 'bezier', p: [0.3, 1.45, 0.5, 1] } }, [zoomFrom], (p, ctx) => {
    const from = read(ctx, zoomFrom), s = positive(from + (1 - from) * p);
    return { scaleX: s, scaleY: s, opacity: clamp(p * 1.8) };
  }),
  make('growTurn', 'Grow and turn', 'หมุนพร้อมขยาย', 'RefreshCw', { duration: 800, easing: { type: 'bezier', p: [0.25, 1.3, 0.45, 1] } }, [turnBy], (p, ctx) => ({
    scaleX: positive(p), scaleY: positive(p), rotate: read(ctx, turnBy) * (1 - p), opacity: clamp(p * 2),
  })),
  make('spinIn', 'Spin in', 'หมุนติ้วเข้า', 'LoaderPinwheel', { duration: 1000, easing: { type: 'bezier', p: [0.16, 1, 0.3, 1] } }, [spinTurns, spinWay], (p, ctx) => {
    const way = read(ctx, spinWay) === 'clockwise' ? 1 : -1;
    return { scaleX: positive(p), scaleY: positive(p), rotate: way * 360 * read(ctx, spinTurns) * (p - 1), opacity: clamp(p * 2.5) };
  }),
  make('wipe', 'Wipe', 'กวาดเข้า', 'PanelLeftOpen', { duration: 650, easing: 'sineInOut' }, [wipeFrom],
    reveal((p, ctx, pad) => wipeClip(p, read(ctx, wipeFrom), pad))),
  make('split', 'Split', 'เปิดจากรอยแยก', 'SeparatorVertical', { duration: 700, easing: 'cubicInOut' }, [splitMode],
    reveal((p, ctx, pad) => splitClip(p, read(ctx, splitMode), pad))),
  make('iris', 'Iris', 'เปิดรูปทรง', 'Aperture', { duration: 800, easing: 'cubicInOut' }, [irisShape, irisWay],
    reveal((p, ctx, pad) => irisClip(p, read(ctx, irisShape), read(ctx, irisWay), pad, ctx.count > 1 ? 1 : aspectOf(ctx)))),
  make('clock', 'Clock', 'เข็มนาฬิกา', 'Clock3', { duration: 1000, easing: 'sineInOut' }, [clockWay, clockHands],
    reveal((p, ctx, pad) => clockClip(p, read(ctx, clockWay), read(ctx, clockHands), pad))),
  make('blinds', 'Blinds', 'มู่ลี่', 'Blinds', { duration: 700, easing: 'sineInOut' }, [blindsAxis, blindsCount],
    reveal((p, ctx, pad) => blindsClip(p, read(ctx, blindsAxis), read(ctx, blindsCount), pad))),
  make('checker', 'Checkerboard', 'ตารางหมากรุก', 'Grid3x3', { duration: 800, easing: 'sineInOut' }, [checkerFrom],
    reveal((p, ctx, pad) => checkerClip(p, read(ctx, checkerFrom), pad))),
  make('strips', 'Strips', 'ขั้นบันได', 'StairsArrowDownLeft', { duration: 700, easing: 'sineInOut' }, [stripsFrom],
    reveal((p, ctx, pad) => stripsClip(p, read(ctx, stripsFrom), pad))),
  make('bounceIn', 'Bounce in', 'เด้งเข้า', 'Volleyball', { duration: 900, easing: { type: 'spring', bounce: 0.6 } }, [], p => ({
    scaleX: 0.3 + 0.7 * p, scaleY: 0.3 + 0.7 * p, opacity: clamp(p * 2.5),
  })),
  make('swivel', 'Swivel', 'หมุนรอบแกน', 'Rotate3d', { duration: 1100, easing: 'cubicOut' }, [swivelAxis, swivelTurns], (p, ctx) => {
    const turn = 360 * read(ctx, swivelTurns) * (p - 1), opacity = clamp(p * 3);
    return read(ctx, swivelAxis) === 'vertical' ? { rotateY: turn, opacity } : { rotateX: turn, opacity };
  }),
  make('flipIn', 'Flip open', 'พลิกเปิด', 'BookOpen', { duration: 800, easing: { type: 'bezier', p: [0.25, 1.4, 0.45, 1] } }, [hinge], (p, ctx) => {
    const turn = 90 * (1 - p), opacity = clamp(p * 4);
    if (!turn) return {};
    switch (read(ctx, hinge)) {
      case 'down': return { rotateX: turn, opacity, origin: { x: 0.5, y: 1 } };
      case 'left': return { rotateY: turn, opacity, origin: { x: 0, y: 0.5 } };
      case 'right': return { rotateY: -turn, opacity, origin: { x: 1, y: 0.5 } };
      default: return { rotateX: -turn, opacity, origin: { x: 0.5, y: 0 } };
    }
  }),
  make('dropIn', 'Drop in', 'หล่นลงมา', 'ArrowDownToLine', { duration: 1000, easing: 'bounceOut' }, [], (p, ctx) => ({
    y: offSlide('up', ctx).y * (1 - p),
  })),
  make('stretch', 'Stretch', 'ยืดออก', 'StretchHorizontal', { duration: 600, easing: { type: 'bezier', p: [0.3, 1.3, 0.5, 1] } }, [stretchFrom], (p, ctx) => {
    const side = read(ctx, stretchFrom), s = positive(p);
    if (side === 'up') return { scaleY: s, origin: { x: 0.5, y: 0 } };
    if (side === 'down') return { scaleY: s, origin: { x: 0.5, y: 1 } };
    return { scaleX: s, origin: { x: side === 'left' ? 0 : side === 'right' ? 1 : 0.5, y: 0.5 } };
  }),
  make('rise', 'Rise', 'เลื่อนพ้นขอบ', 'ArrowUpFromLine',
    { duration: 700, easing: { type: 'bezier', p: [0.16, 1, 0.3, 1] }, split: { by: 'word', stagger: 70, order: 'forward' } }, [riseFrom],
    (p, ctx) => behindEdge(1 - p, read(ctx, riseFrom), padOf(ctx))),
  make('typewriter', 'Typewriter', 'พิมพ์ดีด', 'Keyboard',
    { duration: 40, easing: 'linear', split: { by: 'letter', stagger: 45, order: 'forward' } }, [],
    // Something without text cannot be typed, so it is written on from the left.
    (p, ctx) => (ctx.count > 1 ? (p >= 0.5 ? {} : { opacity: 0 }) : p >= 1 ? {} : { clip: p <= 0 ? HIDDEN : wipeClip(p, 'left', padOf(ctx)) })),
  make('blurIn', 'Blur in', 'เบลอแล้วชัด', 'Focus', { duration: 800, easing: 'cubicOut' }, [blurBy], (p, ctx) => {
    const s = 1 + 0.08 * (1 - p);
    return { blur: positive(read(ctx, blurBy) * (1 - p)), scaleX: s, scaleY: s, opacity: clamp(p * 1.4) };
  }),
  make('draw', 'Draw', 'วาดเส้น', 'PenTool', { duration: 1400, easing: 'sineInOut' }, [], (p, ctx) => {
    if (p >= 1) return {};
    if (p <= 0) return { opacity: 0, draw: 0 };
    if (!ctx.outline) return { clip: wipeClip(p, 'left', padOf(ctx)) };
    // The outline runs first, then the fill and the text come up inside it.
    const inside = clamp((p - 0.7) / 0.3), frame: PartialFrame = { draw: clamp(p / 0.78) };
    if (!ctx.plainFill) frame.opacity = clamp(p * 3);
    else if (ctx.fill) frame.fill = mixColor('transparent', ctx.fill, inside);
    if (ctx.text) frame.textColor = mixColor('transparent', ctx.text, inside);
    return frame;
  }),
  make('peekIn', 'Peek in', 'โผล่จากขอบ', 'PanelBottomOpen', { duration: 600, easing: 'cubicOut' }, [peekFrom],
    (p, ctx) => behindEdge(1 - p, read(ctx, peekFrom), padOf(ctx))),
  make('whip', 'Whip in', 'สะบัดเข้า', 'Wind', { duration: 700, easing: { type: 'bezier', p: [0.2, 1.22, 0.36, 1] } }, [whipFrom], (p, ctx) => {
    const side = read(ctx, whipFrom), rest = 1 - p, lean = side === 'left' ? 24 : -24;
    return { x: offSlide(side, ctx).x * rest, skewX: lean * rest, scaleX: 1 + 0.35 * positive(rest), blur: 5 * positive(rest) };
  }),
  make('expand', 'Expand', 'แผ่ขยาย', 'Expand', { duration: 650, easing: 'cubicOut' }, [], p => ({
    scaleX: positive(0.5 + 0.5 * p), opacity: clamp(p),
  })),
  make('dissolve', 'Dissolve', 'แตกเม็ดเข้า', 'Grip', { duration: 900, easing: 'linear' }, [],
    reveal((p, _ctx, pad) => tilesClip(p, 14, 8, pad))),
];
