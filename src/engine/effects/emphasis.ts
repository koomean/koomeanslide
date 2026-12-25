import { mixColor } from '../../model/color';
import type { Animation } from '../../model/types';
import { choice, color, number, pixels, read } from './options';
import type { EffectCtx, EffectDef, EffectOption } from './types';

const { PI, sin, cos } = Math;
const clamp = (v: number): number => (v < 0 ? 0 : v > 1 ? 1 : v);

/** A single soft hill between centre - half and centre + half, exactly 0 outside it. */
const hill = (p: number, centre: number, half: number): number => {
  const d = Math.abs(p - centre) / half;
  return d >= 1 ? 0 : cos((d * PI) / 2) ** 2;
};
/** Smooth values between fixed points. */
function through(p: number, at: number[], values: number[]): number {
  if (p <= at[0]) return values[0];
  for (let i = 1; i < at.length; i++) {
    if (p > at[i]) continue;
    const t = (p - at[i - 1]) / (at[i] - at[i - 1]);
    return values[i - 1] + (values[i] - values[i - 1]) * t * t * (3 - 2 * t);
  }
  return values[values.length - 1];
}
const even = (s: number) => ({ scaleX: s, scaleY: s });
const tint = (from: string | undefined, ctx: EffectCtx, option: typeof tintColor, p: number): string => {
  const to = ctx.color(read(ctx, option));
  return mixColor(from ?? to, to, clamp(p));
};

const pulseBy = number('amount', 1.12, 0.5, 2, 0.01);
const growBy = number('amount', 1.5, 0.1, 5, 0.05), growAxis = choice('axis', 'both', ['both', 'horizontal', 'vertical']);
const spinBy = number('degrees', 360, -3600, 3600, 15);
const teeterBy = number('degrees', 6, 1, 45, 1);
const shakeBy = pixels('amount', 14, 2, 80, 1), shakeAxis = choice('axis', 'horizontal', ['horizontal', 'vertical']);
const bounceBy = pixels('distance', 60, 5, 400, 5);
const waveBy = pixels('distance', 18, 2, 120, 1);
const fadeBy = number('amount', 0.5, 0, 1, 0.05);
const tintColor = color('@accent3');
const brightenBy = number('amount', 1.35, 0.2, 3, 0.05);
const greyBy = number('amount', 1, 0, 1, 0.05);
const blurBy = pixels('amount', 10, 1, 60, 1);
const beatBy = number('amount', 1.2, 1.02, 2, 0.01);
const jellyBy = number('amount', 0.22, 0.02, 0.6, 0.01);
const floatBy = pixels('distance', 12, 2, 120, 1);
const swingBy = number('degrees', 14, 1, 60, 1);
const flashBy = number('amount', 2.2, 1.1, 4, 0.1);
const tadaBy = number('amount', 1.12, 1.02, 1.6, 0.01);
const trackBy = number('amount', 0.2, -0.2, 1, 0.01);
const turnAxis = choice('axis', 'vertical', ['vertical', 'horizontal']), turnTimes = number('turns', 1, 1, 6, 1);

const make = (
  id: string, en: string, th: string, icon: string, defaults: Partial<Animation>, options: EffectOption[], frame: EffectDef['frame'],
): EffectDef => ({ id, cls: 'emphasis', label: { en, th }, icon, defaults, options, frame });

export const EMPHASES: EffectDef[] = [
  make('pulse', 'Pulse', 'พองยุบ', 'CircleDotDashed', { duration: 700, easing: 'sineInOut' }, [pulseBy],
    (p, ctx) => even(1 + (read(ctx, pulseBy) - 1) * sin(PI * p))),
  make('grow', 'Grow or shrink', 'ขยายหรือย่อ', 'Scaling', { duration: 700, easing: { type: 'bezier', p: [0.3, 1.35, 0.5, 1] } }, [growBy, growAxis], (p, ctx) => {
    const s = Math.max(0, 1 + (read(ctx, growBy) - 1) * p), axis = read(ctx, growAxis);
    return axis === 'horizontal' ? { scaleX: s } : axis === 'vertical' ? { scaleY: s } : even(s);
  }),
  make('spin', 'Spin', 'หมุน', 'RotateCw', { duration: 1200, easing: 'cubicInOut' }, [spinBy], (p, ctx) => ({ rotate: read(ctx, spinBy) * p })),
  make('teeter', 'Teeter', 'โยกเยก', 'Scale', { duration: 1000, easing: 'linear' }, [teeterBy],
    (p, ctx) => ({ rotate: read(ctx, teeterBy) * sin(4 * PI * p) * sin(PI * clamp(p)) ** 0.6, origin: { x: 0.5, y: 0.9 } })),
  make('shake', 'Shake', 'สั่น', 'Vibrate', { duration: 600, easing: 'linear' }, [shakeBy, shakeAxis], (p, ctx) => {
    const by = read(ctx, shakeBy) * sin(8 * PI * p) * (1 - clamp(p));
    return read(ctx, shakeAxis) === 'vertical' ? { y: by } : { x: by, rotate: by * 0.06 };
  }),
  make('bounce', 'Bounce', 'กระดอน', 'ChevronsUp', { duration: 1100, easing: 'linear' }, [bounceBy], (p, ctx) => {
    const hop = (from: number, to: number) => { const q = (p - from) / (to - from); return q > 0 && q < 1 ? 4 * q * (1 - q) : 0; };
    const lift = hop(0.08, 0.56) + 0.36 * hop(0.56, 0.84) + 0.1 * hop(0.84, 1);
    // Crouch before the jump, then flatten a little on every landing.
    const squash = 0.1 * hill(p, 0.06, 0.06) + 0.13 * hill(p, 0.56, 0.07) + 0.06 * hill(p, 0.84, 0.05);
    return { y: -read(ctx, bounceBy) * lift, scaleX: 1 + squash * 0.8, scaleY: 1 - squash, origin: { x: 0.5, y: 1 } };
  }),
  make('wave', 'Wave', 'คลื่น', 'WavesHorizontal',
    { duration: 700, easing: 'linear', split: { by: 'letter', stagger: 55, order: 'forward' } }, [waveBy],
    (p, ctx) => ({ y: -read(ctx, waveBy) * sin(PI * clamp(p)) ** 2 })),
  make('blink', 'Blink', 'กะพริบ', 'ScanEye', { duration: 500, easing: 'linear', repeat: { mode: 'count', count: 3 } }, [],
    p => ({ opacity: p > 0.25 && p < 0.75 ? 0 : 1 })),
  make('transparency', 'Transparency', 'โปร่งใส', 'Droplets', { duration: 500, easing: 'sineInOut' }, [fadeBy],
    (p, ctx) => ({ opacity: clamp(1 - read(ctx, fadeBy) * p) })),
  make('colorFill', 'Fill color', 'เปลี่ยนสีพื้น', 'PaintBucket', { duration: 700, easing: 'sineInOut' }, [tintColor],
    (p, ctx) => (p > 0 ? { fill: tint(ctx.fill, ctx, tintColor, p) } : {})),
  make('colorText', 'Text color', 'เปลี่ยนสีตัวอักษร', 'Baseline', { duration: 700, easing: 'sineInOut' }, [tintColor],
    (p, ctx) => (p > 0 ? { textColor: tint(ctx.text, ctx, tintColor, p) } : {})),
  make('colorStroke', 'Line color', 'เปลี่ยนสีเส้น', 'PenLine', { duration: 700, easing: 'sineInOut' }, [tintColor],
    (p, ctx) => (p > 0 ? { stroke: tint(ctx.stroke, ctx, tintColor, p) } : {})),
  make('brighten', 'Brighten', 'สว่างขึ้น', 'SunMedium', { duration: 600, easing: 'sineInOut' }, [brightenBy],
    (p, ctx) => ({ brightness: Math.max(0, 1 + (read(ctx, brightenBy) - 1) * p) })),
  make('desaturate', 'Desaturate', 'ลดสีสัน', 'Contrast', { duration: 700, easing: 'sineInOut' }, [greyBy],
    (p, ctx) => ({ saturate: clamp(1 - read(ctx, greyBy) * p) })),
  make('blurPulse', 'Blur pulse', 'เบลอวูบ', 'Focus', { duration: 900, easing: 'sineInOut' }, [blurBy],
    (p, ctx) => ({ blur: Math.max(0, read(ctx, blurBy) * sin(PI * p)) })),
  make('heartbeat', 'Heartbeat', 'หัวใจเต้น', 'HeartPulse', { duration: 1100, easing: 'linear', repeat: { mode: 'count', count: 2 } }, [beatBy],
    (p, ctx) => even(1 + (read(ctx, beatBy) - 1) * (hill(p, 0.14, 0.14) + 0.7 * hill(p, 0.4, 0.16)))),
  make('jelly', 'Jelly', 'เด้งดึ๋ง', 'Dessert', { duration: 900, easing: 'linear' }, [jellyBy], (p, ctx) => {
    const k = read(ctx, jellyBy) * sin(6 * PI * p) * (1 - clamp(p)) ** 1.6;
    return { scaleX: 1 + k, scaleY: 1 - k };
  }),
  make('float', 'Float', 'ลอยไปมา', 'Cloud', { duration: 3600, easing: 'linear', repeat: { mode: 'until-slide-end' } }, [floatBy],
    (p, ctx) => ({ y: (-read(ctx, floatBy) * (1 - cos(2 * PI * p))) / 2, rotate: 0.8 * sin(2 * PI * p) })),
  make('swing', 'Swing', 'แกว่ง', 'Bell', { duration: 1300, easing: 'linear' }, [swingBy],
    (p, ctx) => ({ rotate: read(ctx, swingBy) * sin(5 * PI * p) * (1 - clamp(p)) ** 1.2, origin: { x: 0.5, y: 0 } })),
  make('flash', 'Flash', 'แวบสว่าง', 'Zap', { duration: 700, easing: 'linear' }, [flashBy],
    (p, ctx) => ({ brightness: 1 + (read(ctx, flashBy) - 1) * through(p, [0, 0.14, 0.32, 0.46, 1], [0, 1, 0.15, 0.7, 0]) })),
  make('tada', 'Tada', 'แถ่นแท้น', 'PartyPopper', { duration: 1000, easing: 'linear' }, [tadaBy], (p, ctx) => {
    const lift = read(ctx, tadaBy) - 1;
    return {
      ...even(1 + lift * through(p, [0, 0.18, 0.34, 0.82, 1], [0, -0.7, 1, 1, 0])),
      rotate: through(p, [0, 0.18, 0.3], [0, -3, 0]) + 3 * sin(10 * PI * clamp((p - 0.3) / 0.6)) * (1 - clamp((p - 0.3) / 0.6)),
    };
  }),
  make('tracking', 'Letter spacing', 'ขยายช่องไฟ', 'LetterSpacing', { duration: 800, easing: 'cubicInOut' }, [trackBy],
    (p, ctx) => ({ letterSpacing: read(ctx, trackBy) * p })),
  make('turn', 'Turn over', 'พลิกรอบตัว', 'Rotate3d', { duration: 1100, easing: 'cubicInOut' }, [turnAxis, turnTimes], (p, ctx) => {
    const by = 360 * read(ctx, turnTimes) * p;
    return read(ctx, turnAxis) === 'vertical' ? { rotateY: by } : { rotateX: by };
  }),
];
