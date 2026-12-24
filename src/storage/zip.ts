import { Deflate, Inflate } from 'fflate';
import { DeckError } from '../model/validate';
import { crc32, pacer, readBytes, type Bytes } from './bytes';

/* Reading and writing go through the central directory with known sizes. fflate only does the compression, so an
   uploaded picture is never copied through JavaScript memory more than one slice at a time. */

export const ZIP_LIMITS = { total: 300 * 1024 * 1024, entry: 60 * 1024 * 1024, entries: 5000 } as const;

/** Real content does not shrink this much. Small outputs are exempt, since a short run of equal bytes can. */
const MAX_RATIO = 400, RATIO_FLOOR = 8 * 1024 * 1024;
const SLICE = 1024 * 1024;

const LOCAL = 0x04034b50, CENTRAL = 0x02014b50, END = 0x06054b50;

/* ---------------------------------------------------------------- writing */

export interface ZipInput { name: string; data: Bytes | Blob; compress?: boolean }

function record(size: number, fields: [at: number, bytes: 2 | 4, value: number][], name: Bytes): Bytes {
  const out = new Uint8Array(size + name.length), view = new DataView(out.buffer);
  for (const [at, bytes, value] of fields) { if (bytes === 2) view.setUint16(at, value, true); else view.setUint32(at, value, true); }
  out.set(name, size);
  return out;
}

async function deflate(data: Bytes, breathe: () => Promise<void>): Promise<Bytes[]> {
  const out: Bytes[] = [];
  const stream = new Deflate({ level: 6 }, chunk => { out.push(chunk); });
  for (let at = 0; at < data.length || at === 0; at += SLICE / 4) {
    stream.push(data.subarray(at, at + SLICE / 4), at + SLICE / 4 >= data.length);
    await breathe();
  }
  return out;
}

export async function writeZip(inputs: ZipInput[], type: string): Promise<Blob> {
  const breathe = pacer(), parts: BlobPart[] = [], directory: Bytes[] = [], now = new Date();
  const time = (now.getHours() << 11) | (now.getMinutes() << 5) | (now.getSeconds() >> 1);
  const date = ((now.getFullYear() - 1980) << 9) | ((now.getMonth() + 1) << 5) | now.getDate();
  let offset = 0;
  for (const { name, data, compress } of inputs) {
    const blob = data instanceof Blob ? data : new Blob([data]);
    let crc = 0;
    for (let at = 0; at < blob.size; at += SLICE) { crc = crc32(await readBytes(blob.slice(at, at + SLICE)), crc); await breathe(); }
    const packed = compress ? await deflate(data instanceof Blob ? await readBytes(data) : data, breathe) : undefined;
    const method = packed ? 8 : 0, size = packed ? packed.reduce((n, c) => n + c.length, 0) : blob.size;
    const label = new TextEncoder().encode(name);
    const local = record(30, [[0, 4, LOCAL], [4, 2, 20], [8, 2, method], [10, 2, time], [12, 2, date], [14, 4, crc], [18, 4, size], [22, 4, blob.size], [26, 2, label.length]], label);
    directory.push(record(46, [[0, 4, CENTRAL], [4, 2, 20], [6, 2, 20], [10, 2, method], [12, 2, time], [14, 2, date], [16, 4, crc], [20, 4, size],
      [24, 4, blob.size], [28, 2, label.length], [42, 4, offset]], label));
    parts.push(local, ...(packed ?? [blob]));
    offset += local.length + size;
  }
  const length = directory.reduce((n, d) => n + d.length, 0);
  parts.push(...directory, record(22, [[0, 4, END], [8, 2, inputs.length], [10, 2, inputs.length], [12, 4, length], [16, 4, offset]], new Uint8Array(0)));
  return new Blob(parts, { type });
}

/* ---------------------------------------------------------------- reading */

interface Entry { name: string; method: number; crc: number; packed: number; size: number; offset: number }

const damaged = (detail: string) => new DeckError('damaged', detail);

/** Names are only ever used as lookup keys, but a path that climbs out of its folder marks a crafted file. */
function checkName(name: string): void {
  if (!name || name.length > 255 || /[\\\u0000-\u001f]|^\/|^[A-Za-z]:/.test(name) || name.split('/').includes('..')) throw new DeckError('unsafe', 'entry name');
}

/** Reads a ZIP that nobody vouches for. Sizes in its headers are never trusted; output is counted while it is produced. */
export class ZipReader {
  private readonly blob: Blob;
  private readonly entries: Map<string, Entry>;
  private readonly breathe = pacer();
  private produced = 0;

  private constructor(blob: Blob, entries: Map<string, Entry>) { this.blob = blob; this.entries = entries; }

  static async open(blob: Blob): Promise<ZipReader> {
    if (blob.size > ZIP_LIMITS.total + SLICE) throw new DeckError('too-large', 'file');
    const tailAt = Math.max(0, blob.size - 65_557), tail = await readBytes(blob.slice(tailAt)), view = new DataView(tail.buffer);
    let end = tail.length - 22;
    while (end >= 0 && view.getUint32(end, true) !== END) end--;
    if (end < 0) throw new DeckError('not-a-deck', 'zip');
    const count = view.getUint16(end + 10, true), length = view.getUint32(end + 12, true), start = view.getUint32(end + 16, true);
    if (count > ZIP_LIMITS.entries) throw new DeckError('too-large', 'entries');
    if (view.getUint16(end + 8, true) !== count || start + length > tailAt + end) throw damaged('directory');

    const dir = await readBytes(blob.slice(start, start + length)), at = new DataView(dir.buffer), entries = new Map<string, Entry>();
    let pos = 0;
    for (let i = 0; i < count; i++) {
      if (pos + 46 > dir.length || at.getUint32(pos, true) !== CENTRAL) throw damaged('directory');
      const nameLength = at.getUint16(pos + 28, true), next = pos + 46 + nameLength + at.getUint16(pos + 30, true) + at.getUint16(pos + 32, true);
      if (next > dir.length) throw damaged('directory');
      const name = new TextDecoder().decode(dir.subarray(pos + 46, pos + 46 + nameLength));
      checkName(name);
      if (entries.has(name)) throw new DeckError('unsafe', 'duplicate entry');
      if (at.getUint16(pos + 8, true) & 1) throw new DeckError('unsafe', 'encrypted');
      entries.set(name, {
        name, method: at.getUint16(pos + 10, true), crc: at.getUint32(pos + 16, true), packed: at.getUint32(pos + 20, true),
        size: at.getUint32(pos + 24, true), offset: at.getUint32(pos + 42, true),
      });
      pos = next;
    }
    return new ZipReader(blob, entries);
  }

  names(): string[] { return [...this.entries.keys()]; }
  has(name: string): boolean { return this.entries.has(name); }

  async read(name: string, max: number = ZIP_LIMITS.entry): Promise<Bytes> {
    const entry = this.entries.get(name);
    if (!entry) throw damaged(`missing ${name}`);
    if (entry.size > max) throw new DeckError('too-large', name);
    const head = await readBytes(this.blob.slice(entry.offset, entry.offset + 30));
    const view = new DataView(head.buffer);
    if (head.length < 30 || view.getUint32(0, true) !== LOCAL) throw damaged(name);
    const start = entry.offset + 30 + view.getUint16(26, true) + view.getUint16(28, true), body = this.blob.slice(start, start + entry.packed);
    if (body.size !== entry.packed) throw damaged(name);

    const chunks: Bytes[] = [];
    let size = 0, crc = 0;
    const take = (chunk: Bytes, consumed: number) => {
      size += chunk.length;
      this.produced += chunk.length;
      if (size > max || this.produced > ZIP_LIMITS.total) throw new DeckError('too-large', name);
      if (size > RATIO_FLOOR && size > consumed * MAX_RATIO) throw new DeckError('unsafe', 'compression ratio');
      crc = crc32(chunk, crc);
      chunks.push(chunk);
    };
    if (entry.method === 0) {
      for (let at = 0; at < body.size; at += SLICE) { take(await readBytes(body.slice(at, at + SLICE)), at + SLICE); await this.breathe(); }
    } else if (entry.method === 8) {
      await this.inflate(body, name, take);
    } else throw new DeckError('unsafe', 'compression method');
    if (size !== entry.size || crc !== entry.crc) throw damaged(name);

    const out = new Uint8Array(size);
    let at = 0;
    for (const chunk of chunks) { out.set(chunk, at); at += chunk.length; }
    return out;
  }

  private async inflate(body: Blob, name: string, take: (chunk: Bytes, consumed: number) => void): Promise<void> {
    const STEP = 16 * 1024;   // one step expands to at most 16 MB, so a bomb is caught early
    let consumed = 0;
    const stream = new Inflate(chunk => { take(chunk, consumed); });
    for (let at = 0; at < body.size || at === 0; at += SLICE) {
      const input = await readBytes(body.slice(at, at + SLICE));
      for (let i = 0; i < input.length || i === 0; i += STEP) {
        const piece = input.subarray(i, i + STEP);
        consumed += piece.length;
        try { stream.push(piece, consumed >= body.size); } catch (e) { throw e instanceof DeckError ? e : damaged(name); }
        await this.breathe();
      }
    }
  }
}
