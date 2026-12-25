import { IMAGE_MIMES } from '../model/validate';
import { readBytes, type Bytes } from './bytes';
import { AssetError } from './errors';
import { withoutPrivateData } from './metadata';
import { rasterSize } from './raster';
import { decodeSvg, sanitizeSvg } from './svg';

export const MAX_SIDE = 4096;
/** Matches the per-entry limit of a .kslide file, with room to spare. */
export const MAX_ASSET_BYTES = 50 * 1024 * 1024;
const MAX_SOURCE_BYTES = 200 * 1024 * 1024;
/** Decoding takes four bytes for each, so this is a gigabyte. The largest phone photos have 200 million. */
const MAX_SOURCE_PIXELS = 268_000_000;

const latin = (bytes: Uint8Array, from: number, to: number): string => String.fromCharCode(...bytes.subarray(from, to));
const starts = (bytes: Uint8Array, ...sig: number[]): boolean => sig.every((b, i) => bytes[i] === b);

/** The real type, read from the bytes. Includes a few types that are not stored as they are but may be converted. */
export function sniffImage(bytes: Uint8Array): string | undefined {
  if (starts(bytes, 0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a)) return 'image/png';
  if (starts(bytes, 0xff, 0xd8, 0xff)) return 'image/jpeg';
  if (/^GIF8[79]a/.test(latin(bytes, 0, 6))) return 'image/gif';
  if (latin(bytes, 0, 4) === 'RIFF' && latin(bytes, 8, 12) === 'WEBP') return 'image/webp';
  if (latin(bytes, 4, 8) === 'ftyp') {
    const size = Math.min(bytes.length, 256, new DataView(bytes.buffer, bytes.byteOffset).getUint32(0)), brands = latin(bytes, 8, size);
    if (/avi[fs]/.test(brands)) return 'image/avif';
    if (/hei[cxms]|hev[cxms]|mif1|msf1/.test(brands)) return 'image/heic';
    return undefined;
  }
  if (starts(bytes, 0x42, 0x4d) && bytes.length > 26) return 'image/bmp';
  if (starts(bytes, 0x49, 0x49, 0x2a, 0) || starts(bytes, 0x4d, 0x4d, 0, 0x2a)) return 'image/tiff';
  if (starts(bytes, 0, 0, 1, 0) && bytes.length > 22) return 'image/x-icon';
  const head = decodeSvg(bytes.subarray(0, 4096)).replace(/^\ufeff/, '');
  const text = head.replace(/^(\s+|<\?[\s\S]*?\?>|<!--[\s\S]*?-->|<!DOCTYPE[^[>]*(\[[\s\S]*?\]\s*)?>)*/i, '');
  // A long comment or DOCTYPE can push the root past the first 4 KB.
  if (/^<([\w-]+:)?svg[\s>/]/i.test(text) || (/^\s*<(\?xml|!)/.test(head) && /<([\w-]+:)?svg[\s>]/i.test(decodeSvg(bytes.subarray(0, 262_144))))) return 'image/svg+xml';
  return undefined;
}

type Canvas = OffscreenCanvas | HTMLCanvasElement;

function makeCanvas(w: number, h: number): Canvas {
  if (typeof OffscreenCanvas !== 'undefined') return new OffscreenCanvas(w, h);
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  return canvas;
}

const encode = (canvas: Canvas, type: string, quality: number): Promise<Blob> => ('convertToBlob' in canvas
  ? canvas.convertToBlob({ type, quality })
  : new Promise((resolve, reject) => { canvas.toBlob(b => { if (b) resolve(b); else reject(new AssetError('too-large')); }, type, quality); }));

async function redraw(bitmap: ImageBitmap, maxSide: number, type: string, quality: number): Promise<{ blob: Blob; w: number; h: number }> {
  const k = Math.min(1, maxSide / Math.max(bitmap.width, bitmap.height));
  const w = Math.max(1, Math.round(bitmap.width * k)), h = Math.max(1, Math.round(bitmap.height * k));
  const canvas = makeCanvas(w, h);
  const ctx = canvas.getContext('2d') as OffscreenCanvasRenderingContext2D | CanvasRenderingContext2D | null;
  if (!ctx) throw new AssetError('too-large');
  ctx.imageSmoothingQuality = 'high';
  if (type === 'image/jpeg') { ctx.fillStyle = '#ffffff'; ctx.fillRect(0, 0, w, h); }
  ctx.drawImage(bitmap, 0, 0, w, h);
  return { blob: await encode(canvas, type, quality), w, h };
}

export interface PreparedImage { blob: Blob; bytes: Bytes; mime: string; w: number; h: number }

/** Checks, measures and, only where needed, converts or shrinks a picture. Place, time and other private data of photos are removed. */
export async function prepareImage(file: Blob): Promise<PreparedImage> {
  if (file.size > MAX_SOURCE_BYTES) throw new AssetError('too-large');
  const bytes = await readBytes(file), found = sniffImage(bytes);
  if (!found) throw new AssetError('unsupported-type');

  if (found === 'image/svg+xml') {
    const { text, w, h, changed } = sanitizeSvg(decodeSvg(bytes)), clean = changed ? new TextEncoder().encode(text) : bytes;
    if (clean.length > MAX_ASSET_BYTES) throw new AssetError('too-large');
    return { blob: new Blob([clean], { type: found }), bytes: clean, mime: found, w, h };
  }

  const stored = (IMAGE_MIMES as readonly string[]).includes(found);
  const size = rasterSize(bytes), clean = withoutPrivateData(bytes, found);
  if (size && size.w * size.h > MAX_SOURCE_PIXELS) throw new AssetError('too-large');
  let bitmap: ImageBitmap;
  try { bitmap = await createImageBitmap(new Blob([clean ?? bytes], { type: found })); } catch (cause) { throw new AssetError(stored ? 'damaged' : 'unsupported-type', { cause }); }
  try {
    const { width: w, height: h } = bitmap, large = Math.max(w, h) > MAX_SIDE;
    if (stored && clean && (!large || found === 'image/gif')) {
      if (clean.length > MAX_ASSET_BYTES) throw new AssetError('too-large');
      return { blob: new Blob([clean], { type: found }), bytes: clean, mime: found, w, h };
    }
    // Photo formats become JPEG. The others may be transparent; browsers that cannot write WebP answer with PNG.
    const target = ['image/jpeg', 'image/heic', 'image/bmp', 'image/tiff'].includes(found) ? 'image/jpeg' : 'image/webp';
    const drawn = await redraw(bitmap, MAX_SIDE, target, 0.92), raw = await readBytes(drawn.blob), mime = sniffImage(raw);
    const out = (mime ? withoutPrivateData(raw, mime) : null) ?? raw;   // Safari writes a few notes of its own
    if (!mime || out.length > MAX_ASSET_BYTES) throw new AssetError('too-large');
    return { blob: new Blob([out], { type: mime }), bytes: out, mime, w: drawn.w, h: drawn.h };
  } finally { bitmap.close(); }
}

/** A JPEG no larger than `maxBytes`, for thumbnails in files and shared links. Undefined when the picture cannot be read. */
export async function toJpegThumb(blob: Blob, maxBytes = 512 * 1024): Promise<Blob | undefined> {
  const head = new Uint8Array(await blob.slice(0, 32).arrayBuffer());
  if (sniffImage(head) === 'image/jpeg' && blob.size <= maxBytes) return blob;
  if (typeof createImageBitmap === 'undefined') return undefined;
  let bitmap: ImageBitmap;
  try { bitmap = await createImageBitmap(blob); } catch { return undefined; }
  try {
    for (const [side, quality] of [[1280, 0.82], [960, 0.7], [640, 0.6]]) {
      const out = await redraw(bitmap, side, 'image/jpeg', quality);
      if (out.blob.size <= maxBytes) return out.blob;
    }
    return undefined;
  } finally { bitmap.close(); }
}
