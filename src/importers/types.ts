import type { AssetMeta, Deck } from '../model/types';
import { pacer } from '../storage/bytes';

/**
 * What an import had to simplify. The UI turns each code into a sentence; `detail` is a name or value to show with it.
 */
export const IMPORT_NOTE_CODES = [
  'font-replaced',         // detail: original family → replacement
  'embedded-font',         // fonts stored in the file were not read
  'picture-unsupported',   // detail: format, for example EMF
  'picture-complex',       // detail: name; drawing it would hold up the browser
  'picture-missing',
  'picture-linked',        // the picture is on the web or another disk, not in the file
  'picture-effect',        // a colour or artistic effect on a picture was left out
  'media',                 // sound or video became its poster picture
  'chart', 'smartart', 'ole-object', 'content-unsupported',
  'chart-drawn',           // a chart became plain shapes
  'pattern-fill', 'effect-simplified', 'line-style', 'shape-simplified',
  'text-vertical', 'text-columns', 'text-link', 'text-warp', 'bullet-picture',
  'animation-replaced',    // detail: PowerPoint effect → effect used here
  'animation-skipped', 'paragraph-build',
  'transition-replaced',
  'item-skipped',          // one element could not be read
  'slide-skipped', 'slides-limit', 'elements-limit',
  'vector-background',     // PDF: line art too complex to edit became the background picture
  'page-as-picture',       // PDF: the page has no editable content
] as const;
export type ImportNoteCode = (typeof IMPORT_NOTE_CODES)[number];

/** slide is 1-based; 0 means the whole file. */
export interface ImportNote { slide: number; code: string; detail?: string }

export interface ImportResult { deck: Deck; notes: ImportNote[] }

/** fraction runs from 0 to 1. */
export type ImportProgress = (fraction: number) => void;

export interface ImportDeps {
  /** Stores a picture. Defaults to addImageAsset from storage/assets. */
  addImage?: (file: Blob, name?: string) => Promise<AssetMeta>;
  /** Stops the import between two pieces of work. The promise then rejects with an AbortError. */
  signal?: AbortSignal;
}

export type ImportErrorCode = 'not-a-pptx' | 'not-a-pdf' | 'encrypted' | 'too-large' | 'damaged' | 'empty';

/** Thrown when the file as a whole cannot be read. Problems with single items become notes instead. */
export class ImportError extends Error {
  readonly code: ImportErrorCode;
  constructor(code: ImportErrorCode, message?: string) {
    super(message ?? code);
    this.name = 'ImportError';
    this.code = code;
  }
}

export const MAX_SLIDES = 500;

/** Awaited between pieces of work: lets the page draw and hear its buttons, and stops when the import was given up. */
export function stepper(signal: AbortSignal | undefined): () => Promise<void> {
  const breathe = pacer(40);
  return async () => { await breathe(); signal?.throwIfAborted(); };
}
/** Everything else that is thrown costs one slide or one element. */
export const endsImport = (error: unknown): boolean => error instanceof ImportError || (error instanceof DOMException && error.name === 'AbortError');

/** Collects notes and drops repeats, so 300 pictures with the same problem give one line per slide. */
export class NoteLog {
  readonly notes: ImportNote[] = [];
  private seen = new Set<string>();
  add(slide: number, code: ImportNoteCode, detail?: string): void {
    const text = detail?.slice(0, 120);
    const key = `${slide}|${code}|${text ?? ''}`;
    if (this.seen.has(key) || this.notes.length >= 2000) return;
    this.seen.add(key);
    this.notes.push(text ? { slide, code, detail: text } : { slide, code });
  }
}

export async function defaultAddImage(file: Blob, name?: string): Promise<AssetMeta> {
  const { addImageAsset } = await import('../storage/assets');
  return addImageAsset(file, name);
}
