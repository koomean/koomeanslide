/** Words for the animation tools. Functions, because the language can change while the page is open. */
import { ArrowRightFromLine, ArrowRightToLine, Diamond, Sparkle, Spline } from 'lucide-react';
import { describeAnimation } from '../../engine';
import type { AnimClass, Animation, AnimProp, EasingName, Id } from '../../model/types';
import { getLang, t, type IconType } from '../../ui';
import type { Section } from './layout';

export const CLASSES: AnimClass[] = ['entrance', 'emphasis', 'exit', 'path', 'keyframes'];
export const CLASS_ICONS: Record<AnimClass, IconType> = {
  entrance: ArrowRightToLine, emphasis: Sparkle, exit: ArrowRightFromLine, path: Spline, keyframes: Diamond,
};
export const classColor = (cls: AnimClass): string => `var(--${cls === 'entrance' ? 'enter' : cls})`;
export const className = (cls: AnimClass): string => ({
  entrance: t('Entrance', 'เข้า'), emphasis: t('Emphasis', 'เน้น'), exit: t('Exit', 'ออก'), path: t('Motion path', 'เส้นทาง'), keyframes: t('Keyframes', 'คีย์เฟรม'),
}[cls]);

export const effectName = (anim: Animation): string => describeAnimation(anim, getLang());

export const seconds = (ms: number, digits = 2): string => `${+(ms / 1000).toFixed(digits)} ${t('s', 'วิ')}`;
/** 1.250 with a fixed width, for the clock. */
export const clock = (ms: number): string => (Math.max(0, ms) / 1000).toFixed(3);

export function sectionName(s: Pick<Section, 'kind' | 'number' | 'elementId'>, names: ReadonlyMap<Id, string>, many = true): string {
  if (s.kind === 'auto') return t('When the slide opens', 'เมื่อเปิดสไลด์');
  if (s.kind === 'click') return t('Click {n}', 'คลิกที่ {n}', { n: s.number });
  const name = names.get(s.elementId!) ?? '';
  return s.number > 1 || !many ? t('Click {n} on {name}', 'คลิก {name} ครั้งที่ {n}', { n: s.number, name }) : t('When {name} is clicked', 'เมื่อคลิก {name}', { name });
}

/** The same in a few letters, for the ruler. An icon there already says how the step starts. */
export function shortSectionName(s: Pick<Section, 'kind' | 'number' | 'elementId'>, names: ReadonlyMap<Id, string>): string {
  if (s.kind === 'auto') return t('Start', 'เริ่ม');
  if (s.kind === 'click') return t('Click {n}', 'คลิก {n}', { n: s.number });
  return `${names.get(s.elementId!) ?? ''}${s.number > 1 ? ` (${s.number})` : ''}`;
}

export const easingName = (e: EasingName): string => ({
  linear: t('Even', 'คงที่'), ease: t('Natural', 'ธรรมชาติ'), easeIn: t('Slow start', 'เริ่มช้า'), easeOut: t('Slow end', 'จบช้า'), easeInOut: t('Slow start and end', 'เริ่มและจบช้า'),
  sineIn: t('Gentle start', 'เริ่มนุ่ม'), sineOut: t('Gentle end', 'จบนุ่ม'), sineInOut: t('Gentle', 'นุ่มนวล'),
  quadIn: t('Speed up', 'เร่งขึ้น'), quadOut: t('Slow down', 'ผ่อนลง'), quadInOut: t('Speed up, slow down', 'เร่งแล้วผ่อน'),
  cubicIn: t('Speed up more', 'เร่งมากขึ้น'), cubicOut: t('Slow down more', 'ผ่อนมากขึ้น'), cubicInOut: t('Smooth', 'ลื่นไหล'),
  expoIn: t('Sudden rush', 'พุ่งทันที'), expoOut: t('Fast then settle', 'เร็วแล้วนิ่ง'), expoInOut: t('Sharp', 'ฉับไว'),
  backIn: t('Wind up', 'ง้างก่อนไป'), backOut: t('Overshoot', 'เลยแล้วกลับ'), backInOut: t('Wind up and overshoot', 'ง้างและเลย'),
  elasticIn: t('Elastic start', 'ยืดหยุ่นตอนเริ่ม'), elasticOut: t('Elastic', 'ยืดหยุ่น'), elasticInOut: t('Elastic both ways', 'ยืดหยุ่นสองทาง'),
  bounceIn: t('Bounce start', 'กระดอนตอนเริ่ม'), bounceOut: t('Bounce', 'กระดอน'), bounceInOut: t('Bounce both ways', 'กระดอนสองทาง'),
}[e]);

export interface PropInfo { prop: AnimProp; name: string; unit?: string; step: number; min?: number; max?: number; scale?: number }
/** Properties for keyframes, in menu order. scale turns stored factors into percent. */
export const propInfo = (prop: AnimProp): PropInfo => {
  const n = (name: string, unit: string | undefined, step: number, min?: number, max?: number, scale?: number): PropInfo => ({ prop, name, unit, step, min, max, scale });
  switch (prop) {
    case 'x': return n(t('Move right', 'เลื่อนไปขวา'), 'px', 1);
    case 'y': return n(t('Move down', 'เลื่อนลงล่าง'), 'px', 1);
    case 'scale': return n(t('Size', 'ขนาด'), '%', 1, 0, 10_000, 100);
    case 'scaleX': return n(t('Width', 'ความกว้าง'), '%', 1, 0, 10_000, 100);
    case 'scaleY': return n(t('Height', 'ความสูง'), '%', 1, 0, 10_000, 100);
    case 'rotate': return n(t('Turn', 'หมุน'), '°', 1);
    case 'rotateX': return n(t('Tip back or forward', 'พลิกหน้าหลัง'), '°', 1);
    case 'rotateY': return n(t('Turn in depth', 'พลิกซ้ายขวา'), '°', 1);
    case 'skewX': return n(t('Slant sideways', 'เอียงแนวนอน'), '°', 1, -85, 85);
    case 'skewY': return n(t('Slant upwards', 'เอียงแนวตั้ง'), '°', 1, -85, 85);
    case 'opacity': return n(t('Opacity', 'ความทึบ'), '%', 1, 0, 100, 100);
    case 'blur': return n(t('Blur', 'เบลอ'), 'px', 1, 0, 500);
    case 'brightness': return n(t('Brightness', 'ความสว่าง'), '%', 1, 0, 1000, 100);
    case 'saturate': return n(t('Saturation', 'ความอิ่มสี'), '%', 1, 0, 1000, 100);
    case 'fill': return n(t('Fill colour', 'สีพื้น'), undefined, 1);
    case 'stroke': return n(t('Line colour', 'สีเส้น'), undefined, 1);
    case 'textColor': return n(t('Text colour', 'สีข้อความ'), undefined, 1);
    case 'draw': return n(t('Outline drawn', 'วาดเส้นขอบ'), '%', 1, 0, 100, 100);
    case 'letterSpacing': return n(t('Letter spacing', 'ระยะตัวอักษร'), 'em', 0.01, -1, 5);
  }
};
export const PROPS: AnimProp[] = ['x', 'y', 'scale', 'scaleX', 'scaleY', 'rotate', 'opacity', 'fill', 'stroke', 'textColor', 'blur', 'brightness', 'saturate', 'rotateX', 'rotateY', 'skewX', 'skewY', 'draw', 'letterSpacing'];
