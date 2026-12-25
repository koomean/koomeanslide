import { openDB, type DBSchema, type IDBPDatabase, type IDBPTransaction, type StoreNames } from 'idb';
import type { AssetMeta, Deck, DeckMeta, Id } from '../model/types';
import { StorageFullError, StorageError } from './errors';

/** Everything the home screen lists, kept apart from the deck itself so listing never reads slide contents. */
export interface DeckRow extends Omit<DeckMeta, 'thumb'> {
  /** goes up with every save; a tab that holds an older number may not overwrite */
  rev: number;
  savedAt: number;
  /** when the last version was put aside */
  snapshotAt?: number;
  /** every asset the deck lists or shows, used or not, so an undo never meets a missing picture */
  assets: Id[];
}

export interface VersionRow { id: Id; deckId: Id; at: number; title: string; slideCount: number; assets: Id[] }
export interface AssetRow extends AssetMeta { addedAt: number }

/** A file as it is stored. Safari refuses to store a Blob while browsing privately, and plain bytes work everywhere. */
export interface StoredFile { type: string; bytes: ArrayBuffer }
export const toStored = async (blob: Blob, type = blob.type): Promise<StoredFile> => ({ type, bytes: await blob.arrayBuffer() });
export const fromStored = (file: StoredFile | undefined): Blob | undefined => file && new Blob([file.bytes], { type: file.type });

export interface Schema extends DBSchema {
  decks: { key: Id; value: Deck };
  meta: { key: Id; value: DeckRow };
  thumbs: { key: Id; value: StoredFile };
  versions: { key: Id; value: VersionRow; indexes: { byDeck: [Id, number] } };
  versionData: { key: Id; value: Deck };
  assetInfo: { key: Id; value: AssetRow; indexes: { byAdded: number } };
  assetData: { key: Id; value: StoredFile };
}

export type Store = StoreNames<Schema>;
export type Tx<M extends IDBTransactionMode> = IDBPTransaction<Schema, Store[], M>;

let opening: Promise<IDBPDatabase<Schema>> | undefined;

function openDatabase(): Promise<IDBPDatabase<Schema>> {
  // Some browsers throw here instead of returning a rejected promise when storage is switched off.
  opening ??= Promise.resolve().then(() => openDB<Schema>('koomean-slide', 1, {
    upgrade(db) {
      db.createObjectStore('decks');
      db.createObjectStore('meta', { keyPath: 'id' });
      db.createObjectStore('thumbs');
      db.createObjectStore('versions', { keyPath: 'id' }).createIndex('byDeck', ['deckId', 'at']);
      db.createObjectStore('versionData');
      db.createObjectStore('assetInfo', { keyPath: 'id' }).createIndex('byAdded', 'addedAt');
      db.createObjectStore('assetData');
    },
    // Lets a later version of the app in another tab upgrade; the next call here opens the database again.
    blocking(_current, _blocked, event) { opening = undefined; (event.target as IDBDatabase).close(); },
    terminated() { opening = undefined; },
  })).catch((cause: unknown) => { opening = undefined; throw new StorageError('unavailable', { cause }); });
  return opening;
}

const nameOf = (e: unknown): string => (typeof e === 'object' && e !== null && 'name' in e ? String(e.name) : '');
const asStorageError = (e: unknown): unknown => (nameOf(e) === 'QuotaExceededError' ? new StorageFullError({ cause: e }) : e);

/** Runs `body` in one transaction: either all of it is stored or nothing. `body` may only wait for requests of `tx`. */
export async function transact<T, M extends 'readonly' | 'readwrite'>(stores: Store[], mode: M, body: (tx: Tx<M>) => Promise<T>): Promise<T> {
  const start = async () => (await openDatabase()).transaction(stores, mode);
  let tx: Tx<M>;
  try { tx = await start(); } catch (e) {
    // The connection can be closed by the browser between two calls.
    if (nameOf(e) !== 'InvalidStateError') throw e;
    opening = undefined;
    tx = await start();
  }
  // Handled below; without this a failed body would also report an unhandled rejection.
  tx.done.catch(() => {});
  let result: T;
  try { result = await body(tx); } catch (e) {
    try { tx.abort(); } catch { /* it has already ended */ }
    throw asStorageError(nameOf(e) === 'AbortError' && tx.error ? tx.error : e);
  }
  try { await tx.done; } catch (e) { throw asStorageError(tx.error ?? e); }
  return result;
}
