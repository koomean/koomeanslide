import type { ImageSource, PdfImage } from './walk';
import { encodePng } from './png';

export type AnyCanvas = HTMLCanvasElement | OffscreenCanvas;
export type CanvasMaker = (w: number, h: number) => AnyCanvas;

/** undefined where there is no canvas at all, as in some test environments. */
export function defaultCanvasMaker(): CanvasMaker | undefined {
  if (typeof document !== 'undefined' && typeof HTMLCanvasElement !== 'undefined') {
    return (w, h) => { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; };
  }
  return typeof OffscreenCanvas !== 'undefined' ? (w, h) => new OffscreenCanvas(w, h) : undefined;
}

export const encodeCanvas = (canvas: AnyCanvas, type: string, quality?: number): Promise<Blob> => ('convertToBlob' in canvas
  ? canvas.convertToBlob({ type, quality })
  : new Promise((resolve, reject) => { canvas.toBlob(b => { if (b) resolve(b); else reject(new Error('canvas')); }, type, quality); }));

const JPEG_QUALITY = 0.92;

/** PNG keeps text and flat areas sharp; pages full of photos would become huge, so those use JPEG. */
export async function encodePage(canvas: AnyCanvas): Promise<Blob> {
  const png = await encodeCanvas(canvas, 'image/png');
  if (png.size < 1_200_000) return png;
  const jpeg = await encodeCanvas(canvas, 'image/jpeg', JPEG_QUALITY);
  return jpeg.size < png.size ? jpeg : png;
}

/** Raw samples of pdf.js to RGB or RGBA. Kinds: 1 is one bit per pixel, 2 is RGB, 3 is RGBA. */
export function toPixels(img: PdfImage, stencil?: string): { pixels: Uint8Array; channels: 3 | 4; opaque: boolean } | null {
  const { width: w, height: h, data } = img;
  if (!data) return null;
  const count = w * h;
  if (stencil || img.kind === 1) {
    const row = (w + 7) >> 3;
    if (data.length < row * h) return null;
    const hex = (stencil ?? '#000000ff').slice(1).padEnd(8, 'f'), ink = [0, 2, 4, 6].map(i => parseInt(hex.slice(i, i + 2), 16));
    const pixels = new Uint8Array(count * 4);
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const bit = (data[y * row + (x >> 3)] >> (7 - (x & 7))) & 1, at = (y * w + x) * 4;
        // In a stencil a 0 is painted; in a picture it is black.
        if (stencil) { if (!bit) pixels.set(ink, at); } else pixels.set(bit ? [255, 255, 255, 255] : [0, 0, 0, 255], at);
      }
    }
    return { pixels, channels: 4, opaque: !stencil };
  }
  const bytes = data instanceof Uint8Array ? data : new Uint8Array(data.buffer, data.byteOffset, data.byteLength);
  if (img.kind === 2 && bytes.length >= count * 3) return { pixels: bytes, channels: 3, opaque: true };
  if (bytes.length < count * 4) return null;
  let opaque = true;
  for (let i = 3; i < count * 4 && opaque; i += 4) opaque = bytes[i] === 255;
  return { pixels: bytes, channels: 4, opaque };
}

function rgba({ pixels, channels }: { pixels: Uint8Array; channels: 3 | 4 }, count: number): Uint8ClampedArray<ArrayBuffer> {
  const out = new Uint8ClampedArray(count * 4);
  if (channels === 4) { out.set(pixels.subarray(0, count * 4)); return out; }
  for (let i = 0, j = 0; i < count * 4; i += 4, j += 3) { out[i] = pixels[j]; out[i + 1] = pixels[j + 1]; out[i + 2] = pixels[j + 2]; out[i + 3] = 255; }
  return out;
}

/** Pictures above this many pixels are likely photos, where a PNG would be many times larger. */
const PHOTO = 300_000;

export async function encodeImage(source: ImageSource, make?: CanvasMaker): Promise<Blob | null> {
  const { image, stencil } = source, { width: w, height: h } = image;
  if (image.bitmap) {
    const canvas = make?.(w, h), ctx = canvas?.getContext('2d') as CanvasRenderingContext2D | null | undefined;
    if (!canvas || !ctx) return null;
    ctx.drawImage(image.bitmap, 0, 0, w, h);
    if (stencil) { ctx.globalCompositeOperation = 'source-in'; ctx.fillStyle = stencil; ctx.fillRect(0, 0, w, h); }
    if (stencil || w * h < PHOTO) return encodeCanvas(canvas, 'image/png');
    const pixels = ctx.getImageData(0, 0, w, h).data;
    for (let i = 3; i < pixels.length; i += 4) if (pixels[i] !== 255) return encodeCanvas(canvas, 'image/png');
    return encodeCanvas(canvas, 'image/jpeg', JPEG_QUALITY);
  }
  const raw = toPixels(image, stencil);
  if (!raw) return null;
  if (raw.opaque && w * h >= PHOTO && make) {
    const canvas = make(w, h), ctx = canvas.getContext('2d') as CanvasRenderingContext2D | null;
    if (ctx) { ctx.putImageData(new ImageData(rgba(raw, w * h), w, h), 0, 0); return encodeCanvas(canvas, 'image/jpeg', JPEG_QUALITY); }
  }
  return new Blob([encodePng(raw.pixels, w, h, raw.channels)], { type: 'image/png' });
}
