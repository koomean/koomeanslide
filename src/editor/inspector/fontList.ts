import type { AssetMeta, Theme } from '../../model/types';
import { FONTS, type FontInfo } from '../../fonts';
import { familyOf } from '../../fonts/stack';
import type { Label } from '../../ui/i18n';

export const CATEGORY_LABELS: Record<FontInfo['category'], Label> = {
  sans: { en: 'Clean', th: 'เรียบ ไม่มีเชิง' }, serif: { en: 'Classic', th: 'มีเชิง' }, display: { en: 'Headlines', th: 'พาดหัว' }, hand: { en: 'Handwritten', th: 'ลายมือ' }, mono: { en: 'Typewriter', th: 'พิมพ์ดีด' },
};

export const WEIGHT_LABELS: Record<number, Label> = {
  100: { en: 'Hairline', th: 'บางที่สุด' }, 200: { en: 'Extra light', th: 'บางพิเศษ' }, 300: { en: 'Light', th: 'บาง' }, 400: { en: 'Regular', th: 'ปกติ' }, 500: { en: 'Medium', th: 'ปานกลาง' },
  600: { en: 'Semibold', th: 'กึ่งหนา' }, 700: { en: 'Bold', th: 'หนา' }, 800: { en: 'Extra bold', th: 'หนาพิเศษ' }, 900: { en: 'Black', th: 'หนาที่สุด' },
};

export interface UploadedFont { family: string; weights: number[]; italic: boolean }
/** Uploaded files by family: one family often comes as several files. */
export function uploadedFonts(assets: Record<string, AssetMeta>): UploadedFont[] {
  const out = new Map<string, UploadedFont>();
  for (const a of Object.values(assets)) {
    if (a.kind !== 'font' || !a.family) continue;
    const f = out.get(a.family) ?? { family: a.family, weights: [], italic: false };
    if (!f.weights.includes(a.weight ?? 400)) f.weights.push(a.weight ?? 400);
    f.italic ||= !!a.italic;
    out.set(a.family, f);
  }
  return [...out.values()].map(f => ({ ...f, weights: f.weights.sort((a, b) => a - b) }));
}

/** Weights a font really has. Fonts from elsewhere get the two every system can show. */
export function weightsOf(font: string | undefined, theme: Theme, uploads: UploadedFont[]): number[] {
  if (font === undefined) return [400, 700];
  const family = familyOf(font, theme);
  return uploads.find(f => f.family === family)?.weights ?? FONTS.find(f => f.family === family)?.weights ?? [400, 700];
}

/** What the B button should switch to: the nearest real bold, or back to a normal weight. */
export function toggleBold(weight: number | undefined, weights: number[]): number {
  if ((weight ?? 400) >= 600) return weights.reduce((a, b) => (Math.abs(b - 400) < Math.abs(a - 400) ? b : a), weights[0]);
  return weights.reduce((a, b) => (Math.abs(b - 700) < Math.abs(a - 700) ? b : a), weights[weights.length - 1]);
}

/** Point sizes for the size menu and the + and - buttons. */
export const SIZES = [8, 10, 12, 14, 16, 18, 20, 24, 28, 32, 36, 40, 48, 54, 60, 72, 88, 96, 120, 144, 200];
export function stepSize(pt: number, dir: 1 | -1): number {
  if (dir > 0) return SIZES.find(s => s > pt + 0.05) ?? Math.min(600, Math.round(pt * 1.15));
  if (pt > SIZES[SIZES.length - 1]) return Math.max(SIZES[SIZES.length - 1], Math.round(pt / 1.15));
  return [...SIZES].reverse().find(s => s < pt - 0.05) ?? Math.max(1, Math.floor(pt - 1));
}

const RECENT = 'ks-recent-fonts';
export function recentFonts(): string[] {
  try { const v: unknown = JSON.parse(localStorage.getItem(RECENT) ?? '[]'); return Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string').slice(0, 5) : []; } catch { return []; }
}
export function rememberFont(family: string): void {
  if (family.startsWith('@')) return;
  try { localStorage.setItem(RECENT, JSON.stringify([family, ...recentFonts().filter(f => f !== family)].slice(0, 5))); } catch { /* not remembered in a private window */ }
}
