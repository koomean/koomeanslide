/* Facts from the headers of picture files, read without decoding them. */

const latin = (bytes: Uint8Array, from: number, to: number): string => String.fromCharCode(...bytes.subarray(from, to));

export interface JpegPart { marker: number; from: number; to: number }

/** The parts of a JPEG up to its end mark, each from its 0xff to the end of its data. A scan (0xda) includes the picture data after it. Stops early at anything else. */
export function* jpegParts(bytes: Uint8Array): Generator<JpegPart> {
  for (let at = 2; at + 2 <= bytes.length;) {
    if (bytes[at] !== 0xff) return;
    const marker = bytes[at + 1];
    if (marker === 0xff) { at++; continue; }   // padding
    const alone = marker === 0x01 || (marker >= 0xd0 && marker <= 0xd9);
    let to = alone ? at + 2 : at + 2 + ((bytes[at + 2] << 8) | bytes[at + 3]);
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
    if (latin(bytes, 0, 3) === 'GIF') return { w: view.getUint16(6, true), h: view.getUint16(8, true) };
    if (bytes[0] === 0xff && bytes[1] === 0xd8) {
      for (const { marker, from } of jpegParts(bytes)) {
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
      const head = new TextDecoder('latin1').decode(bytes.subarray(0, 262_144));
      for (let at = head.indexOf('ispe'); at >= 0; at = head.indexOf('ispe', at + 4)) {
        const w = view.getUint32(at + 8), h = view.getUint32(at + 12);
        if (!best || w * h > best.w * best.h) best = { w, h };
      }
      return best;
    }
  } catch { /* cut off */ }
  return undefined;
}
