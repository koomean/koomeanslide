import { makeDeck, uid } from '../model/factory';
import type { Deck, DeckMeta, Id, ShareInfo } from '../model/types';
import { isPrompt } from '../model/placeholder';
import { capText, LIMITS, usedAssets } from '../model/validate';
import { collectSoon, withRoom } from './assets';
import { fromStored, toStored, transact, type DeckRow, type StoredFile, type Tx, type VersionRow } from './database';
import { ConflictError, StorageError } from './errors';

export { ConflictError, StorageFullError, StorageError } from './errors';

const SNAPSHOT_EVERY = 10 * 60_000, SNAPSHOTS_KEPT = 20;

/* ------------------------------------------------------------ change news */

export interface DeckChange { type: 'saved' | 'trashed' | 'restored' | 'deleted' | 'shared'; id: Id }

const CHANNEL = 'ks-decks';
let sender: BroadcastChannel | undefined;

function announce(type: DeckChange['type'], id: Id): void {
  if (typeof BroadcastChannel === 'undefined') return;
  sender ??= new BroadcastChannel(CHANNEL);
  sender.postMessage({ type, id } satisfies DeckChange);
}

/** Tells about changes made in this tab and in others. Returns a function that stops listening. */
export function onDecksChanged(listener: (change: DeckChange) => void): () => void {
  if (typeof BroadcastChannel === 'undefined') return () => {};
  const channel = new BroadcastChannel(CHANNEL);
  channel.onmessage = event => { listener(event.data as DeckChange); };
  return () => { channel.close(); };
}

/* ----------------------------------------------------------------- saving */

/** The revision of each deck this tab works from. Saving over a newer one needs `force`. */
const loaded = new Map<Id, number>();

let queue: Promise<unknown> = Promise.resolve();
/** One write at a time, so two quick saves from this tab do not look like a conflict. */
function inOrder<T>(job: () => Promise<T>): Promise<T> {
  const next = queue.then(job, job);
  queue = next.catch(() => {});
  return next;
}

type WriteTx = Tx<'readwrite'>;
const DECK_STORES = ['decks', 'meta', 'thumbs', 'versions', 'versionData'] as const;
/** `thumb` is read while this write waits its turn, so it cannot be overtaken by the next one. */
const write = <T>(body: (tx: WriteTx, thumb?: StoredFile) => Promise<T>, thumb?: Blob): Promise<T> => inOrder(async () => {
  const file = thumb && (await toStored(thumb));
  return withRoom(() => transact([...DECK_STORES], 'readwrite', tx => body(tx, file)));
});

const listAssets = (deck: Deck): Id[] => [...new Set([...Object.keys(deck.assets), ...usedAssets(deck)])];

/** Puts the stored deck aside as a version and drops the oldest ones over the limit. */
async function snapshot(tx: WriteTx, row: DeckRow): Promise<void> {
  const deck = await tx.objectStore('decks').get(row.id);
  if (!deck) return;
  const versions = tx.objectStore('versions'), data = tx.objectStore('versionData');
  const version: VersionRow = { id: uid(16), deckId: row.id, at: row.savedAt, title: deck.title, slideCount: deck.slides.length, assets: row.assets };
  await Promise.all([versions.put(version), data.put(deck, version.id)]);
  const keys = await versions.index('byDeck').getAllKeys(IDBKeyRange.bound([row.id, -Infinity], [row.id, Infinity]));
  await Promise.all(keys.slice(0, -SNAPSHOTS_KEPT).flatMap(key => [versions.delete(key), data.delete(key)]));
}

interface StoreOptions { thumb?: StoredFile; kind?: DeckMeta['kind']; snapshot: 'when-due' | 'always' }

async function store(tx: WriteTx, deck: Deck, prev: DeckRow | undefined, options: StoreOptions): Promise<number> {
  const now = Date.now(), changed = prev !== undefined && prev.updatedAt !== deck.updatedAt;
  const due = prev !== undefined && prev.kind === 'deck'
    && (options.snapshot === 'always' || (changed && now - (prev.snapshotAt ?? 0) >= SNAPSHOT_EVERY));
  if (due) await snapshot(tx, prev);
  const row: DeckRow = {
    id: deck.id, title: deck.title, createdAt: deck.createdAt, updatedAt: deck.updatedAt, slideCount: deck.slides.length, size: { ...deck.size },
    kind: options.kind ?? prev?.kind ?? 'deck', rev: Math.max(prev?.rev ?? 0, loaded.get(deck.id) ?? 0) + 1, savedAt: now, assets: listAssets(deck),
  };
  const snapshotAt = due ? now : prev?.snapshotAt;
  if (snapshotAt !== undefined) row.snapshotAt = snapshotAt;
  if (prev?.trashedAt !== undefined) row.trashedAt = prev.trashedAt;
  if (prev?.share) row.share = prev.share;
  await Promise.all([
    tx.objectStore('decks').put(deck, deck.id), tx.objectStore('meta').put(row),
    ...(options.thumb ? [tx.objectStore('thumbs').put(options.thumb, deck.id)] : []),
  ]);
  return row.rev;
}

/**
 * Stores the deck as given, in one transaction. Throws ConflictError when another tab saved or deleted it since this
 * tab loaded it; `force` saves anyway and first puts the other tab's deck aside as a version.
 */
export async function saveDeck(deck: Deck, opts: { thumb?: Blob; kind?: DeckMeta['kind']; force?: boolean } = {}): Promise<void> {
  const rev = await write(async (tx, thumb) => {
    const prev = await tx.objectStore('meta').get(deck.id), known = loaded.get(deck.id);
    const newer = prev !== undefined && prev.rev > (known ?? 0), deleted = prev === undefined && known !== undefined;
    if (!opts.force && (newer || deleted)) throw new ConflictError(newer ? 'newer' : 'deleted');
    return store(tx, deck, prev, { thumb, kind: opts.kind, snapshot: newer ? 'always' : 'when-due' });
  }, opts.thumb);
  loaded.set(deck.id, rev);
  announce('saved', deck.id);
}

/** Loads a deck to work on. Later saves from this tab are checked against the revision loaded here. */
export async function loadDeck(id: Id): Promise<Deck | null> {
  await queue;
  const found = await transact(['decks', 'meta'], 'readonly', async tx => {
    const [deck, row] = await Promise.all([tx.objectStore('decks').get(id), tx.objectStore('meta').get(id)]);
    return deck && row ? { deck, rev: row.rev } : null;
  });
  if (!found) return null;
  loaded.set(id, found.rev);
  return found.deck;
}

/** Reads a deck without making it the one this tab works from. */
export async function peekDeck(id: Id): Promise<Deck | null> {
  await queue;
  return (await transact(['decks'], 'readonly', tx => tx.objectStore('decks').get(id))) ?? null;
}

async function mustFind(id: Id): Promise<Deck> {
  const deck = await peekDeck(id);
  if (!deck) throw new StorageError('not-found');
  return deck;
}

/* ---------------------------------------------------------------- listing */

function toMeta(row: DeckRow, thumb: Blob | undefined): DeckMeta {
  const { id, title, createdAt, updatedAt, slideCount, size, kind, trashedAt, share } = row;
  return { id, title, createdAt, updatedAt, slideCount, size, kind, ...(thumb && { thumb }), ...(trashedAt !== undefined && { trashedAt }), ...(share && { share }) };
}

export async function listDecks(kind: DeckMeta['kind'] = 'deck', trashed = false): Promise<DeckMeta[]> {
  collectSoon();
  return transact(['meta', 'thumbs'], 'readonly', async tx => {
    const rows = (await tx.objectStore('meta').getAll()).filter(row => row.kind === kind && (row.trashedAt !== undefined) === trashed);
    const thumbs = await Promise.all(rows.map(row => tx.objectStore('thumbs').get(row.id)));
    return rows.map((row, i) => toMeta(row, fromStored(thumbs[i]))).sort((a, b) => b.updatedAt - a.updatedAt);
  });
}

export async function getDeckMeta(id: Id): Promise<DeckMeta | null> {
  return transact(['meta', 'thumbs'], 'readonly', async tx => {
    const [row, thumb] = await Promise.all([tx.objectStore('meta').get(id), tx.objectStore('thumbs').get(id)]);
    return row ? toMeta(row, fromStored(thumb)) : null;
  });
}

export async function setThumb(id: Id, thumb: Blob): Promise<void> {
  await write(async (tx, file) => { if (file && (await tx.objectStore('meta').getKey(id))) await tx.objectStore('thumbs').put(file, id); }, thumb);
  announce('saved', id);
}

/* ---------------------------------------------------------- deck commands */

async function patchRow(id: Id, type: DeckChange['type'], patch: (row: DeckRow) => void): Promise<void> {
  await write(async tx => {
    const row = await tx.objectStore('meta').get(id);
    if (!row) throw new StorageError('not-found');
    patch(row);
    await tx.objectStore('meta').put(row);
  });
  announce(type, id);
}

export async function renameDeck(id: Id, title: string): Promise<void> {
  await write(async tx => {
    const [deck, row] = await Promise.all([tx.objectStore('decks').get(id), tx.objectStore('meta').get(id)]);
    if (!deck || !row) throw new StorageError('not-found');
    const rev = await store(tx, { ...deck, title: capText(title.trim(), LIMITS.title), updatedAt: Date.now() }, row, { snapshot: 'when-due' });
    // A tab that has older content open must still notice what it missed.
    if (loaded.get(id) === row.rev) loaded.set(id, rev);
  });
  announce('saved', id);
}

/** Stores `deck` as a new deck with its own id, with the thumbnail of `from` when there is one. */
/** Without a thumb the copy takes the original's; null leaves it without one, and the home page makes it. */
async function storeCopy(deck: Deck, from: Id, kind: DeckMeta['kind'], thumb?: Blob | null): Promise<Deck> {
  const now = Date.now(), copy: Deck = { ...deck, id: uid(16), createdAt: now, updatedAt: now };
  await saveDeck(copy, { kind, thumb: thumb === null ? undefined : thumb ?? fromStored(await transact(['thumbs'], 'readonly', tx => tx.objectStore('thumbs').get(from))) });
  return copy;
}

/** "Plan" becomes "Plan (2)", and "Plan (2)" becomes "Plan (3)". */
export function copyTitle(title: string): string {
  const m = /^(.*) \((\d{1,4})\)$/s.exec(title);
  return m ? `${m[1]} (${Number(m[2]) + 1})` : `${title} (2)`.trim();
}

export async function duplicateDeck(id: Id): Promise<Id> {
  const deck = await mustFind(id), kind = (await getDeckMeta(id))?.kind ?? 'deck';
  return (await storeCopy({ ...deck, title: copyTitle(deck.title) }, id, kind)).id;
}

export const trashDeck = (id: Id): Promise<void> => patchRow(id, 'trashed', row => { row.trashedAt = Date.now(); });
export const restoreDeck = (id: Id): Promise<void> => patchRow(id, 'restored', row => { delete row.trashedAt; });
export const setShare = (id: Id, share: ShareInfo | undefined): Promise<void> =>
  patchRow(id, 'shared', row => { if (share) row.share = share; else delete row.share; });

export async function deleteDeckForever(id: Id): Promise<void> {
  await write(async tx => {
    const versions = await tx.objectStore('versions').index('byDeck').getAllKeys(IDBKeyRange.bound([id, -Infinity], [id, Infinity]));
    await Promise.all([
      tx.objectStore('decks').delete(id), tx.objectStore('meta').delete(id), tx.objectStore('thumbs').delete(id),
      ...versions.flatMap(key => [tx.objectStore('versions').delete(key), tx.objectStore('versionData').delete(key)]),
    ]);
  });
  announce('deleted', id);
  collectSoon(true);
}

/* --------------------------------------------------------------- versions */

/** `at` is when that content was last saved. */
export type DeckVersion = Omit<VersionRow, 'assets'>;

/** Newest first. */
export async function listVersions(id: Id): Promise<DeckVersion[]> {
  const rows = await transact(['versions'], 'readonly', tx => tx.objectStore('versions').index('byDeck').getAll(IDBKeyRange.bound([id, -Infinity], [id, Infinity])));
  return rows.reverse().map(({ assets: _assets, ...version }) => version);
}

/** Puts an earlier version back and returns it. What was there before becomes a version itself. */
export async function restoreVersion(id: Id, versionId: Id): Promise<Deck> {
  const { deck, rev } = await write(async tx => {
    const [version, data, row] = await Promise.all([
      tx.objectStore('versions').get(versionId), tx.objectStore('versionData').get(versionId), tx.objectStore('meta').get(id),
    ]);
    if (!row || !data || version?.deckId !== id) throw new StorageError('not-found');
    const restored: Deck = { ...data, id, updatedAt: Date.now() };
    return { deck: restored, rev: await store(tx, restored, row, { snapshot: 'always' }) };
  });
  loaded.set(id, rev);
  announce('saved', id);
  return deck;
}

/* -------------------------------------------------------------- templates */

export async function saveAsTemplate(deck: Deck, name: string, thumb?: Blob): Promise<Id> {
  return (await storeCopy({ ...deck, title: capText(name.trim(), LIMITS.title) }, deck.id, 'template', thumb)).id;
}

/** Makes and stores a new deck from a template, ready to open. */
export async function deckFromTemplate(id: Id): Promise<Deck> {
  const deck = await mustFind(id);
  // The picture of a template shows its prompts, and that of a deck does not.
  return storeCopy(deck, id, 'deck', deck.slides[0]?.elements.some(isPrompt) ? null : undefined);
}

/** Makes and stores an empty deck. */
export async function createDeck(over: Partial<Deck> = {}): Promise<Deck> {
  const deck = makeDeck(over);
  await saveDeck(deck);
  return deck;
}

/** Asks the browser not to clear this site's data when space runs low. */
export async function requestPersistence(): Promise<boolean> {
  try { return (await navigator.storage?.persisted?.()) || ((await navigator.storage?.persist?.()) ?? false); } catch { return false; }
}
