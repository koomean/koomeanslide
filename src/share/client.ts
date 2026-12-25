import type { Deck, Id, ShareInfo } from '../model/types';
import { getAssetBlob } from '../storage/assets';
import { getDeckMeta, setShare } from '../storage/db';
import { packDeck, unpackDeck } from '../storage/file';
import { toJpegThumb } from '../storage/images';
import { forViewers } from './forViewers';

/**
 * Codes from the worker: sign-in-required, not-allowed, invalid-token, portal-unavailable, google-unavailable, not-found, too-large,
 * storage-full, too-many-requests, not-a-deck, upload-failed, bad-request, bad-origin, server-error.
 * From here: offline when no answer came, unknown when the answer was not understood, other-account when a link belongs to someone else.
 */
export class ApiError extends Error {
  readonly code: string;
  readonly status: number;
  constructor(code: string, status: number) {
    super(`api: ${code}`);
    this.name = 'ApiError';
    this.code = code;
    this.status = status;
  }
}

export interface User { name: string; picture: string; canShare: boolean }
export interface Me { user: User | null; clientId: string }
export interface ShareSummary {
  id: string; url: string; title: string; allowCopy: boolean; size: number; hasThumb: boolean; createdAt: number; updatedAt: number;
}
export interface ShareList { shares: ShareSummary[]; usedBytes: number; limitBytes: number }
export interface PublicShare { title: string; allowCopy: boolean; updatedAt: number; size: number; author: string }

/** The worker's limit for one deck. Checked here first, because a refused upload can look like a lost connection. */
export const MAX_UPLOAD = 50 * 1024 * 1024;

/* --------------------------------------------------------------- requests */

const aborted = (): DOMException => new DOMException('Aborted', 'AbortError');

function failure(status: number, body: string): ApiError {
  try {
    const code = (JSON.parse(body) as { error?: unknown }).error;
    if (typeof code === 'string') return new ApiError(code, status);
  } catch { /* not from the worker */ }
  return new ApiError('unknown', status);
}

async function send(path: string, init: RequestInit = {}): Promise<Response> {
  let response: Response;
  try { response = await fetch(path, { credentials: 'same-origin', ...init }); } catch (e) {
    if (init.signal?.aborted) throw aborted();
    throw e instanceof ApiError ? e : new ApiError('offline', 0);
  }
  if (!response.ok) throw failure(response.status, await response.text().catch(() => ''));
  return response;
}

async function getJson<T>(path: string, init?: RequestInit): Promise<T> {
  const response = await send(path, init);
  try { return await response.json() as T; } catch { throw new ApiError('unknown', response.status); }
}

const jsonBody = (method: string, data: unknown): RequestInit => ({ method, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(data) });

export interface TransferOptions {
  /** 0..1 */
  onProgress?: (part: number) => void;
  /** Aborting rejects with a DOMException named AbortError. An upload that is completely sent can no longer be stopped, and goes on. */
  signal?: AbortSignal;
}

/** fetch cannot report upload progress, so uploads use XMLHttpRequest. */
function uploadFile<T>(method: 'POST' | 'PUT', path: string, body: Blob, { onProgress, signal }: TransferOptions): Promise<T> {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) { reject(aborted()); return; }
    let sent = false;
    const xhr = new XMLHttpRequest(), cancel = () => { if (!sent) xhr.abort(); };
    xhr.open(method, path);
    xhr.setRequestHeader('Content-Type', 'application/octet-stream');
    xhr.upload.onprogress = e => { if (e.lengthComputable && e.total) onProgress?.(e.loaded / e.total); };
    xhr.upload.onload = () => { sent = true; onProgress?.(1); };
    xhr.onload = () => {
      if (xhr.status < 200 || xhr.status > 299) { reject(failure(xhr.status, xhr.responseText)); return; }
      try { resolve(JSON.parse(xhr.responseText) as T); } catch { reject(new ApiError('unknown', xhr.status)); }
    };
    xhr.onerror = () => { reject(new ApiError('offline', 0)); };
    xhr.onabort = () => { reject(aborted()); };
    xhr.onloadend = () => { signal?.removeEventListener('abort', cancel); };
    signal?.addEventListener('abort', cancel);
    xhr.send(body);
  });
}

/* ---------------------------------------------------------------- session */

export const getMe = (): Promise<Me> => getJson('/api/me');
export const signIn = (idToken: string): Promise<Me> => getJson('/api/session', jsonBody('POST', { idToken }));
/** Works only against a local worker with DEV=1. */
export const signInForDevelopment = (devUser: string): Promise<Me> => getJson('/api/session', jsonBody('POST', { devUser }));
export async function signOut(): Promise<void> { await send('/api/session', { method: 'DELETE' }); }

/* ------------------------------------------------------------- publishing */

export interface PublishOptions extends TransferOptions {
  /** JPEG for link previews; the stored picture of the first slide when left out and that slide is not hidden */
  thumb?: Blob;
  /** hears about pictures whose bytes are missing on this device or cannot be read */
  onMissing?: (id: Id) => void;
}

const toInfo = (share: ShareSummary, deckUpdatedAt: number): ShareInfo =>
  ({ id: share.id, url: share.url, allowCopy: share.allowCopy, createdAt: share.createdAt, updatedAt: share.updatedAt, deckUpdatedAt });

/** The upload already happened, so a full disk here must not hide the link. listShares() still knows it. */
const remember = (deckId: Id, share: ShareInfo | undefined): Promise<void> => setShare(deckId, share).catch(() => {});

async function uploadDeck(method: 'POST' | 'PUT', path: string, deck: Deck, allowCopy: boolean, options: PublishOptions): Promise<ShareInfo> {
  const { signal, onMissing } = options, thumb = options.thumb ?? (deck.slides[0]?.hidden ? undefined : (await getDeckMeta(deck.id))?.thumb);
  const file = await packDeck(allowCopy ? deck : forViewers(deck), getAssetBlob, thumb, onMissing);
  if (file.size > MAX_UPLOAD) throw new ApiError('too-large', 413);
  const { share } = await uploadFile<{ share: ShareSummary }>(method, path, file, options);
  const info = toInfo(share, deck.updatedAt);
  await remember(deck.id, info);
  const jpeg = thumb && (await toJpegThumb(thumb));
  // The link works without its preview picture, so a failure here is not worth an error.
  if (jpeg) await send(`/api/shares/${share.id}/thumb`, { method: 'PUT', body: jpeg, headers: { 'Content-Type': 'image/jpeg' }, signal }).catch(() => {});
  return info;
}

/** Uploads a snapshot of the deck and remembers the link on the stored deck. Notes and hidden slides go along only when copies are allowed. */
export function publishDeck(deck: Deck, options: PublishOptions & { allowCopy?: boolean } = {}): Promise<ShareInfo> {
  const { allowCopy = false } = options;
  return uploadDeck('POST', `/api/shares?title=${encodeURIComponent(deck.title)}&allowCopy=${allowCopy ? 1 : 0}`, deck, allowCopy, options);
}

/**
 * Replaces the snapshot behind an existing link, and sets whether copies are allowed, because that decides what is in the
 * file. Throws ApiError not-found when the link was turned off elsewhere.
 */
export function updateShare(deck: Deck, { id, allowCopy }: Pick<ShareInfo, 'id' | 'allowCopy'>, options: PublishOptions = {}): Promise<ShareInfo> {
  return uploadDeck('PUT', `/api/shares/${id}?title=${encodeURIComponent(deck.title)}&allowCopy=${allowCopy ? 1 : 0}`, deck, allowCopy, options);
}

/** Ends copying and takes notes and hidden slides out of the uploaded file. Works on that file, so newer changes to the deck stay private. */
export async function stopCopies(deckId: Id, share: ShareInfo, options: TransferOptions = {}): Promise<ShareInfo> {
  const { deck, blobs, thumb } = await unpackDeck(await downloadShare(share.id, { signal: options.signal }));
  const file = await packDeck(forViewers(deck), id => blobs.get(id), thumb);
  const { share: next } = await uploadFile<{ share: ShareSummary }>('PUT', `/api/shares/${share.id}?allowCopy=0`, file, options);
  const info = toInfo(next, share.deckUpdatedAt);
  await remember(deckId, info);
  return info;
}

/**
 * What the server says about a link that this device remembers. An upload whose answer got lost may have gone through, and
 * then the note here is wrong about who may copy and what was uploaded. Undefined when the link is gone.
 */
export async function checkShare(deckId: Id, share: ShareInfo): Promise<ShareInfo | undefined> {
  let now: PublicShare;
  try { now = await getPublicShare(share.id); } catch (e) {
    if (!(e instanceof ApiError && e.code === 'not-found')) throw e;
    await remember(deckId, undefined);
    return undefined;
  }
  if (now.allowCopy === share.allowCopy && now.updatedAt === share.updatedAt) return share;
  // Which version of the deck went up is not known here, so updating the link is offered.
  const info = { ...share, allowCopy: now.allowCopy, updatedAt: now.updatedAt, deckUpdatedAt: 0 };
  await remember(deckId, info);
  return info;
}

const isNotFound = (e: unknown): boolean => e instanceof ApiError && e.code === 'not-found';
/** Changing a link answers not-found when it is gone, and also when another account made it. Throws other-account in that case. */
async function mustBeGone(shareId: string): Promise<void> {
  try { await getPublicShare(shareId); } catch (e) { if (isNotFound(e)) return; throw e; }
  throw new ApiError('other-account', 403);
}
/** Forgets a link that could not be changed because it is gone. Throws other-account when it still works. */
export async function forgetGone(shareId: string, deckId: Id): Promise<void> {
  await mustBeGone(shareId);
  await remember(deckId, undefined);
}

/** Turns the link off and deletes the uploaded copy. A link that is already gone counts as done. */
export async function unpublish(shareId: string, deckId?: Id): Promise<void> {
  try { await send(`/api/shares/${shareId}`, { method: 'DELETE' }); } catch (e) { if (!isNotFound(e)) throw e; await mustBeGone(shareId); }
  if (deckId !== undefined) await remember(deckId, undefined);
}

export const listShares = (): Promise<ShareList> => getJson('/api/shares');

/* ---------------------------------------------------------------- viewing */

export const getPublicShare = (id: string, signal?: AbortSignal): Promise<PublicShare> => getJson(`/api/public/${encodeURIComponent(id)}`, { signal });
export const publicThumbUrl = (id: string): string => `/api/public/${encodeURIComponent(id)}/thumb`;

/** Downloads a shared .kslide file. Open it with unpackDeck, which checks everything in it. */
export async function downloadShare(id: string, { onProgress, signal }: TransferOptions = {}): Promise<Blob> {
  const response = await send(`/api/public/${encodeURIComponent(id)}/file`, { signal, cache: 'no-cache' });
  const total = Number(response.headers.get('Content-Length')), reader = response.body?.getReader();
  if (!reader) return response.blob();
  const chunks: Uint8Array<ArrayBuffer>[] = [];
  let loaded = 0;
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      chunks.push(value);
      loaded += value.length;
      if (total) onProgress?.(Math.min(1, loaded / total));
    }
  } catch { throw signal?.aborted ? aborted() : new ApiError('offline', 0); }
  return new Blob(chunks, { type: 'application/octet-stream' });
}
