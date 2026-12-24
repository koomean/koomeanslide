import type { Easing, Transition, TransitionType } from '../model/types';
import { ease } from './easing';
import { blindsClip, clockClip, HIDDEN, irisClip, NO_PAD, splitClip, tilesClip, wipeClip } from './effects/clip';
import type { Label } from './effects/types';
import type { PartialFrame } from './frame';

export { matchMorph, morphElement, type MorphMatch } from './morph';

export interface SideFrame {
  frame: PartialFrame;
  /** the slide with the higher number is on top */
  z: number;
  /** Viewing distance in px, seen from the middle of the slide. Set when the slide turns in depth. */
  perspective?: number;
}
export interface TransitionFrame {
  /** null when the old slide is not needed any more */
  from: SideFrame | null;
  to: SideFrame;
  /** colour of a layer over both slides */
  cover?: string;
}

type Direction = Transition['direction'];
export interface TransitionDef {
  type: TransitionType;
  label: Label;
  /** lucide-react icon name */
  icon: string;
  duration: number;
  easing: Easing;
  /** directions that make a difference; the first is the default, empty when there is none */
  directions: Direction[];
}

const SIDES: Direction[] = ['left', 'right', 'up', 'down'];
const def = (type: TransitionType, en: string, th: string, icon: string, duration: number, easing: Easing, directions: Direction[] = []): TransitionDef =>
  ({ type, label: { en, th }, icon, duration, easing, directions });

export const TRANSITIONS: TransitionDef[] = [
  def('none', 'None', 'ไม่มี', 'Ban', 0, 'linear'),
  def('fade', 'Fade', 'ค่อย ๆ เปลี่ยน', 'Blend', 600, 'sineInOut'),
  def('dissolve', 'Dissolve', 'แตกเม็ด', 'Grip', 900, 'linear'),
  def('push', 'Push', 'ดัน', 'MoveHorizontal', 700, 'cubicInOut', SIDES),
  def('cover', 'Cover', 'เลื่อนทับ', 'Layers2', 700, 'cubicOut', SIDES),
  def('uncover', 'Uncover', 'เลื่อนเปิด', 'Layers', 700, 'cubicInOut', SIDES),
  def('wipe', 'Wipe', 'กวาด', 'PanelRightOpen', 700, 'sineInOut', SIDES),
  def('split', 'Split', 'แยกกลาง', 'SeparatorVertical', 800, 'cubicInOut', ['left', 'up', 'in', 'out']),
  def('iris', 'Iris', 'วงกลม', 'Aperture', 800, 'cubicInOut', ['out', 'in']),
  def('clock', 'Clock', 'เข็มนาฬิกา', 'Clock3', 1000, 'sineInOut', ['right', 'left']),
  def('blinds', 'Blinds', 'มู่ลี่', 'Blinds', 800, 'sineInOut', ['down', 'up', 'left', 'right']),
  def('zoom', 'Zoom', 'ซูม', 'ZoomIn', 700, 'cubicInOut', ['in', 'out']),
  def('flip', 'Flip', 'พลิก', 'Rotate3d', 900, 'cubicInOut', SIDES),
  def('cube', 'Cube', 'ลูกบาศก์', 'Box', 1000, 'cubicInOut', SIDES),
  def('swing', 'Swing', 'เปิดประตู', 'DoorOpen', 900, 'cubicOut', SIDES),
  def('blur', 'Blur', 'เบลอ', 'Droplet', 700, 'sineInOut'),
  def('fadeBlack', 'Fade through black', 'ผ่านจอดำ', 'Moon', 900, 'sineInOut'),
  def('morph', 'Morph', 'แปลงร่าง', 'WandSparkles', 1000, 'cubicInOut'),
];

const byType = new Map(TRANSITIONS.map(t => [t.type, t]));
export const transitionDef = (type: TransitionType): TransitionDef => byType.get(type) ?? TRANSITIONS[0];

/** A transition with the type's own timing. autoAdvance is a slide setting and is left to the caller. */
export function createTransition(type: TransitionType, autoAdvance: number | null = null): Transition {
  const { duration, easing, directions } = transitionDef(type);
  return { type, duration, direction: directions[0] ?? 'left', easing, autoAdvance };
}

const clamp = (v: number): number => (v < 0 ? 0 : v > 1 ? 1 : v);
const mix = (a: number, b: number, t: number): number => a + (b - a) * t;

/** Unit step of the movement. 'in' and 'out' move like 'left'. */
const travel = (d: Direction): readonly [number, number] => (d === 'right' ? [1, 0] : d === 'up' ? [0, -1] : d === 'down' ? [0, 1] : [-1, 0]);
/** Side of the slide a reveal starts from when it moves in this direction. */
const startSide = (d: Direction): string => (d === 'right' ? 'left' : d === 'up' ? 'down' : d === 'down' ? 'up' : 'right');

/**
 * Both slides at one moment of a transition. p is the share of the time that has passed, 0..1; the transition's own easing
 * is applied here. direction is the way things move: 'left' brings the new slide in from the right.
 */
export function transitionFrame(tr: Transition, p: number, size: { w: number; h: number }): TransitionFrame {
  const { w, h } = size, { direction } = tr;
  const e = ease(tr.easing, p), c = clamp(e);
  const [dx, dy] = travel(direction);
  const under = (frame: PartialFrame = {}): SideFrame => ({ frame, z: 0 });
  const over = (frame: PartialFrame = {}): SideFrame => ({ frame, z: 1 });
  if (p >= 1 || tr.type === 'none') return { from: null, to: over() };
  const reveal = (clip: string): TransitionFrame => ({ from: under(), to: over({ clip: p <= 0 ? HIDDEN : clip }) });

  switch (tr.type) {
    case 'dissolve': return reveal(tilesClip(e, 24, 14, NO_PAD));
    case 'push': return {
      from: under({ x: dx * w * e, y: dy * h * e }),
      to: over({ x: -dx * w * (1 - e), y: -dy * h * (1 - e) }),
    };
    case 'cover': return {
      // The old slide drifts the same way, more slowly, which gives the stack some depth.
      from: under({ x: dx * w * 0.18 * c, y: dy * h * 0.18 * c }),
      to: over({ x: -dx * w * (1 - e), y: -dy * h * (1 - e) }),
    };
    case 'uncover': return {
      from: { frame: { x: dx * w * e, y: dy * h * e }, z: 1 },
      to: { frame: { x: -dx * w * 0.18 * (1 - c), y: -dy * h * 0.18 * (1 - c) }, z: 0 },
    };
    case 'wipe': return reveal(wipeClip(e, startSide(direction), NO_PAD));
    case 'split': {
      const mode = direction === 'in' ? 'verticalIn' : direction === 'up' || direction === 'down' ? 'horizontalOut' : 'verticalOut';
      return reveal(splitClip(e, mode, NO_PAD));
    }
    case 'iris': return reveal(irisClip(e, 'circle', direction === 'in' ? 'in' : 'out', NO_PAD, w / h));
    case 'clock': return reveal(clockClip(e, direction === 'left' || direction === 'in' ? 'counterclockwise' : 'clockwise', 1, NO_PAD));
    case 'blinds': {
      const vertical = dx !== 0, slats = blindsClip(e, vertical ? 'vertical' : 'horizontal', vertical ? 12 : 8, NO_PAD);
      return reveal(slats);
    }
    case 'zoom': {
      const out = direction === 'out';
      const old = out ? mix(1, 0.6, e) : mix(1, 1.7, e), next = out ? mix(1.5, 1, e) : mix(0.6, 1, e);
      return {
        // The old slide stays solid, because the new one does not fill the screen until the end.
        from: under({ scaleX: old, scaleY: old }),
        to: over({ scaleX: next, scaleY: next, opacity: clamp((c - 0.1) / 0.5) }),
      };
    }
    case 'flip': {
      // Two sides of one card: only the side that faces the viewer is shown.
      const turn = 180 * e, side = dx || dy, front = turn < 90, perspective = 1.8 * Math.max(w, h);
      const angle = (deg: number): PartialFrame => (dx ? { rotateY: side * deg } : { rotateX: -side * deg });
      const dip = 1 - 0.12 * Math.sin(Math.PI * c);
      return {
        from: { frame: { ...angle(turn), scaleX: dip, scaleY: dip, visible: front }, z: front ? 1 : 0, perspective },
        to: { frame: { ...angle(turn - 180), scaleX: dip, scaleY: dip, visible: !front }, z: front ? 0 : 1, perspective },
      };
    }
    case 'cube': {
      // Both faces hinge on the edge they share, and that edge travels across the slide.
      const perspective = 1.6 * Math.max(w, h), side = dx || dy;
      const face = (deg: number, shift: number, edge: number): PartialFrame => (dx
        ? { x: dx * w * shift, rotateY: side * deg, origin: { x: edge, y: 0.5 } }
        : { y: dy * h * shift, rotateX: -side * deg, origin: { x: 0.5, y: edge } });
      const near = side < 0 ? 1 : 0;
      return {
        from: { frame: face(90 * e, e, near), z: e < 0.5 ? 1 : 0, perspective },
        to: { frame: face(-90 * (1 - e), e - 1, 1 - near), z: e < 0.5 ? 0 : 1, perspective },
      };
    }
    case 'swing': {
      // The new slide opens like a door, hinged on the side it moves towards.
      const rest = 1 - e, perspective = 1.8 * Math.max(w, h);
      const door: PartialFrame = dx
        ? { rotateY: -dx * 90 * rest, origin: { x: dx < 0 ? 0 : 1, y: 0.5 } }
        : { rotateX: dy * 90 * rest, origin: { x: 0.5, y: dy < 0 ? 0 : 1 } };
      return {
        from: under({ brightness: mix(1, 0.55, c) }),
        to: { frame: { ...door, opacity: clamp(e * 6) }, z: 1, perspective },
      };
    }
    case 'blur': {
      // Blur makes the rim see-through, so both slides are enlarged enough to keep it outside the screen.
      const radius = 0.02 * w, grow = (share: number): number => 1 + ((4 * radius) / h) * share;
      return {
        from: under({ blur: radius * c, scaleX: grow(c), scaleY: grow(c) }),
        to: over({ blur: radius * (1 - c), scaleX: grow(1 - c), scaleY: grow(1 - c), opacity: clamp((c - 0.25) / 0.5) }),
      };
    }
    case 'fadeBlack': {
      const dark = c < 0.5 ? c * 2 : 2 - c * 2, cover = `rgba(0, 0, 0, ${Math.round(dark * 1000) / 1000})`;
      return { from: c < 0.5 ? { frame: {}, z: 1 } : null, to: { frame: { visible: c >= 0.5 }, z: c < 0.5 ? 0 : 1 }, cover };
    }
    default: return { from: under(), to: over({ opacity: c }) };
  }
}
