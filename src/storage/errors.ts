export type StorageErrorCode =
  /** the browser refuses IndexedDB, for example when cookies and site data are blocked */
  | 'unavailable'
  /** no room left, even after unused pictures were cleared */
  | 'quota'
  | 'conflict'
  | 'not-found';

export class StorageError extends Error {
  readonly code: StorageErrorCode;
  constructor(code: StorageErrorCode, options?: ErrorOptions) {
    super(`storage: ${code}`, options);
    this.name = 'StorageError';
    this.code = code;
  }
}

export class StorageFullError extends StorageError {
  constructor(options?: ErrorOptions) { super('quota', options); this.name = 'StorageFullError'; }
}

/** The stored deck is not the one this tab loaded. Save again with `force` to keep this tab's version. */
export class ConflictError extends StorageError {
  /** newer: another tab saved after this one loaded. deleted: the deck was deleted for good elsewhere. */
  readonly reason: 'newer' | 'deleted';
  constructor(reason: 'newer' | 'deleted') { super('conflict'); this.name = 'ConflictError'; this.reason = reason; }
}

export type AssetErrorCode = 'unsupported-type' | 'damaged' | 'too-large'
  /** drawing it would hold up the browser */
  | 'too-complex';

export class AssetError extends Error {
  readonly code: AssetErrorCode;
  constructor(code: AssetErrorCode, options?: ErrorOptions) {
    super(`asset: ${code}`, options);
    this.name = 'AssetError';
    this.code = code;
  }
}
