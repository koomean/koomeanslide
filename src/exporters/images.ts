import type { Deck, Id, Slide } from '../model/types';
import { embedFontCss } from '../fonts';
import type { GlassRegion } from '../render/staticSvg';
import { getAssetBlob } from '../storage/assets';
import { usedAssets } from '../model/validate';
import { keySlide } from '../player/keySlide';
import { blurredCopy, canvasFilters } from './blur';

export interface RenderOptions { scale: number; format: 'png' | 'jpeg'; quality?: number }

/** Data URLs are kept between slides of one export, because decks reuse pictures and fonts. */
export interface RenderCache { assets: Map<Id, Promise<string>>; fontCss?: Promise<string>; fontsReady?: boolean }
export const createCache = (): RenderCache => ({ assets: new Map() });

/** Pictures larger than this many pixels fail on phones, so the scale is reduced to fit. */
const MAX_PIXELS = 24_000_000;

export async function renderSlide(deck: Deck, index: number, options: RenderOptions, cache = createCache()): Promise<Blob> {
  const canvas = await renderCanvas(deck, index, options.scale, cache);
  const type = options.format === 'png' ? 'image/png' : 'image/jpeg';
  return new Promise((resolve, reject) =>
    canvas.toBlob(b => (b ? resolve(b) : reject(new Error('export-failed'))), type, options.quality ?? 0.92));
}

export async function renderThumb(deck: Deck, index: number, width: number): Promise<Blob> {
  return renderSlide(deck, index, { scale: width / deck.size.w, format: 'jpeg', quality: 0.82 });
}

/** For a picture that goes into a file or a link. Those work without it, so it gets a few seconds and no more. */
export function inTime(picture: Promise<Blob | undefined>, signal?: AbortSignal): Promise<Blob | undefined> {
  return new Promise(resolve => {
    const done = (blob?: Blob) => { clearTimeout(timer); resolve(blob); }, timer = setTimeout(done, 6000);
    signal?.addEventListener('abort', () => done(), { once: true });
    picture.then(done, () => done());
  });
}

export const renderCanvas = (deck: Deck, index: number, wanted: number, cache = createCache()): Promise<HTMLCanvasElement> =>
  paintSlide(deck, keySlide(deck, deck.slides[index]), wanted, cache);

/** `slide` comes from keySlide. The elements in `mute` are drawn without their text. */
export async function paintSlide(deck: Deck, slide: Slide, wanted: number, cache: RenderCache, mute?: ReadonlySet<Id>): Promise<HTMLCanvasElement> {
  const { w, h } = deck.size;
  const scale = Math.min(wanted, Math.sqrt(MAX_PIXELS / (w * h)));
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(w * scale));
  canvas.height = Math.max(1, Math.round(h * scale));
  const ctx = canvas.getContext('2d')!;
  ctx.imageSmoothingQuality = 'high';
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  cache.fontCss ??= embedFontCss(deck);
  const fontCss = await cache.fontCss;
  const hrefs = await assetHrefs(deck, slide, cache);
  // react-dom/server is only needed here, so it stays out of the main bundle.
  const { glassRegions, renderSlideSvg } = await import('../render/staticSvg');
  const assetHref = (id: Id) => hrefs.get(id);
  let drawn = -1; // nothing yet, not even the background
  const paintUpTo = async (to: number) => {
    if (to <= drawn) return;
    const svg = renderSlideSvg(slide, deck, { assetHref, css: fontCss, background: drawn < 0, range: [Math.max(0, drawn), to], mute });
    drawn = to;
    await drawSvg(ctx, svg, canvas.width, canvas.height, cache);
  };
  // Glass blurs whatever lies under it, which SVG cannot do. The slide is drawn up to each glass element, then the canvas is blurred inside it.
  for (const region of glassRegions(slide)) {
    await paintUpTo(region.index);
    blurInside(ctx, region, scale);
  }
  await paintUpTo(slide.elements.length);
  return canvas;
}

function blurInside(ctx: CanvasRenderingContext2D, region: GlassRegion, scale: number): void {
  const { width, height } = ctx.canvas, sigma = region.blur * scale, native = canvasFilters();
  let copy: HTMLCanvasElement;
  if (native) {
    copy = document.createElement('canvas');
    copy.width = width; copy.height = height;
    copy.getContext('2d')!.drawImage(ctx.canvas, 0, 0);
  } else copy = blurredCopy(ctx.canvas, sigma, region.saturation);
  const m = region.matrix;
  ctx.save();
  ctx.setTransform(m[0] * scale, m[1] * scale, m[2] * scale, m[3] * scale, m[4] * scale, m[5] * scale);
  ctx.clip(new Path2D(region.d), region.evenOdd ? 'evenodd' : 'nonzero');
  ctx.resetTransform();
  ctx.globalAlpha = region.opacity;
  if (native) ctx.filter = `blur(${sigma}px) saturate(${region.saturation})`;
  ctx.drawImage(copy, 0, 0, width, height);
  ctx.restore();
}

const SAFARI = typeof navigator !== 'undefined' && /^((?!chrome|android).)*safari/i.test(navigator.userAgent);

/**
 * A browser draws an SVG picture before the fonts inside it are unpacked, which leaves the text out or in another font.
 * So the picture is first drawn on a canvas nobody sees. Chrome needs that once for a set of fonts, Safari for every picture.
 */
async function drawSvg(ctx: CanvasRenderingContext2D, svg: string, w: number, h: number, cache: RenderCache): Promise<void> {
  const url = URL.createObjectURL(new Blob([svg], { type: 'image/svg+xml' }));
  try {
    const img = new Image(w, h);
    img.src = url;
    await img.decode();
    if (SAFARI || !cache.fontsReady) {
      const trial = document.createElement('canvas');
      trial.width = Math.min(w, 640); trial.height = Math.min(h, 640);
      trial.getContext('2d')!.drawImage(img, 0, 0, trial.width, trial.height);
      await new Promise(resolve => setTimeout(resolve, 120));
      cache.fontsReady = true;
    }
    ctx.drawImage(img, 0, 0, w, h);
  } finally {
    URL.revokeObjectURL(url);
  }
}

async function assetHrefs(deck: Deck, slide: Slide, cache: RenderCache): Promise<Map<Id, string>> {
  const ids = [...usedAssets({ ...deck, slides: [slide] })].filter(id => deck.assets[id]?.kind === 'image');
  const out = new Map<Id, string>();
  await Promise.all(ids.map(async id => {
    if (!cache.assets.has(id)) cache.assets.set(id, getAssetBlob(id).then(b => (b ? toDataUrl(b) : '')));
    const href = await cache.assets.get(id)!;
    if (href) out.set(id, href);
  }));
  return out;
}

const toDataUrl = (blob: Blob): Promise<string> => new Promise((resolve, reject) => {
  const reader = new FileReader();
  reader.onload = () => resolve(reader.result as string);
  reader.onerror = () => reject(reader.error);
  reader.readAsDataURL(blob);
});
