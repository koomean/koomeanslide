import { crc32, type Bytes } from './bytes';
import { jpegParts } from './raster';

/* Photos say where and when they were taken, with which device, and sometimes by whom. Whoever gets a deck gets its
   pictures, so all of that is removed before a picture is stored or packed. The picture itself is copied as it is. */

const ascii = (text: string): number[] => [...text].map(c => c.charCodeAt(0));
const latin = (bytes: Uint8Array, from: number, to: number): string => String.fromCharCode(...bytes.subarray(from, to));
const u32 = (n: number): number[] => [n >>> 24, (n >>> 16) & 255, (n >>> 8) & 255, n & 255];

/** Which way up the picture is, 1 to 8, from the TIFF block that Exif data is. Undefined when it is upright or not said. */
function turnOf(tiff: Uint8Array): number | undefined {
  try {
    const view = new DataView(tiff.buffer, tiff.byteOffset, tiff.length), little = tiff[0] === 0x49, at = view.getUint32(4, little);
    for (let i = 0, n = view.getUint16(at, little); i < n; i++) {
      const entry = at + 2 + 12 * i;
      if (view.getUint16(entry, little) !== 0x0112) continue;
      const turn = view.getUint16(entry + 8, little);
      return turn > 1 && turn <= 8 ? turn : undefined;
    }
  } catch { /* cut off */ }
  return undefined;
}
/** Exif data that says nothing but the turn. */
const onlyTurn = (turn: number): number[] => [...ascii('MM'), 0, 42, ...u32(8), 0, 1, 0x01, 0x12, 0, 3, ...u32(1), 0, turn, 0, 0, ...u32(0)];

/** Puts the pieces together. Gives back `bytes` itself when nothing changed, so a clean picture keeps its hash. */
function join(bytes: Bytes, pieces: ArrayLike<number>[]): Bytes {
  const size = pieces.reduce((n, p) => n + p.length, 0), out = new Uint8Array(size);
  let at = 0;
  for (const piece of pieces) { out.set(piece, at); at += piece.length; }
  return size === bytes.length && out.every((b, i) => b === bytes[i]) ? bytes : out;
}

/** Null when something in the file is not understood. */
function cleanJpeg(bytes: Bytes): Bytes | null {
  const pieces: ArrayLike<number>[] = [bytes.subarray(0, 2)];
  let turned = false, drawn = false, end = 2;
  for (const { marker, from, to } of jpegParts(bytes)) {
    const name = marker >= 0xe0 && marker <= 0xef ? latin(bytes, from + 4, Math.min(to, from + 16)) : '';
    end = to;
    if (marker === 0xd9) { pieces.push(bytes.subarray(from, to)); return drawn ? join(bytes, pieces) : null; }
    if (marker === 0xda) drawn = true;
    if (marker === 0xe1 && name.startsWith('Exif\0') && !turned) {
      const turn = turnOf(bytes.subarray(from + 10, to)), tiff = turn && onlyTurn(turn);
      turned = true;
      if (tiff) pieces.push([0xff, 0xe1, 0, tiff.length + 8, ...ascii('Exif\0\0'), ...tiff]);
    // Of the blocks that programs add, a picture needs its colour profile and what tells how its colours are stored.
    } else if (marker < 0xe0 || (marker > 0xef && marker !== 0xfe) || name.startsWith('JFIF\0') || name.startsWith('ICC_PROFILE\0') || name.startsWith('Adobe')) pieces.push(bytes.subarray(from, to));
  }
  return drawn && end === bytes.length ? join(bytes, pieces) : null;   // cut off in the middle of the picture, which browsers still show
}

const PNG_KEPT = /^(IHDR|PLTE|IDAT|IEND|tRNS|gAMA|cHRM|sRGB|iCCP|sBIT|cICP|mDCV|cLLI|bKGD|pHYs|acTL|fcTL|fdAT)$/;

function cleanPng(bytes: Bytes): Bytes | null {
  const pieces: ArrayLike<number>[] = [bytes.subarray(0, 8)], view = new DataView(bytes.buffer, bytes.byteOffset, bytes.length);
  for (let at = 8; at + 12 <= bytes.length;) {
    const name = latin(bytes, at + 4, at + 8), to = at + 12 + view.getUint32(at);
    if (to > bytes.length) return null;
    if (name === 'eXIf') {
      const turn = turnOf(bytes.subarray(at + 8, to - 4)), body = turn && [...ascii(name), ...onlyTurn(turn)];
      if (body) pieces.push([...u32(body.length - 4), ...body, ...u32(crc32(new Uint8Array(body)))]);
    } else if (PNG_KEPT.test(name)) pieces.push(bytes.subarray(at, to));
    if (name === 'IEND') return join(bytes, pieces);
    at = to;
  }
  return null;
}

function cleanWebp(bytes: Bytes): Bytes | null {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.length), end = 8 + view.getUint32(4, true), pieces: ArrayLike<number>[] = [];
  if (end > bytes.length) return null;
  let head: Bytes | undefined;
  for (let at = 12; at + 8 <= end;) {
    const name = latin(bytes, at, at + 4), size = view.getUint32(at + 4, true), to = at + 8 + size + (size & 1);
    if (at + 8 + size > end) return null;
    if (name === 'VP8X') { head = bytes.slice(at, to); head[8] &= ~0x0c; pieces.push(head); }   // the flags that announce Exif and XMP
    else if (/^(VP8 |VP8L|ICCP|ANIM|ANMF|ALPH)$/.test(name)) pieces.push(bytes.subarray(at, to));
    else if (name === 'EXIF' && head) {
      const body = bytes.subarray(at + 8, at + 8 + size), turn = turnOf(latin(body, 0, 4) === 'Exif' ? body.subarray(6) : body), tiff = turn && onlyTurn(turn);
      if (tiff) { head[8] |= 0x08; pieces.push([...ascii('EXIF'), tiff.length, 0, 0, 0, ...tiff]); }
    }
    at = to;
  }
  const size = 4 + pieces.reduce((n, p) => n + p.length, 0);
  return join(bytes, [ascii('RIFF'), u32(size).reverse(), ascii('WEBP'), ...pieces]);
}

function cleanGif(bytes: Bytes): Bytes {
  const table = (flags: number): number => (flags & 0x80 ? 3 << ((flags & 7) + 1) : 0);
  /** The end of a row of blocks, each with its length in front. */
  const skip = (at: number): number => { while (bytes[at]) at += bytes[at] + 1; return at + 1; };
  const start = 13 + table(bytes[10]), pieces: ArrayLike<number>[] = [bytes.subarray(0, start)];
  for (let at = start; at < bytes.length;) {
    const kind = bytes[at], label = bytes[at + 1];
    if (kind === 0x3b) { pieces.push([0x3b]); break; }
    if (kind !== 0x21 && kind !== 0x2c) { pieces.push(bytes.subarray(at)); break; }   // cut off or damaged; browsers show what they can
    const to = kind === 0x21 ? skip(at + 2) : skip(at + 11 + table(bytes[at + 9]));
    if (!(kind === 0x21 && (label === 0xfe || (label === 0xff && !/^(NETSCAPE2\.0|ANIMEXTS1\.0|ICCRGBG1012)$/.test(latin(bytes, at + 3, at + 14)))))) pieces.push(bytes.subarray(at, to));
    at = to;
  }
  return join(bytes, pieces);
}

/**
 * The picture without place, time, device, names, comments and hidden second pictures. A turned photo keeps its turn.
 * The same bytes when there is nothing to remove. Null when that cannot be done without drawing the picture anew.
 */
export function withoutPrivateData(bytes: Bytes, mime: string): Bytes | null {
  switch (mime) {
    case 'image/jpeg': return cleanJpeg(bytes);
    case 'image/png': return cleanPng(bytes);
    case 'image/webp': return cleanWebp(bytes);
    case 'image/gif': return cleanGif(bytes);
    // Its parts point at each other by position, so none can be cut out.
    case 'image/avif': return /Exif|rdf\+xml/.test(new TextDecoder('latin1').decode(bytes.subarray(0, 262_144))) ? null : bytes;
    default: return bytes;
  }
}
