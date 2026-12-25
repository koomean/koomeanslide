/* Facts from the headers of picture files, read without decoding them. */

const latin = (bytes: Uint8Array, from: number, to: number): string => String.fromCharCode(...bytes.subarray(from, to));
const starts = (bytes: Uint8Array, ...sig: number[]): boolean => sig.every((b, i) => bytes[i] === b);

/** The type of a picture made of pixels, read from the bytes. Includes a few that are not stored as they are but may be converted. */
export function sniffRaster(bytes: Uint8Array): string | undefined {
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
  return undefined;
}

/** The bytes of a data: address, read the way browsers do. Undefined when it is damaged. */
export function dataBytes(address: string): Uint8Array<ArrayBuffer> | undefined {
  const head = /^\s*data:([^,]*),/i.exec(address);
  if (!head) return undefined;
  const body = address.slice(head[0].length).split('#', 1)[0];
  try {
    const text = body.includes('%') ? body.replace(/%([0-9a-f]{2})/gi, (_, hex: string) => String.fromCharCode(parseInt(hex, 16))) : body;
    const raw = /;[ \t\n]*base64[ \t\n]*$/i.test(head[1]) ? atob(text.replace(/[ \t\n\r\f]+/g, '')) : text, bytes = new Uint8Array(raw.length);
    for (let i = 0; i < raw.length; i++) bytes[i] = raw.charCodeAt(i);
    return bytes;
  } catch { return undefined; }
}

export interface JpegPart { marker: number; from: number; to: number }

/** The parts of a JPEG up to its end mark, each from its 0xff to the end of its data. A scan (0xda) includes the picture data after it.
 *  Stops early at anything else, unless `lenient`, which goes on to the next part as browsers do. */
export function* jpegParts(bytes: Uint8Array, lenient = false): Generator<JpegPart> {
  for (let at = 2; at + 2 <= bytes.length;) {
    const marker = bytes[at + 1];
    if (bytes[at] !== 0xff || !marker) {
      if (!lenient) return;
      at = bytes.indexOf(0xff, at + 1);
      if (at < 0) return;
      continue;
    }
    if (marker === 0xff) { at++; continue; }   // padding
    const alone = marker === 0x01 || (marker >= 0xd0 && marker <= 0xd9);
    let to = alone ? at + 2 : at + 2 + ((bytes[at + 2] << 8) | bytes[at + 3]);
    if (lenient && !alone) to = Math.max(to, at + 4);
    if (to > bytes.length || (!alone && !(to >= at + 4))) return;
    if (marker === 0xda) {
      // Inside the data 0xff is followed by 0, by a restart mark or by more padding.
      for (to = bytes.indexOf(0xff, to); to >= 0; to = bytes.indexOf(0xff, to + 1)) { const next = bytes[to + 1]; if (next && next !== 0xff && !(next >= 0xd0 && next <= 0xd7)) break; }
      if (to < 0) to = bytes.length;
    }
    yield { marker, from: at, to };
    if (marker === 0xd9) return;
    at = to;
  }
}

/** Width and height as stored, before any rotation. Undefined when the header is not understood. */
export function rasterSize(bytes: Uint8Array): { w: number; h: number } | undefined {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.length), le24 = (at: number) => view.getUint16(at, true) | (bytes[at + 2] << 16);
  try {
    if (bytes[0] === 0x89 && latin(bytes, 12, 16) === 'IHDR') return { w: view.getUint32(16), h: view.getUint32(20) };
    if (latin(bytes, 0, 3) === 'GIF') {
      // Browsers make room for a first picture that is larger than the file says.
      let w = view.getUint16(6, true), h = view.getUint16(8, true), at = 13 + (bytes[10] & 0x80 ? 3 << ((bytes[10] & 7) + 1) : 0);
      while (bytes[at] === 0x21) { at += 2; while (bytes[at]) at += bytes[at] + 1; at++; }
      if (bytes[at] === 0x2c && at + 9 <= bytes.length) { w = Math.max(w, view.getUint16(at + 5, true)); h = Math.max(h, view.getUint16(at + 7, true)); }
      return { w, h };
    }
    if (bytes[0] === 0xff && bytes[1] === 0xd8) {
      for (const { marker, from } of jpegParts(bytes, true)) {
        // The frame headers, without the three markers in between that mean something else.
        if (marker >= 0xc0 && marker <= 0xcf && marker !== 0xc4 && marker !== 0xc8 && marker !== 0xcc) return { w: view.getUint16(from + 7), h: view.getUint16(from + 5) };
      }
      return undefined;
    }
    if (latin(bytes, 8, 12) === 'WEBP') {
      const kind = latin(bytes, 12, 16);
      if (kind === 'VP8X') return { w: le24(24) + 1, h: le24(27) + 1 };
      if (kind === 'VP8 ') return { w: view.getUint16(26, true) & 0x3fff, h: view.getUint16(28, true) & 0x3fff };
      if (kind === 'VP8L') { const n = view.getUint32(21, true); return { w: (n & 0x3fff) + 1, h: ((n >>> 14) & 0x3fff) + 1 }; }
      return undefined;
    }
    if (latin(bytes, 4, 8) === 'ftyp') {
      // AVIF and HEIC list the size of every picture inside, thumbnails and tiles included. The largest one counts.
      let best: { w: number; h: number } | undefined;
      let head = new TextDecoder('latin1').decode(bytes.subarray(0, 262_144));
      if (!head.includes('ispe')) head = new TextDecoder('latin1').decode(bytes);
      for (let at = head.indexOf('ispe'); at >= 0; at = head.indexOf('ispe', at + 4)) {
        const w = view.getUint32(at + 8), h = view.getUint32(at + 12);
        if (!best || w * h > best.w * best.h) best = { w, h };
      }
      return best;
    }
  } catch { /* cut off */ }
  return undefined;
}
