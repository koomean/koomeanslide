/** Text measuring behind a small interface, so layout is a pure function that tests can feed with fixed widths. */

export interface FontSpec { family: string /* CSS font-family list */; weight: number; italic: boolean; size: number }
export interface Measurer {
  /** Advance width in px without letter spacing. `spaced` is true when spacing will be added, which switches ligatures off. */
  width(text: string, font: FontSpec, spaced: boolean): number;
  /** CSS font box: fontBoundingBoxAscent / Descent of the first available family. */
  metrics(font: FontSpec): { ascent: number; descent: number };
}

export const fontShorthand = (f: FontSpec): string => `${f.italic ? 'italic ' : ''}${f.weight} ${f.size}px ${f.family}`;

type Context = CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D;

export function canvasMeasurer(ctx: Context): Measurer {
  let current = '';
  const use = (font: FontSpec, spaced: boolean) => {
    const key = `${spaced ? 's' : ''}${fontShorthand(font)}`;
    if (key === current) return;
    current = key;
    ctx.font = fontShorthand(font);
    // Any spacing at all makes the browser drop ligatures, as it does for the drawn text.
    if ('letterSpacing' in ctx) ctx.letterSpacing = spaced ? '0.001px' : '0px';
    if ('textRendering' in ctx) ctx.textRendering = 'geometricPrecision';
    if ('fontKerning' in ctx) ctx.fontKerning = 'normal';
  };
  return {
    width(text, font, spaced) { use(font, spaced); return ctx.measureText(text).width; },
    metrics(font) {
      use(font, false);
      const m = ctx.measureText('x');
      const ascent = m.fontBoundingBoxAscent, descent = m.fontBoundingBoxDescent;
      return Number.isFinite(ascent) && Number.isFinite(descent) ? { ascent, descent } : { ascent: font.size, descent: font.size * 0.3 };
    },
  };
}

/** Rough widths for places without a canvas, such as server rendering in tests. */
export const roughMeasurer: Measurer = {
  width(text, font) {
    let em = 0;
    for (const ch of text) {
      if (/\p{M}/u.test(ch) || ch === '\u200b') continue;
      if (/[\u2e80-\u9fff\uac00-\ud7ff]|\p{Extended_Pictographic}/u.test(ch) && !/\d/.test(ch)) em += 1;
      else if (/[ijlI.,:;'|! ]/.test(ch)) em += 0.27;
      else if (/[mwMW@]/.test(ch)) em += 0.85;
      else if (/\p{Lu}/u.test(ch)) em += 0.64;
      else em += 0.55;
    }
    return em * font.size * (font.weight >= 600 ? 1.05 : 1);
  },
  metrics: font => ({ ascent: font.size, descent: font.size * 0.3 }),
};

function detect(): Measurer {
  let ctx: Context | null = null;
  try {
    // A page canvas sees the page's web fonts in every browser; OffscreenCanvas is only for workers.
    if (typeof document !== 'undefined') ctx = document.createElement('canvas').getContext('2d');
    else if (typeof OffscreenCanvas !== 'undefined') ctx = new OffscreenCanvas(1, 1).getContext('2d');
  } catch { ctx = null; }
  return ctx && typeof ctx.measureText === 'function' ? canvasMeasurer(ctx) : roughMeasurer;
}

const LIMIT = 30000;
let base: Measurer | null = null;
let widths = new Map<string, number>();
let boxes = new Map<string, { ascent: number; descent: number }>();
const listeners = new Set<() => void>();

const cached: Measurer = {
  width(text, font, spaced) {
    if (!text) return 0;
    const key = `${font.family}|${font.weight}|${font.italic ? 1 : 0}${spaced ? 1 : 0}|${font.size}|${text}`;
    let v = widths.get(key);
    if (v === undefined) {
      if (widths.size > LIMIT) widths.clear();
      v = (base ??= detect()).width(text, font, spaced);
      widths.set(key, v);
    }
    return v;
  },
  metrics(font) {
    const key = `${font.family}|${font.weight}|${font.italic ? 1 : 0}|${font.size}`;
    let v = boxes.get(key);
    if (!v) {
      if (boxes.size > LIMIT) boxes.clear();
      boxes.set(key, v = (base ??= detect()).metrics(font));
    }
    return v;
  },
};

export const getMeasurer = (): Measurer => cached;

/** Forgets every measured width. Called when fonts finish loading. */
export function resetMeasurements(): void {
  widths = new Map();
  boxes = new Map();
  for (const cb of listeners) cb();
}

/** Layout caches drop their results through this. */
export function onMeasurementsReset(cb: () => void): () => void {
  listeners.add(cb);
  return () => listeners.delete(cb);
}

/** Replaces the measurer, for tests and workers. null goes back to the canvas. */
export function setMeasurer(m: Measurer | null): void {
  base = m;
  resetMeasurements();
}
