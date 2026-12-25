import { ptToPx, SLIDE_H, SLIDE_W } from '../../../model/factory';
import type { Label } from '../../../ui/i18n';

export interface SizePreset { id: string; label: Label; w: number; h: number }

/** 96 slide pixels are one inch, as in PowerPoint. A4 is 210 x 297 mm. */
const MM = 96 / 25.4;
export const SIZE_PRESETS: SizePreset[] = [
  { id: '16:9', label: { en: 'Widescreen', th: 'จอกว้าง' }, w: SLIDE_W, h: SLIDE_H },
  { id: '4:3', label: { en: 'Standard', th: 'มาตรฐาน' }, w: 960, h: 720 },
  { id: '1:1', label: { en: 'Square post', th: 'โพสต์จัตุรัส' }, w: 1080, h: 1080 },
  { id: '9:16', label: { en: 'Phone story', th: 'สตอรี่มือถือ' }, w: 720, h: 1280 },
  { id: 'A4', label: { en: 'A4 landscape', th: 'A4 แนวนอน' }, w: Math.round(297 * MM), h: Math.round(210 * MM) },
  { id: 'A4 ↕', label: { en: 'A4 portrait', th: 'A4 แนวตั้ง' }, w: Math.round(210 * MM), h: Math.round(297 * MM) },
];
/** Files may go beyond this, but such slides are of no use on a screen or on paper. */
export const SIDE_MIN = 100, SIDE_MAX = 5000;

export const presetOf = (size: { w: number; h: number }): SizePreset | undefined => SIZE_PRESETS.find(p => p.w === Math.round(size.w) && p.h === Math.round(size.h));

export type Unit = 'px' | 'cm' | 'in';
const PER: Record<Unit, number> = { px: 1, cm: 96 / 2.54, in: ptToPx(72) };
export const toUnit = (px: number, unit: Unit): number => +(px / PER[unit]).toFixed(unit === 'px' ? 0 : 2);
export const fromUnit = (v: number, unit: Unit): number => Math.round(Math.min(SIDE_MAX, Math.max(SIDE_MIN, v * PER[unit])));
