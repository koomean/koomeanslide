import { beforeAll, describe, expect, it, vi } from 'vitest';
import { Window } from 'happy-dom';
import { makeDeck, makeImage, makeSlide } from '../src/model/factory';
import type { ImageElement } from '../src/model/types';
import { crc32, sha256Hex, type Bytes } from '../src/storage/bytes';
import { packDeck, unpackDeck } from '../src/storage/file';
import { withoutPrivateData } from '../src/storage/metadata';
import { sanitizeSvg } from '../src/storage/svg';

const PLACE = 'SECRET-PLACE';
const join = (...parts: (string | number[] | Uint8Array)[]): Bytes => new Uint8Array(parts.flatMap(p => (typeof p === 'string' ? [...p].map(c => c.charCodeAt(0)) : [...p])));
const text = (bytes: Uint8Array) => String.fromCharCode(...bytes);
const be = (n: number, size: number) => Array.from({ length: size }, (_, i) => (n >>> (8 * (size - 1 - i))) & 255);
const le = (n: number, size: number) => be(n, size).reverse();

/** Exif data with a maker, the turn and a pointer to a place, as phones write it. */
const tiff = (turn: number, little = true): Bytes => {
  const n = little ? le : be;
  return join(little ? 'II' : 'MM', n(42, 2), n(8, 4), n(3, 2), n(0x010f, 2), n(2, 2), n(13, 4), n(50, 4), n(0x0112, 2), n(3, 2), n(1, 4), n(turn, 2), [0, 0], n(0x8825, 2), n(4, 2), n(1, 4), n(50, 4), n(0, 4), PLACE, [0]);
};

const seg = (marker: number, ...data: Parameters<typeof join>) => { const d = join(...data); return join([0xff, marker], be(d.length + 2, 2), d); };
const SCAN = join(seg(0xda, [1, 1, 0, 0, 63, 0]), [1, 2, 0xff, 0, 3, 0xff, 0xd0, 4, 0xff]), JFIF = seg(0xe0, 'JFIF\0', [1, 1, 0, 0, 1, 0, 1, 0, 0]), ICC = seg(0xe2, 'ICC_PROFILE\0', [1, 1, 9]);
const TABLES = join(seg(0xdb, [0, 1, 2]), seg(0xc2, [8, 0, 9, 0, 7, 1, 1, 17, 0]));
const privateParts = [seg(0xe1, `http://ns.adobe.com/xap/1.0/\0${PLACE}`), seg(0xed, `Photoshop 3.0\0${PLACE}`), seg(0xe2, `MPF\0${PLACE}`), seg(0xfe, PLACE)];
const jpeg = (turn: number, little = true, after = '') => join([0xff, 0xd8], JFIF, seg(0xe1, 'Exif\0\0', tiff(turn, little)), ...privateParts, ICC, TABLES, SCAN, seg(0xc4, [1]), seg(0xfe, PLACE), SCAN.subarray(0, -1), [0xff, 0xd9], after);
const turnOnly = (turn: number) => seg(0xe1, 'Exif\0\0', 'MM', [0, 42, 0, 0, 0, 8, 0, 1, 1, 0x12, 0, 3, 0, 0, 0, 1, 0, turn, 0, 0, 0, 0, 0, 0]);

const chunk = (name: string, ...data: Parameters<typeof join>) => { const d = join(...data), body = join(name, d); return join(be(d.length, 4), body, be(crc32(body), 4)); };
const riff = (...parts: Uint8Array[]) => { const body = join('WEBP', ...parts); return join('RIFF', le(body.length, 4), body); };
const part = (name: string, data: Uint8Array | number[]) => join(name, le(data.length, 4), data, data.length & 1 ? [0] : []);

describe('withoutPrivateData', () => {
  it('leaves of a JPEG what is needed to show it, and its turn', () => {
    for (const little of [true, false]) {
      const clean = withoutPrivateData(jpeg(6, little, `ftypmp42 ${PLACE}`), 'image/jpeg')!;
      expect(clean).toEqual(join([0xff, 0xd8], JFIF, turnOnly(6), ICC, TABLES, SCAN, seg(0xc4, [1]), SCAN.subarray(0, -1), [0xff, 0xd9]));
      expect(withoutPrivateData(clean, 'image/jpeg')).toBe(clean);
    }
    expect(text(withoutPrivateData(jpeg(1), 'image/jpeg')!)).not.toContain('Exif');
  });
  it('does not guess about a JPEG it cannot read to the end', () => {
    const cut = jpeg(6).subarray(0, -3) as Bytes, odd = join(jpeg(6).subarray(0, 20), [1, 2, 3], jpeg(6).subarray(20));
    expect(text(withoutPrivateData(cut, 'image/jpeg')!)).not.toContain(PLACE);   // cut off in the picture, which browsers still show
    expect(withoutPrivateData(odd, 'image/jpeg')).toBeNull();
    expect(withoutPrivateData(jpeg(6).subarray(0, 60) as Bytes, 'image/jpeg')).toBeNull();
  });
  it('cleans PNG, WebP and GIF', () => {
    const head = join([0x89], 'PNG\r\n', [0x1a, 0x0a], chunk('IHDR', be(5, 4), be(6, 4), [8, 2, 0, 0, 0])), data = join(chunk('gAMA', [0, 0, 1, 1]), chunk('IDAT', [1, 2, 3]), chunk('IEND'));
    const png = join(head, chunk('eXIf', tiff(8)), chunk('tEXt', PLACE), chunk('prVt', PLACE), data, PLACE);
    expect(withoutPrivateData(png, 'image/png')).toEqual(join(head, chunk('eXIf', turnOnly(8).subarray(10)), data));
    expect(withoutPrivateData(join(head, data), 'image/png')).toEqual(join(head, data));

    const vp8x = (flags: number) => part('VP8X', [flags, 0, 0, 0, 4, 0, 0, 5, 0, 0]), picture = part('VP8 ', [1, 2, 3]);
    const webp = (turn: number) => join(riff(vp8x(0x1c), picture, part('EXIF', tiff(turn)), part('XMP ', join(PLACE))), PLACE);
    expect(withoutPrivateData(webp(1), 'image/webp')).toEqual(riff(vp8x(0x10), picture));
    expect(withoutPrivateData(webp(3), 'image/webp')).toEqual(riff(vp8x(0x18), picture, part('EXIF', turnOnly(3).subarray(10))));

    const start = join('GIF89a', [2, 0, 2, 0, 0x80, 0, 0], [0, 0, 0, 9, 9, 9]), loop = join([0x21, 0xff, 11], 'NETSCAPE2.0', [3, 1, 0, 0, 0]), frame = join([0x2c, 0, 0, 0, 0, 2, 0, 2, 0, 0, 2, 2, 0x4c, 1, 0]);
    const gif = join(start, loop, [0x21, 0xfe, PLACE.length], PLACE, [0], frame, [0x21, 0xff, 11], 'XMP DataXMP', [PLACE.length], PLACE, [0], frame, ';', PLACE);
    expect(withoutPrivateData(gif, 'image/gif')).toEqual(join(start, loop, frame, frame, ';'));
  });
  it('never fails on random damage', () => {
    let seed = 7;
    const next = (n: number) => { seed = (seed * 1103515245 + 12345) % 2147483648; return seed % n; };
    for (let i = 0; i < 400; i++) {
      const bytes = jpeg(6);
      for (let k = 0; k < 3; k++) bytes[2 + next(bytes.length - 2)] = next(256);
      for (const type of ['jpeg', 'png', 'webp', 'gif']) expect(() => withoutPrivateData(bytes, `image/${type}`)).not.toThrow();
    }
  });
});

describe('photos in decks', () => {
  beforeAll(() => { const win = new Window(); vi.stubGlobal('DOMParser', win.DOMParser); vi.stubGlobal('XMLSerializer', win.XMLSerializer); });

  it('lose their place when a deck that already holds them is packed', async () => {
    const photo = jpeg(6), id = await sha256Hex(photo), meta = { id, kind: 'image' as const, mime: 'image/jpeg', name: 'IMG_1.jpg', size: photo.length, w: 7, h: 9 };
    const deck = makeDeck({ assets: { [id]: meta }, slides: [makeSlide({ elements: [makeImage(id, 0, 0, 90, 70)] })] });
    const out = await unpackDeck(await packDeck(deck, () => new Blob([photo], { type: 'image/jpeg' }))), used = (out.deck.slides[0].elements[0] as ImageElement).assetId;
    expect(used).not.toBe(id);
    expect(out.deck.assets[used]).toMatchObject({ name: 'IMG_1.jpg', w: 7, h: 9 });
    expect(text(new Uint8Array(await out.blobs.get(used)!.arrayBuffer()))).not.toContain(PLACE);
    expect((deck.slides[0].elements[0] as ImageElement).assetId).toBe(id);   // the deck in the editor stays as it is
  });
  it('lose it inside drawings too', () => {
    const out = sanitizeSvg(`<svg xmlns="http://www.w3.org/2000/svg" width="9" height="9"><image href="data:image/jpeg;base64,${btoa(text(jpeg(6)))}"/></svg>`);
    expect(out.changed).toBe(true);
    expect(atob(/base64,([^"]*)/.exec(out.text)![1])).toBe(text(withoutPrivateData(jpeg(6), 'image/jpeg')!));
    expect(sanitizeSvg(out.text).changed).toBe(false);
  });
  it('lose it inside drawings however the photo is written down', () => {
    const data = btoa(text(jpeg(6))), percent = [...jpeg(6)].map(b => `%${b.toString(16).padStart(2, '0')}`).join('');
    const avif = btoa(text(join(be(24, 4), 'ftypavif', be(0, 4), 'avifmif1', 'ispe', be(0, 4), be(9, 4), be(9, 4), `Exif\0\0${PLACE}`)));
    const tiffPhoto = btoa(text(tiff(6)));
    for (const href of [`data:image/jpeg;x=1;base64,${data}`, `data:image/png;base64,${data}`, `data:image/jpeg; base64 ,${data}#x`, `data:image/jpeg;x,${percent}`, `data:image/jpeg;base64,${data.replaceAll('/', '%2F')}`,
      `data:image/avif;base64,${avif}`, `data:image/jpeg;base64,${tiffPhoto}`, `data:image/jpeg;base64,${btoa(text(jpeg(6).subarray(0, -9)))}`]) {
      const out = sanitizeSvg(`<svg xmlns="http://www.w3.org/2000/svg" width="9" height="9"><image href="${href}"/></svg>`).text, kept = /base64,([^"]*)/.exec(out)?.[1];
      expect(kept ? atob(kept) : out, href.slice(0, 40)).not.toMatch(/SECRET|data:|%53/);
    }
    const sheet = sanitizeSvg(`<svg xmlns="http://www.w3.org/2000/svg" width="9" height="9"><style>rect{mask-image:url(data:image/jpeg;base64,${data})}</style></svg>`);
    expect(sheet.text).not.toContain('data:');
  });
  it('lose it when a drawing that is already stored holds the photo, or are left out when they cannot be read', async () => {
    const drawing = join(`<svg xmlns="http://www.w3.org/2000/svg" width="9" height="9"><image href="data:image/jpeg;base64,${btoa(text(jpeg(6)))}"/></svg>`), junk = join(jpeg(6).subarray(0, 2), JFIF, [0, 0], jpeg(6).subarray(2 + JFIF.length));
    const ids = [await sha256Hex(drawing), await sha256Hex(junk)], blobs = [new Blob([drawing]), new Blob([junk])], missing: string[] = [];
    const asset = (id: string, mime: string) => ({ id, kind: 'image' as const, mime, name: 'x', size: 9 });
    const deck = makeDeck({ assets: { [ids[0]]: asset(ids[0], 'image/svg+xml'), [ids[1]]: asset(ids[1], 'image/jpeg') }, slides: [makeSlide({ elements: ids.map(id => makeImage(id, 0, 0, 9, 9)) })] });
    const out = await unpackDeck(await packDeck(deck, id => blobs[ids.indexOf(id)], undefined, id => missing.push(id)));
    expect(missing).toEqual([ids[1]]);
    const [kept] = [...out.blobs.values()];
    expect(out.blobs.size).toBe(1);
    expect(atob(/base64,([^"]*)/.exec(await kept.text())![1])).not.toContain(PLACE);
  });
});
