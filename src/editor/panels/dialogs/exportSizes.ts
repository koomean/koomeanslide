export type ExportQuality = 'screen' | 'large' | 'print';

/** Pictures with more pixels fail on phones, and the renderer makes them smaller (see exporters/images.ts). */
const MAX_PIXELS = 24_000_000;
/** 96 slide pixels are one inch, so this gives 300 dots per inch on paper. */
const PRINT = 300 / 96;

/** Scale for a quality and the pixels that come out, for slides of any shape. */
export function exportSize(slide: { w: number; h: number }, quality: ExportQuality): { scale: number; w: number; h: number } {
  const long = Math.max(slide.w, slide.h), large = 2880 / long;
  const wanted = quality === 'screen' ? 1920 / long : quality === 'large' ? large : Math.max(PRINT, large);
  const scale = Math.min(wanted, Math.sqrt(MAX_PIXELS / (slide.w * slide.h)));
  return { scale, w: Math.round(slide.w * scale), h: Math.round(slide.h * scale) };
}
export const EXPORT_QUALITIES: ExportQuality[] = ['screen', 'large', 'print'];
