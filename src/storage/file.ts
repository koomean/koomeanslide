import { uid } from '../model/factory';
import type { AssetMeta, Deck, Id } from '../model/types';
import { DeckError, usedAssets, validateDeck, visitImageRefs } from '../model/validate';
import { putAssetBlobs } from './assets';
import { readBytes, sha256Hex, type Bytes } from './bytes';
import { saveDeck } from './db';
import { AssetError } from './errors';
import { readFont } from './fontfile';
import { prepareImage, sniffImage, toJpegThumb } from './images';
import { withoutPrivateData } from './metadata';
import { rasterSize } from './raster';
import { decodeSvg, sanitizeSvg } from './svg';
import { writeZip, ZIP_LIMITS, ZipReader, type ZipInput } from './zip';

export { DeckError } from '../model/validate';

export const DECK_MIME = 'application/vnd.koomean.slide+zip';
export const DECK_EXT = '.kslide';

const EXTENSIONS: Record<string, string> = {
  'image/png': 'png', 'image/jpeg': 'jpg', 'image/webp': 'webp', 'image/gif': 'gif', 'image/svg+xml': 'svg', 'image/avif': 'avif',
  'font/woff2': 'woff2', 'font/woff': 'woff', 'font/ttf': 'ttf', 'font/otf': 'otf',
};
const MAX_THUMB = 2 * 1024 * 1024;

const encode = (value: unknown): Bytes => new TextEncoder().encode(JSON.stringify(value));

export type GetBlob = (id: Id) => Promise<Blob | undefined> | Blob | undefined;

/**
 * Writes a .kslide file with the assets the deck uses. Pictures lose their private data on the way. The deck is validated first,
 * so a file that was written can always be opened again; DeckError tells what is over a limit. `onMissing` hears about assets
 * whose bytes are gone, or cannot be read well enough to tell what else is in them.
 */
export async function packDeck(deck: Deck, getBlob: GetBlob, thumb?: Blob, onMissing?: (id: Id) => void): Promise<Blob> {
  const clean = validateDeck(deck), assets: Record<Id, AssetMeta> = {}, files: ZipInput[] = [], renamed = new Map<Id, Id>();
  let total = 0;
  for (const used of usedAssets(clean)) {
    const found = await getBlob(used), known = found && (clean.assets[used] ?? (await describe(used, found)));
    if (!known) { onMissing?.(used); continue; }
    const kept = known.kind === 'image' ? await cleanAsset(known, found) : { meta: known, blob: found };
    if (!kept) { onMissing?.(used); continue; }
    const { meta, blob } = kept, { id } = meta;
    if (id !== used) renamed.set(used, id);
    if (assets[id]) continue;
    if (blob.size > ZIP_LIMITS.entry) throw new DeckError('too-large', meta.name);
    total += blob.size;
    assets[id] = meta;
    files.push({ name: `assets/${id}.${EXTENSIONS[meta.mime]}`, data: blob });
  }
  if (renamed.size) rename(clean, renamed);
  const json = encode({ ...clean, assets });
  if (json.length > ZIP_LIMITS.entry || total + json.length > ZIP_LIMITS.total) throw new DeckError('too-large', 'file');
  const cover = thumb && (await toJpegThumb(thumb));
  return writeZip([
    // First and uncompressed, so tools can tell the type from the first bytes.
    { name: 'mimetype', data: new TextEncoder().encode(DECK_MIME) },
    { name: 'manifest.json', data: encode({ format: 'kslide', version: 1, app: 'Koo Mean Slide', createdAt: new Date().toISOString() }), compress: true },
    { name: 'deck.json', data: json, compress: true },
    ...(cover ? [{ name: 'thumb.jpg', data: cover }] : []),
    ...files,
  ], DECK_MIME);
}

const rename = (deck: Deck, ids: Map<Id, Id>): void => visitImageRefs(deck, holder => { holder.assetId = ids.get(holder.assetId) ?? holder.assetId; });

/** Pictures that were stored by an older version, or that came with someone else's file, may still say where they were taken. */
async function cleanAsset(meta: AssetMeta, blob: Blob): Promise<{ meta: AssetMeta; blob: Blob } | null> {
  const bytes = await readBytes(blob), mime = sniffImage(bytes), drawn = mime && mime !== 'image/svg+xml' ? withoutPrivateData(bytes, mime) : null;
  const clean = drawn ?? (await prepareImage(blob).catch(() => null))?.bytes;
  if (!clean) return null;
  if (clean === bytes || (mime === 'image/svg+xml' && clean.length === bytes.length && clean.every((b, i) => b === bytes[i]))) return { meta, blob };
  const type = sniffImage(clean)!;
  return { meta: { ...meta, id: await sha256Hex(clean), mime: type, size: clean.length }, blob: new Blob([clean], { type }) };
}

/** Fills in for an asset that a slide shows but the deck does not list. */
async function describe(id: Id, blob: Blob): Promise<AssetMeta | undefined> {
  const mime = sniffImage(new Uint8Array(await blob.slice(0, 4096).arrayBuffer()));
  return mime && EXTENSIONS[mime] ? { id, kind: 'image', mime, name: '', size: blob.size } : undefined;
}

export interface UnpackedDeck {
  deck: Deck;
  blobs: Map<Id, Blob>;
  thumb?: Blob;
  /** Names of pictures that would hold up the browser. Their place on the slides stays empty. */
  leftOut: string[];
}

async function readJson(zip: ZipReader, name: string): Promise<unknown> {
  const bytes = await zip.read(name);
  try { return JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes)); } catch { throw new DeckError('damaged', name); }
}

/** No picture stored by this app comes near these. Larger ones take gigabytes of memory to draw. */
const MAX_PIXELS = 120_000_000, MAX_THUMB_SIDE = 4096;

/** The type comes from the bytes, never from what the file says about itself. Null for a picture that would hold up the browser, or may. */
function inspect(meta: AssetMeta, bytes: Bytes): { mime: string; bytes: Bytes } | null {
  try {
    if (meta.kind === 'font') return { mime: readFont(bytes, meta.name).mime, bytes };
    const mime = sniffImage(bytes);
    if (!mime || !EXTENSIONS[mime]) throw new AssetError('unsupported-type');
    if (mime !== 'image/svg+xml') { const size = rasterSize(bytes); return size && size.w * size.h <= MAX_PIXELS ? { mime, bytes } : null; }
    const svg = sanitizeSvg(decodeSvg(bytes));
    return { mime, bytes: svg.changed ? new TextEncoder().encode(svg.text) : bytes };
  } catch (e) {
    if (e instanceof AssetError && e.code === 'too-complex') return null;
    if (e instanceof AssetError) throw new DeckError('unsafe', `asset ${meta.id}`);
    throw e;
  }
}

/** Opens a .kslide file from anywhere. Nothing in it is trusted. Throws DeckError. */
export async function unpackDeck(data: Blob | ArrayBuffer): Promise<UnpackedDeck> {
  const zip = await ZipReader.open(data instanceof Blob ? data : new Blob([data]));
  if (!zip.has('manifest.json') || !zip.has('deck.json')) throw new DeckError('not-a-deck', 'manifest');
  if (zip.has('mimetype') && new TextDecoder().decode(await zip.read('mimetype', 256)).trim() !== DECK_MIME) throw new DeckError('not-a-deck', 'mimetype');
  const manifest = await readJson(zip, 'manifest.json') as { format?: unknown; version?: unknown } | null;
  if (manifest?.format !== 'kslide' || typeof manifest.version !== 'number') throw new DeckError('not-a-deck', 'manifest');
  if (manifest.version > 1) throw new DeckError('newer-version');

  const deck = validateDeck(await readJson(zip, 'deck.json')), blobs = new Map<Id, Blob>(), renamed = new Map<Id, Id>(), leftOut: string[] = [];
  const paths = new Map(zip.names().flatMap(name => { const m = /^assets\/([0-9a-f]{64})\.[a-z0-9]{1,5}$/.exec(name); return m ? [[m[1], name] as const] : []; }));
  const assets: Record<Id, AssetMeta> = {};
  for (const meta of Object.values(deck.assets)) {
    const path = paths.get(meta.id);
    if (!path) continue;   // shown as a missing picture; the rest of the deck still opens
    const bytes = await zip.read(path);
    if ((await sha256Hex(bytes)) !== meta.id) throw new DeckError('damaged', path);
    const found = inspect(meta, bytes);
    if (!found) { leftOut.push(meta.name); continue; }
    const id = found.bytes === bytes ? meta.id : await sha256Hex(found.bytes);
    if (id !== meta.id) renamed.set(meta.id, id);
    assets[id] = { ...meta, id, mime: found.mime, size: found.bytes.length };
    blobs.set(id, new Blob([found.bytes], { type: found.mime }));
  }
  deck.assets = assets;
  if (renamed.size) rename(deck, renamed);

  const cover = zip.has('thumb.jpg') ? await zip.read('thumb.jpg', MAX_THUMB).catch(() => undefined) : undefined;
  const size = cover && rasterSize(cover), thumb = cover && sniffImage(cover) === 'image/jpeg' && size && Math.max(size.w, size.h) <= MAX_THUMB_SIDE ? new Blob([cover], { type: 'image/jpeg' }) : undefined;
  return { deck, blobs, leftOut, ...(thumb && { thumb }) };
}

/** Opens a file and stores it as a new deck, so importing the same file twice gives two decks. `onLeftOut` hears about pictures that would hold up the browser. */
export async function importDeckFile(data: Blob | ArrayBuffer, onLeftOut?: (name: string) => void): Promise<Deck> {
  const { deck, blobs, thumb, leftOut } = await unpackDeck(data);
  if (onLeftOut) leftOut.forEach(onLeftOut);
  deck.id = uid(16);
  deck.updatedAt = Date.now();
  await putAssetBlobs([...blobs].map(([id, blob]) => ({ meta: deck.assets[id], blob })));
  await saveDeck(deck, { thumb });
  return deck;
}
