import type { AssetMeta, Id } from '../model/types';
import { capText } from '../model/validate';
import { readBytes, sha256Hex } from './bytes';
import { fromStored, toStored, transact } from './database';
import { AssetError, StorageFullError } from './errors';
import { readFont } from './fontfile';
import { MAX_ASSET_BYTES, prepareImage } from './images';

const DAY = 86_400_000;

/**
 * Deletes stored assets that no deck, template, trashed deck or version lists. Assets added or re-added within a day
 * stay, because they may belong to work that has not been saved yet. Returns how many were deleted.
 */
export async function collectAssets(now = Date.now()): Promise<number> {
  return transact(['meta', 'versions', 'assetInfo', 'assetData'], 'readwrite', async tx => {
    const old = await tx.objectStore('assetInfo').index('byAdded').getAllKeys(IDBKeyRange.upperBound(now - DAY, true));
    if (!old.length) return 0;
    const kept = new Set<Id>();
    for (const row of await tx.objectStore('meta').getAll()) for (const id of row.assets) kept.add(id);
    for (const row of await tx.objectStore('versions').getAll()) for (const id of row.assets) kept.add(id);
    const gone = old.filter(id => !kept.has(id));
    await Promise.all(gone.flatMap(id => [tx.objectStore('assetInfo').delete(id), tx.objectStore('assetData').delete(id)]));
    return gone.length;
  });
}

let scheduled = false, lastRun = 0;
/** Runs collectAssets when the page has nothing better to do, at most once an hour unless something was just deleted. */
export function collectSoon(deleted = false): void {
  if (scheduled || (!deleted && Date.now() - lastRun < 3_600_000)) return;
  scheduled = true;
  const run = () => { scheduled = false; lastRun = Date.now(); collectAssets().catch(() => { /* tried again next time */ }); };
  if (typeof requestIdleCallback === 'function') setTimeout(() => requestIdleCallback(run, { timeout: 30_000 }), 5000); else setTimeout(run, 8000);
}

/** Runs a write; when the disk is full, clears unused assets and tries once more before giving up. */
export async function withRoom<T>(write: () => Promise<T>): Promise<T> {
  try { return await write(); } catch (e) {
    if (!(e instanceof StorageFullError) || !(await collectAssets())) throw e;
    return write();
  }
}

/** Stores several assets in one transaction. The caller vouches that each id is the hash of its bytes. */
export async function putAssetBlobs(items: { meta: AssetMeta; blob: Blob }[]): Promise<void> {
  if (!items.length) return;
  // Read before the transaction, which would end while it waits for anything but the database.
  const files = await Promise.all(items.map(async ({ meta, blob }) => ({ meta, file: await toStored(blob, meta.mime) })));
  await withRoom(() => transact(['assetInfo', 'assetData'], 'readwrite', async tx => {
    const info = tx.objectStore('assetInfo'), data = tx.objectStore('assetData'), addedAt = Date.now();
    await Promise.all(files.map(async ({ meta, file }) => {
      // Known bytes are not written again, but the date is renewed so the asset is not collected while it is new here.
      if (!(await data.getKey(meta.id))) await data.put(file, meta.id);
      await info.put({ ...meta, addedAt });
    }));
  }));
}

export const putAssetBlob = (meta: AssetMeta, blob: Blob): Promise<void> => putAssetBlobs([{ meta, blob }]);

export const getAssetBlob = async (id: Id): Promise<Blob | undefined> =>
  fromStored(await transact(['assetData'], 'readonly', tx => tx.objectStore('assetData').get(id)));

/**
 * Checks the real type, measures, and stores a picture. Pictures over 4096 px are made smaller, and types a browser can
 * read but not every browser can show (HEIC, BMP, TIFF) are converted. Throws AssetError.
 */
export async function addImageAsset(file: Blob, name?: string): Promise<AssetMeta> {
  const image = await prepareImage(file);
  const label = name ?? (file instanceof File ? file.name : '');
  const meta: AssetMeta = {
    id: await sha256Hex(image.bytes), kind: 'image', mime: image.mime, name: capText(label, 200), size: image.bytes.length, w: image.w, h: image.h,
  };
  await putAssetBlob(meta, image.blob);
  return meta;
}

export async function addFontAsset(file: File): Promise<AssetMeta> {
  if (file.size > MAX_ASSET_BYTES) throw new AssetError('too-large');
  const bytes = await readBytes(file), info = readFont(bytes, file.name);
  if (typeof FontFace !== 'undefined') {
    try { await new FontFace('ks-font-check', bytes.slice().buffer).load(); } catch (cause) { throw new AssetError('damaged', { cause }); }
  }
  const meta: AssetMeta = {
    id: await sha256Hex(bytes), kind: 'font', mime: info.mime, name: capText(file.name, 200), size: bytes.length,
    family: info.family, weight: info.weight, italic: info.italic,
  };
  await putAssetBlob(meta, new Blob([bytes], { type: info.mime }));
  return meta;
}

export interface AssetUrlsOptions {
  /** where the bytes come from; the local database unless given, for example the files of an opened share */
  getBlob?: (id: Id) => Promise<Blob | undefined> | Blob | undefined;
  /** called when url() has something new to return */
  onLoad?: () => void;
}

/** Object URLs for assets. url() answers at once and loads what is missing in the background. */
export class AssetUrls {
  private readonly getBlob: NonNullable<AssetUrlsOptions['getBlob']>;
  private readonly onLoad?: () => void;
  private urls = new Map<Id, string>();
  private loading = new Map<Id, Promise<void>>();
  private missing = new Set<Id>();

  constructor(options: AssetUrlsOptions = {}) { this.getBlob = options.getBlob ?? getAssetBlob; this.onLoad = options.onLoad; }

  url(id: Id): string | undefined {
    const url = this.urls.get(id);
    if (url === undefined && !this.missing.has(id)) void this.load(id);
    return url;
  }

  /** Resolves when every id is ready or known to be missing. Asks again for ids that were missing before. */
  async preload(ids: Iterable<Id>): Promise<void> {
    await Promise.all([...ids].map(id => { this.missing.delete(id); return this.load(id); }));
  }

  /** Frees every URL. The object can still be used afterwards and then loads again. */
  dispose(): void {
    for (const url of this.urls.values()) URL.revokeObjectURL(url);
    this.urls = new Map();
    this.loading = new Map();
    this.missing = new Set();
  }

  private load(id: Id): Promise<void> {
    if (this.urls.has(id)) return Promise.resolve();
    const running = this.loading.get(id);
    if (running) return running;
    const { urls, missing, loading } = this;
    const task = (async () => {
      let blob: Blob | undefined;
      try { blob = await this.getBlob(id); } catch { /* shown as a missing picture */ }
      loading.delete(id);
      if (urls !== this.urls) return;   // disposed while loading
      if (!blob) { missing.add(id); return; }
      urls.set(id, URL.createObjectURL(blob));
      this.onLoad?.();
    })();
    loading.set(id, task);
    return task;
  }
}
