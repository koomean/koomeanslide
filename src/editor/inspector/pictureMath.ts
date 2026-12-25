import type { ImageFilters, Rect } from '../../model/types';
import type { Label } from '../../ui/i18n';
import { defaultFilters } from '../../model/factory';

/** The largest centred part of a picture that fills a box without stretching it, as fractions of the picture. */
export function coverCrop(box: { w: number; h: number }, picture: { w?: number; h?: number }): Rect {
  const pw = picture.w ?? 0, ph = picture.h ?? 0;
  if (!(pw > 0 && ph > 0 && box.w > 0 && box.h > 0)) return { x: 0, y: 0, w: 1, h: 1 };
  const k = box.w / box.h / (pw / ph);
  const w = Math.min(1, k), h = Math.min(1, 1 / k);
  return { x: (1 - w) / 2, y: (1 - h) / 2, w, h };
}

export interface PictureLook { id: string; label: Label; filters: ImageFilters }
const look = (id: string, en: string, th: string, over: Partial<ImageFilters>): PictureLook => ({ id, label: { en, th }, filters: { ...defaultFilters(), ...over } });
export const LOOKS: PictureLook[] = [
  look('plain', 'Original', 'ต้นฉบับ', {}),
  look('bright', 'Bright', 'สดใส', { brightness: 1.1, contrast: 1.06, saturation: 1.28 }),
  look('warm', 'Warm', 'โทนอุ่น', { brightness: 1.04, saturation: 1.15, sepia: 0.28 }),
  look('cool', 'Cool', 'โทนเย็น', { brightness: 1.02, saturation: 0.9, hue: 14, contrast: 1.04 }),
  look('film', 'Film', 'ฟิล์ม', { brightness: 1.08, contrast: 0.88, saturation: 0.82, sepia: 0.16 }),
  look('drama', 'Drama', 'เข้มจัด', { brightness: 0.94, contrast: 1.4, saturation: 0.85 }),
  look('mono', 'Black and white', 'ขาวดำ', { grayscale: 1, contrast: 1.1 }),
  look('old', 'Old photo', 'ภาพเก่า', { sepia: 0.85, contrast: 0.94, brightness: 1.05 }),
];
const KEYS = Object.keys(defaultFilters()) as (keyof ImageFilters)[];
export const sameFilters = (a: ImageFilters, b: ImageFilters): boolean => KEYS.every(k => Math.abs(a[k] - b[k]) < 0.001);
/** For small previews only; the slide draws filters its own way. */
export const filterCss = (f: ImageFilters): string =>
  `brightness(${f.brightness}) contrast(${f.contrast}) saturate(${f.saturation}) hue-rotate(${f.hue}deg) grayscale(${f.grayscale}) sepia(${f.sepia})`;
