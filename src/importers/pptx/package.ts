import { strFromU8, unzipSync } from 'fflate';
import { ImportError } from '../types';
import { attr, children, parseXml } from './xml';

const MAX_TOTAL = 400 * 1024 * 1024;
const MAX_ENTRIES = 20_000;
const MAX_XML = 64 * 1024 * 1024;

export interface Rel { id: string; type: string; target: string; external: boolean }

const folderOf = (part: string) => part.slice(0, part.lastIndexOf('/') + 1);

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
  private parts = new Map<string, Uint8Array>();
  private xmlCache = new Map<string, Element | null>();
  private relCache = new Map<string, Map<string, Rel>>();
  private zip: Uint8Array;

  private constructor(zip: Uint8Array) {
    this.zip = zip;
    for (const name of listEntries(zip)) this.index.set(plainName(name).toLowerCase(), name);
    for (const [name, data] of Object.entries(extract(zip, isXml))) this.parts.set(name, data);
  }

  static async open(file: Blob): Promise<Package> {
    if (file.size > MAX_TOTAL) throw new ImportError('too-large');
    const zip = new Uint8Array(await file.arrayBuffer());
    // Password-protected files are OLE containers around the real package.
    if (zip[0] === 0xd0 && zip[1] === 0xcf) throw new ImportError('encrypted');
    if (zip[0] !== 0x50 || zip[1] !== 0x4b) throw new ImportError('not-a-pptx');
    return new Package(zip);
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

  xml(part: string): Element | null {
    const hit = this.xmlCache.get(part);
    if (hit !== undefined) return hit;
    const bytes = this.bytes(part);
    let root: Element | null = null;
    if (bytes && bytes.length <= MAX_XML) {
      try { root = parseXml(decode(bytes)); } catch { root = null; }
    }
    this.xmlCache.set(part, root);
    return root;
  }

  /** Frees the parsed tree of a part that will not be read again. */
  forget(part: string): void { this.xmlCache.delete(part); this.relCache.delete(part); }

  rels(part: string): Map<string, Rel> {
    const cached = this.relCache.get(part);
    if (cached) return cached;
    const out = new Map<string, Rel>();
    const folder = folderOf(part);
    const root = this.xml(`${folder}_rels/${part.slice(folder.length)}.rels`);
    for (const r of children(root, 'Relationship')) {
      const id = attr(r, 'Id'), target = attr(r, 'Target');
      if (!id || target === undefined) continue;
      const external = attr(r, 'TargetMode') === 'External';
      out.set(id, { id, type: (attr(r, 'Type') ?? '').split('/').pop()!, target: external ? target : resolvePart(part, target), external });
    }
    this.relCache.set(part, out);
    return out;
  }

  rel(part: string, id: string | undefined): Rel | undefined { return id ? this.rels(part).get(id) : undefined; }

  relOfType(part: string, type: string): Rel | undefined {
    for (const r of this.rels(part).values()) if (r.type === type) return r;
    return undefined;
  }
}

function decode(bytes: Uint8Array): string {
  if (bytes[0] === 0xff && bytes[1] === 0xfe) return new TextDecoder('utf-16le').decode(bytes);
  if (bytes[0] === 0xfe && bytes[1] === 0xff) return new TextDecoder('utf-16be').decode(bytes);
  return strFromU8(bytes);
}

/** Extracts entries. fflate never writes more than the size an entry declares, so the declared sizes are a true upper bound. */
function extract(zip: Uint8Array, wanted: (name: string) => boolean): Record<string, Uint8Array> {
  try {
    return unzipSync(zip, { filter: f => wanted(f.name) });
  } catch (error) {
    throw new ImportError('damaged', error instanceof Error ? error.message : undefined);
  }
}

function listEntries(zip: Uint8Array): string[] {
  const names: string[] = [];
  let total = 0;
  try {
    unzipSync(zip, {
      filter: f => {
        total += f.originalSize;
        if (total > MAX_TOTAL || names.length >= MAX_ENTRIES) throw new ImportError('too-large');
        if (!f.name.endsWith('/')) names.push(f.name);
        return false;
      },
    });
  } catch (error) {
    if (error instanceof ImportError) throw error;
    throw new ImportError('damaged', error instanceof Error ? error.message : undefined);
  }
  return names;
}
