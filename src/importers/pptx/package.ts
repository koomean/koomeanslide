import { strFromU8, unzipSync } from 'fflate';
import { ImportError } from '../types';
import { attr, children, parseXml } from './xml';

const MAX_TOTAL = 400 * 1024 * 1024;
const MAX_ENTRIES = 20_000;
const MAX_XML = 64 * 1024 * 1024;
/**
 * What takes time and memory is the number of tags, not the size: a file of 60 KB can hold 15 million. Half of this many
 * takes about a second to read. The largest vector maps pasted into slides stay below it.
 */
const MAX_TAGS = 4_000_000, MAX_TAGS_IN_FILE = 24_000_000;
/** What an import may go through altogether, counted in tags. A part that is read or used again counts again. */
const MAX_WORK = 60_000_000;
/** Bytes that take about as long to go through as one tag. */
const BYTES_PER_TAG = 25;
/** Safari takes ever longer for the next attribute of one tag, and for the next comment. */
const MAX_ATTRIBUTES = 10_000, MAX_COMMENTS = 10_000;
/** Unpacked in one go. The page can draw its progress bar and hear the cancel button in between. */
const BATCH = 16 * 1024 * 1024;

export interface Rel { id: string; type: string; target: string; external: boolean }

const folderOf = (part: string) => part.slice(0, part.lastIndexOf('/') + 1);
const relsOf = (part: string) => `${folderOf(part)}_rels/${part.slice(folderOf(part).length)}.rels`;

/** Package path of a relationship target. '..' never leaves the package. */
export function resolvePart(from: string, target: string): string {
  const parts = target.startsWith('/') ? [] : folderOf(from).split('/').filter(Boolean);
  for (const step of target.split(/[\\/]/)) {
    if (step === '..') parts.pop();
    else if (step && step !== '.') parts.push(step);
  }
  return parts.join('/');
}

const isXml = (name: string) => /\.(?:xml|rels|vml)$/i.test(name);
const plainName = (name: string) => name.replace(/\\/g, '/').replace(/^\//, '');

/** The parts of the file with their relationships. XML is unpacked at once, everything else when it is asked for. */
export class Package {
  /** Entry name in the archive by lower-case path. Some programs write targets in another case. */
  private index = new Map<string, string>();
  /** XML that is not even unpacked. */
  private tooLong = new Set<string>();
  private parts = new Map<string, Uint8Array>();
  private xmlCache = new Map<string, Element | null>();
  private relCache = new Map<string, Map<string, Rel>>();
  /** Tags of the parts in xmlCache */
  private sizes = new Map<string, number>();
  private zip: Uint8Array;
  private tags = 0;
  private work = 0;

  private constructor(zip: Uint8Array) { this.zip = zip; }

  private async unpack(step: () => Promise<void>): Promise<void> {
    let batch = new Set<string>(), size = 0;
    const flush = async () => {
      if (batch.size) for (const [name, data] of Object.entries(extract(this.zip, n => batch.has(n)))) this.parts.set(name, data);
      batch = new Set();
      size = 0;
      await step();
    };
    for (const entry of listEntries(this.zip)) {
      this.index.set(plainName(entry.name).toLowerCase(), entry.name);
      if (entry.size > MAX_XML) this.tooLong.add(entry.name);
      if (!isXml(entry.name) || entry.size > MAX_XML) continue;
      if (size + entry.size > BATCH) await flush();
      batch.add(entry.name);
      size += entry.size;
    }
    await flush();
  }

  /** `step` is awaited between pieces of work. It may hand the thread back to the page, or throw to stop. */
  static async open(file: Blob, step: () => Promise<void> = async () => { /* no pause */ }): Promise<Package> {
    if (file.size > MAX_TOTAL) throw new ImportError('too-large');
    const zip = new Uint8Array(await file.arrayBuffer());
    // Password-protected files are OLE containers around the real package.
    if (zip[0] === 0xd0 && zip[1] === 0xcf) throw new ImportError('encrypted');
    if (zip[0] !== 0x50 || zip[1] !== 0x4b) throw new ImportError('not-a-pptx');
    const made = new Package(zip);
    await made.unpack(step);
    return made;
  }

  private find(part: string): string | undefined {
    const direct = this.index.get(part.toLowerCase());
    if (direct !== undefined) return direct;
    try { return this.index.get(decodeURIComponent(part).toLowerCase()); } catch { return undefined; }
  }

  has(part: string): boolean { return this.find(part) !== undefined; }

  bytes(part: string): Uint8Array | undefined {
    const name = this.find(part);
    if (name === undefined) return undefined;
    const known = this.parts.get(name);
    if (known) return known;
    return extract(this.zip, n => n === name)[name];
  }

  /** Throws ImportError when the file asks for too much altogether, however small its parts are. */
  charge(tags: number): void {
    this.work += tags;
    if (this.work > MAX_WORK) throw new ImportError('too-large');
  }

  /** The parsed part, or null when it is missing, damaged or out of all proportion. Throws ImportError when all parts together are too much. */
  xml(part: string): Element | null {
    const hit = this.xmlCache.get(part);
    if (hit !== undefined) return hit;
    const bytes = this.tooLong.has(this.find(part) ?? '') ? undefined : this.bytes(part);
    let root: Element | null = null;
    if (bytes) {
      this.charge(bytes.length / BYTES_PER_TAG);
      const tags = bytes.length <= MAX_XML ? countTags(bytes) : Infinity;
      if (Number.isFinite(tags)) {
        this.charge(tags);
        this.tags += tags;
        if (this.tags > MAX_TAGS_IN_FILE) throw new ImportError('too-large');
        this.sizes.set(part, tags);
        try { root = parseXml(decode(bytes)); } catch { root = null; }
      }
    }
    this.xmlCache.set(part, root);
    return root;
  }

  /** To be called when a parsed part is gone through once more, as every slide does with its layout and master. */
  again(part: string | undefined): void { this.charge(this.sizes.get(part ?? '') ?? 0); }

  /** Frees the parsed tree of a part that will not be read again. */
  forget(part: string): void {
    for (const p of [part, relsOf(part)]) { this.xmlCache.delete(p); this.sizes.delete(p); }
    this.relCache.delete(part);
  }

  rels(part: string): Map<string, Rel> {
    const cached = this.relCache.get(part);
    if (cached) return cached;
    const out = new Map<string, Rel>();
    for (const r of children(this.xml(relsOf(part)), 'Relationship')) {
      const id = attr(r, 'Id'), target = attr(r, 'Target');
      if (!id || target === undefined) continue;
      const external = attr(r, 'TargetMode') === 'External';
      out.set(id, { id, type: (attr(r, 'Type') ?? '').split('/').pop()!, target: external ? target : resolvePart(part, target), external });
    }
    this.relCache.set(part, out);
    return out;
  }

  rel(part: string, id: string | undefined): Rel | undefined { return id ? this.rels(part).get(id) : undefined; }

  relOfType(part: string, type: string, fits: (target: string) => boolean = () => true): Rel | undefined {
    const rels = this.rels(part);
    this.charge(rels.size);
    for (const r of rels.values()) if (r.type === type && fits(r.target)) return r;
    return undefined;
  }
}

/** Infinity when there are too many, or when one tag or the comments alone would keep a browser busy. A '<' is the same byte in every encoding used here. */
function countTags(bytes: Uint8Array): number {
  let tags = 0, attributes = 0, comments = 0;
  for (let i = 0; i < bytes.length; i++) {
    if (bytes[i] === 0x3d) { if (++attributes > MAX_ATTRIBUTES) return Infinity; continue; }
    if (bytes[i] !== 0x3c) continue;
    if (++tags > MAX_TAGS) return Infinity;
    attributes = 0;
    if ((bytes[i + 1] || bytes[i + 2]) === 0x21 && ++comments > MAX_COMMENTS) return Infinity;
  }
  return tags;
}

function decode(bytes: Uint8Array): string {
  if (bytes[0] === 0xff && bytes[1] === 0xfe) return new TextDecoder('utf-16le').decode(bytes);
  if (bytes[0] === 0xfe && bytes[1] === 0xff) return new TextDecoder('utf-16be').decode(bytes);
  return strFromU8(bytes);
}

/** Extracts entries. None gets larger than listEntries says. */
function extract(zip: Uint8Array, wanted: (name: string) => boolean): Record<string, Uint8Array> {
  try {
    return unzipSync(zip, { filter: f => wanted(f.name) });
  } catch (error) {
    throw new ImportError('damaged', error instanceof Error ? error.message : undefined);
  }
}

/**
 * Names and sizes from the list at the end of the archive. fflate never unpacks more than the size given there. An entry that
 * is not compressed is copied out by its other size, whatever this one says.
 */
function listEntries(zip: Uint8Array): { name: string; size: number }[] {
  const entries: { name: string; size: number }[] = [];
  let total = 0;
  try {
    unzipSync(zip, {
      filter: f => {
        const size = f.compression ? f.originalSize : f.size;
        total += size;
        if (total > MAX_TOTAL || entries.length >= MAX_ENTRIES) throw new ImportError('too-large');
        if (!f.name.endsWith('/')) entries.push({ name: f.name, size });
        return false;
      },
    });
  } catch (error) {
    if (error instanceof ImportError) throw error;
    throw new ImportError('damaged', error instanceof Error ? error.message : undefined);
  }
  return entries;
}
