import { Window } from 'happy-dom';
import { zipSync, strToU8, unzipSync, type Zippable } from 'fflate';
import { beforeAll, describe, expect, it, vi } from 'vitest';
import { makeDeck, makeImage, makeShape, makeSlide, RECT } from '../src/model/factory';
import type { AssetMeta, Deck, Id } from '../src/model/types';
import { DeckError, LIMITS } from '../src/model/validate';
import { crc32, sha256Hex, type Bytes } from '../src/storage/bytes';
import { DECK_MIME, packDeck, unpackDeck } from '../src/storage/file';
import { writeZip, ZipReader } from '../src/storage/zip';

beforeAll(() => {
  const win = new Window();
  vi.stubGlobal('DOMParser', win.DOMParser);
  vi.stubGlobal('XMLSerializer', win.XMLSerializer);
});

/** One white dot. */
const PNG = new Uint8Array(atob('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAAAAAA6fptVAAAACklEQVR4nGP4DwABAQEAsTj2FAAAAABJRU5ErkJggg==').split('').map(c => c.charCodeAt(0)));
/** The parts a JPEG cannot do without. */
const JPEG = new Uint8Array([0xff, 0xd8, 0xff, 0xc0, 0, 11, 8, 0, 10, 0, 10, 1, 1, 0x11, 0, 0xff, 0xda, 0, 8, 1, 1, 0, 0, 63, 0, 9, 9, 0xff, 0xd9]);
const svg = (inner: string) => strToU8(`<svg xmlns="http://www.w3.org/2000/svg" width="10" height="10">${inner}</svg>`);

async function deckWith(...pictures: { bytes: Bytes; mime: string }[]): Promise<{ deck: Deck; blobs: Map<Id, Blob> }> {
  const blobs = new Map<Id, Blob>(), assets: Record<Id, AssetMeta> = {}, slide = makeSlide({ notes: 'สวัสดี' });
  for (const { bytes, mime } of pictures) {
    const id = await sha256Hex(bytes);
    blobs.set(id, new Blob([bytes], { type: mime }));
    assets[id] = { id, kind: 'image', mime, name: 'pic', size: bytes.length, w: 10, h: 10 };
    slide.elements.push(makeImage(id, 0, 0, 10, 10));
  }
  return { deck: makeDeck({ title: 'ทดสอบ', slides: [slide], assets }), blobs };
}

const pack = async (deck: Deck, blobs: Map<Id, Blob>, thumb?: Blob) => new Uint8Array(await (await packDeck(deck, id => blobs.get(id), thumb)).arrayBuffer());
async function failure(data: Uint8Array): Promise<string | undefined> {
  try { await unpackDeck(new Blob([data as Bytes])); return undefined; } catch (e) { if (e instanceof DeckError) return e.code; throw e; }
}
/** A file made by hand from the parts of a good one. */
async function crafted(change: (files: Zippable) => void, options: { level?: 0 | 6 } = {}): Promise<Uint8Array> {
  const { deck, blobs } = await deckWith({ bytes: PNG, mime: 'image/png' });
  const files: Zippable = { ...unzipSync(await pack(deck, blobs)) };
  change(files);
  return zipSync(files, { level: options.level ?? 6 });
}

describe('.kslide files', () => {
  it('come back the same, with their pictures and thumbnail', async () => {
    const { deck, blobs } = await deckWith({ bytes: PNG, mime: 'image/png' }, { bytes: svg('<rect width="5" height="5"/>'), mime: 'image/svg+xml' });
    const out = await unpackDeck(new Blob([await pack(deck, blobs, new Blob([JPEG]))]));
    expect(out.deck).toStrictEqual(deck);
    expect([...out.blobs.keys()].sort()).toEqual([...blobs.keys()].sort());
    for (const [id, blob] of out.blobs) { expect(await sha256Hex(blob)).toBe(id); expect(blob.type).toBe(deck.assets[id].mime); }
    expect(new Uint8Array(await out.thumb!.arrayBuffer())).toEqual(JPEG);
  });

  it('start with an uncompressed mimetype entry and open in other tools', async () => {
    const { deck, blobs } = await deckWith({ bytes: PNG, mime: 'image/png' });
    const bytes = await pack(deck, blobs);
    expect(new TextDecoder().decode(bytes.subarray(0, 4))).toBe('PK\u0003\u0004');
    expect(new TextDecoder().decode(bytes.subarray(30, 38 + DECK_MIME.length))).toBe(`mimetype${DECK_MIME}`);
    const files = unzipSync(bytes);
    expect(Object.keys(files)).toEqual(['mimetype', 'manifest.json', 'deck.json', `assets/${[...blobs.keys()][0]}.png`]);
    expect(JSON.parse(new TextDecoder().decode(files['manifest.json']))).toMatchObject({ format: 'kslide', version: 1, app: 'Koo Mean Slide' });
  });

  it('leave out unused assets and report missing ones', async () => {
    const { deck, blobs } = await deckWith({ bytes: PNG, mime: 'image/png' }, { bytes: JPEG, mime: 'image/jpeg' });
    const [png, jpeg] = [...blobs.keys()], missing: Id[] = [];
    deck.slides[0].elements.pop();
    const slim = await unpackDeck(await packDeck(deck, id => blobs.get(id), undefined, id => missing.push(id)));
    expect(Object.keys(slim.deck.assets)).toEqual([png]);
    expect(missing).toEqual([]);
    const bare = await unpackDeck(await packDeck(deck, () => undefined, undefined, id => missing.push(id)));
    expect(missing).toEqual([png]);
    expect(bare.deck.slides[0].elements).toHaveLength(1);
    expect(bare.deck.assets).toEqual({});
    expect(jpeg).toBeTruthy();
  });

  it('are not written when they could not be opened again', async () => {
    const deck = makeDeck({ slides: Array.from({ length: LIMITS.slides + 1 }, () => makeSlide()) });
    await expect(packDeck(deck, () => undefined)).rejects.toMatchObject({ code: 'too-large' });
  });

  it('are refused when they are something else', async () => {
    expect(await failure(strToU8('hello'))).toBe('not-a-deck');
    expect(await failure(new Uint8Array(0))).toBe('not-a-deck');
    expect(await failure(zipSync({ 'ppt/presentation.xml': strToU8('<x/>') }))).toBe('not-a-deck');
    expect(await failure(await crafted(f => { f.mimetype = strToU8('application/zip'); }))).toBe('not-a-deck');
    expect(await failure(await crafted(f => { f['manifest.json'] = strToU8('{"format":"kslide","version":9}'); }))).toBe('newer-version');
  });

  it('are refused when damaged', async () => {
    const { deck, blobs } = await deckWith({ bytes: PNG, mime: 'image/png' }), good = await pack(deck, blobs);
    expect(await failure(good.subarray(0, good.length - 30))).toBe('not-a-deck');
    for (const at of [60, 200, 400, good.length - 60, good.length - 10]) {
      const bad = good.slice();
      bad[at] ^= 0x55;
      const code = await failure(bad);
      expect(code === undefined || ['damaged', 'not-a-deck', 'unsafe', 'too-large'].includes(code), `byte ${at}: ${code}`).toBe(true);
    }
    expect(await failure(await crafted(f => { f['deck.json'] = strToU8('{"format":'); }))).toBe('damaged');
    expect(await failure(await crafted(f => { f['deck.json'] = new Uint8Array([0xff, 0xfe, 0x22]); }))).toBe('damaged');
  });

  it('never fail with anything but DeckError on random damage', async () => {
    const { deck, blobs } = await deckWith({ bytes: PNG, mime: 'image/png' }), good = await pack(deck, blobs);
    let x = 7;
    const next = () => (x = (x * 48271) % 2147483647);
    for (let i = 0; i < 400; i++) {
      const bad = good.slice(0, i % 5 ? good.length : 1 + (next() % good.length));
      for (let n = 1 + (next() % 4); n > 0; n--) bad[next() % bad.length] = next() & 255;
      await failure(bad);
    }
  });

  it('check every picture against its hash and its real type', async () => {
    const swap = async (bytes: Uint8Array) => failure(await crafted(f => { const name = Object.keys(f).find(n => n.startsWith('assets/'))!; f[name] = bytes; }));
    expect(await swap(new Uint8Array([...PNG, 5]))).toBe('damaged');
    const html = strToU8('<html><script>alert(1)</script></html>') as Bytes, id = await sha256Hex(html), real = await sha256Hex(PNG);
    expect(await failure(await crafted(f => {
      f[`assets/${id}.png`] = html;
      f['deck.json'] = strToU8(new TextDecoder().decode(f['deck.json'] as Uint8Array).replaceAll(real, id));
    }))).toBe('unsafe');
  });

  it('leave out what is not a picture, or does not say how large it is', async () => {
    const { deck, blobs } = await deckWith({ bytes: strToU8('no picture') as Bytes, mime: 'image/png' }, { bytes: PNG, mime: 'image/png' }), [bad, good] = [...blobs.keys()], missing: Id[] = [];
    const out = await unpackDeck(await packDeck(deck, id => blobs.get(id), undefined, id => missing.push(id)));
    expect(missing).toEqual([bad]);
    expect([...out.blobs.keys()]).toEqual([good]);
    const cut = JPEG.slice(0, 6), cutId = await sha256Hex(cut), real = await sha256Hex(PNG);
    const opened = await unpackDeck(new Blob([await crafted(f => {
      f[`assets/${cutId}.jpg`] = cut;
      f['deck.json'] = strToU8(new TextDecoder().decode(f['deck.json'] as Uint8Array).replaceAll(real, cutId));
    }) as Bytes]));
    expect(opened.leftOut).toEqual(['pic']);
    expect(opened.blobs.size).toBe(0);
  });

  it('clean SVG pictures again and follow the new id', async () => {
    const dirty = svg('<script>alert(1)</script><rect width="5" height="5" onclick="x()"/>') as Bytes;
    const { deck, blobs } = await deckWith({ bytes: dirty, mime: 'image/svg+xml' });
    deck.slides[0].background = { type: 'image', assetId: [...blobs.keys()][0], fit: 'cover', opacity: 1 };
    const out = await unpackDeck(new Blob([await pack(deck, blobs)])), [id] = [...out.blobs.keys()];
    expect(id).not.toBe([...blobs.keys()][0]);
    expect(await out.blobs.get(id)!.text()).not.toMatch(/script|onclick/);
    expect(await sha256Hex(out.blobs.get(id)!)).toBe(id);
    expect(out.deck.assets[id].id).toBe(id);
    expect(out.deck.slides[0].elements[0]).toMatchObject({ assetId: id });
    expect(out.deck.slides[0].background).toMatchObject({ assetId: id });
  });

  it('rebuild the deck inside from known fields', async () => {
    const deck = makeDeck({ slides: [makeSlide({ elements: [makeShape(RECT, 0, 0, 1, 1)] })] }) as Deck & { extra?: number };
    deck.extra = 1;
    const file = zipSync({ mimetype: strToU8(DECK_MIME), 'manifest.json': strToU8('{"format":"kslide","version":1}'), 'deck.json': strToU8(JSON.stringify(deck)) });
    expect((await unpackDeck(new Blob([file as Bytes]))).deck).not.toHaveProperty('extra');
  });

  it('ignore a thumbnail that is not a JPEG', async () => {
    const file = await crafted(f => { f['thumb.jpg'] = strToU8('<svg onload="x()"/>'); });
    expect((await unpackDeck(new Blob([file as Bytes]))).thumb).toBeUndefined();
  });
});

describe('hostile archives', () => {
  it('stop a zip bomb while it unpacks', async () => {
    const bomb = await crafted(f => { f['deck.json'] = new Uint8Array(59 * 1024 * 1024); });
    expect(bomb.length).toBeLessThan(200_000);
    expect(await failure(bomb)).toBe('unsafe');
    expect(await failure(await crafted(f => { f['deck.json'] = new Uint8Array(61 * 1024 * 1024); }))).toBe('too-large');
  });

  it('do not trust the sizes in the headers', async () => {
    const bomb = await crafted(f => { f['deck.json'] = new Uint8Array(20 * 1024 * 1024); });
    const view = new DataView(bomb.buffer, bomb.byteOffset);
    for (let i = 0; i + 55 < bomb.length; i++) {
      if (view.getUint32(i, true) === 0x02014b50 && new TextDecoder().decode(bomb.subarray(i + 46, i + 55)) === 'deck.json') view.setUint32(i + 24, 100, true);
    }
    expect(await failure(bomb)).toBe('unsafe');
  });

  it('refuse paths that climb, duplicates, odd methods and too many entries', async () => {
    for (const name of ['../evil.js', 'assets/../../x', '/etc/passwd', 'C:/x', 'a\\b']) expect(await failure(await crafted(f => { f[name] = strToU8('x'); })), name).toBe('unsafe');
    const twice = await writeZip([{ name: 'deck.json', data: PNG }, { name: 'deck.json', data: JPEG }], '');
    await expect(ZipReader.open(twice)).rejects.toMatchObject({ code: 'unsafe' });
    const many: Zippable = {};
    for (let i = 0; i < 5001; i++) many[`f${i}`] = new Uint8Array(0);
    expect(await failure(zipSync(many, { level: 0 }))).toBe('too-large');
    const file = await crafted(() => {}), view = new DataView(file.buffer, file.byteOffset);
    for (let i = 0; i + 46 < file.length; i++) if (view.getUint32(i, true) === 0x02014b50) view.setUint16(i + 10, 12, true);
    expect(await failure(file)).toBe('unsafe');
  });

  it('count the total over all entries', async () => {
    const zip = await ZipReader.open(await writeZip(Array.from({ length: 6 }, (_, i) => ({ name: `f${i}`, data: new Blob([new Uint8Array(55 * 1024 * 1024)]) })), ''))
      .catch((e: DeckError) => e);
    expect(zip).toMatchObject({ code: 'too-large' });
  });
});

describe('zip writer', () => {
  it('writes entries fflate can read, empty ones included', async () => {
    const long = new TextEncoder().encode('ก'.repeat(700_000));
    const blob = await writeZip([{ name: 'a', data: new Uint8Array(0), compress: true }, { name: 'b', data: long, compress: true }, { name: 'c', data: new Blob([PNG]) }], '');
    const files = unzipSync(new Uint8Array(await blob.arrayBuffer()));
    expect(files.a.length).toBe(0);
    expect(new TextDecoder().decode(files.b)).toBe('ก'.repeat(700_000));
    expect(files.c).toEqual(PNG);
    const zip = await ZipReader.open(blob);
    expect((await zip.read('a')).length).toBe(0);
    expect(await zip.read('b')).toEqual(long);
  });
  it('has the standard checksum', () => {
    expect(crc32(strToU8('123456789'))).toBe(0xcbf43926);
    expect(crc32(strToU8('6789'), crc32(strToU8('12345')))).toBe(0xcbf43926);
  });
});
