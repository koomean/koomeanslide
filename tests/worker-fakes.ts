import { readFileSync } from 'node:fs';
import { DatabaseSync, type SQLInputValue } from 'node:sqlite';

/* Doubles for the Cloudflare bindings: D1 on real SQLite, R2 in memory, and the two stream and HTML classes Node lacks. */

export class FakeD1 {
  readonly sqlite = new DatabaseSync(':memory:');
  /** set to make the next batch fail after it was committed, as when the answer is lost on the way */
  loseNextBatch = false;
  constructor() { this.sqlite.exec(readFileSync(new URL('../migrations/0001_init.sql', import.meta.url), 'utf8')); }
  prepare(sql: string): FakeStatement { return new FakeStatement(this, sql, []); }
  async batch(statements: FakeStatement[]) {
    this.sqlite.exec('BEGIN');
    let results;
    try { results = statements.map(s => s.execute()); this.sqlite.exec('COMMIT'); } catch (e) { this.sqlite.exec('ROLLBACK'); throw e; }
    if (this.loseNextBatch) { this.loseNextBatch = false; throw new Error('network connection lost'); }
    return results;
  }
  rows(sql: string) { return this.sqlite.prepare(sql).all() as Record<string, unknown>[]; }
}

class FakeStatement {
  private readonly db: FakeD1;
  private readonly sql: string;
  private readonly values: SQLInputValue[];
  constructor(db: FakeD1, sql: string, values: SQLInputValue[]) { this.db = db; this.sql = sql; this.values = values; }
  bind(...values: SQLInputValue[]) { return new FakeStatement(this.db, this.sql, values); }
  execute() {
    const results = this.db.sqlite.prepare(this.sql).all(...this.values) as Record<string, unknown>[];
    const { n } = this.db.sqlite.prepare('SELECT changes() AS n').get() as { n: number };
    return { success: true, results, meta: { changes: /^\s*select/i.test(this.sql) ? 0 : n } };
  }
  async run() { return this.execute(); }
  async all() { return this.execute(); }
  async first() { return this.execute().results[0] ?? null; }
}

interface Stored { bytes: Uint8Array<ArrayBuffer>; uploaded: Date; etag: string }

export class FakeR2 {
  readonly objects = new Map<string, Stored>();
  failPut = false;
  /** runs before each read, to change things between two steps of a request */
  beforeGet?: () => void;
  private count = 0;

  async put(key: string, value: ReadableStream | Uint8Array) {
    if (this.failPut) { await new Promise(r => { setTimeout(r, 5); }); throw new Error('R2 is down'); }
    const bytes = new Uint8Array(await new Response(value as BodyInit).arrayBuffer());
    this.objects.set(key, { bytes, uploaded: new Date(), etag: `etag${++this.count}` });
    return {};
  }
  async get(key: string, options: { onlyIf?: { etagDoesNotMatch: string } } = {}) {
    this.beforeGet?.();
    const found = this.objects.get(key);
    if (!found) return null;
    const head = { key, size: found.bytes.length, etag: found.etag, httpEtag: `"${found.etag}"`, uploaded: found.uploaded };
    return options.onlyIf?.etagDoesNotMatch === found.etag ? head : { ...head, body: new Response(found.bytes).body };
  }
  async delete(keys: string | string[]) { for (const key of [keys].flat()) this.objects.delete(key); }
  async list({ cursor, limit = 1000 }: { cursor?: string; limit?: number }) {
    const all = [...this.objects].sort(([a], [b]) => (a < b ? -1 : 1)), from = Number(cursor ?? 0), page = all.slice(from, from + Math.min(limit, 2));
    const truncated = from + page.length < all.length;
    return { objects: page.map(([key, o]) => ({ key, uploaded: o.uploaded })), truncated, ...(truncated && { cursor: String(from + page.length) }) };
  }
}

export class FakeFixedLengthStream extends TransformStream<Uint8Array, Uint8Array> {
  constructor(length: number) {
    let seen = 0;
    super({
      transform(chunk, controller) { seen += chunk.length; if (seen > length) throw new TypeError('too long'); controller.enqueue(chunk); },
      flush() { if (seen < length) throw new TypeError('too short'); },
    });
  }
}

interface Handlers { element(el: { setInnerContent(text: string): void; remove(): void; append(html: string, options: { html: boolean }): void }): void }

/** Knows only the selectors the worker uses. */
export class FakeHTMLRewriter {
  private readonly rules: [string, Handlers][] = [];
  on(selector: string, handlers: Handlers) { this.rules.push([selector, handlers]); return this; }
  transform(response: Response): Response {
    const { rules } = this, escape = (t: string) => t.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
    const body = new ReadableStream({
      async start(controller) {
        let html = await response.text();
        for (const [selector, handlers] of rules) {
          const pattern = selector === 'head > title' ? /(<title>)([^<]*)(<\/title>)/ : selector === 'head' ? /(<head>)([\s\S]*)(<\/head>)/ : /()(<meta (?:property="og:|name="twitter:|name="robots")[^>]*>)()/g;
          html = html.replace(pattern, (_all, open: string, inner: string, close: string) => {
            let out = inner;
            handlers.element({ setInnerContent: t => { out = escape(t); }, remove: () => { out = ''; }, append: t => { out += t; } });
            return open + out + close;
          });
        }
        controller.enqueue(new TextEncoder().encode(html));
        controller.close();
      },
    });
    return new Response(body, response);
  }
}
