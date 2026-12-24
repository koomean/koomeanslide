import { randomId } from './crypto';
import { siteOrigin, type Env } from './env';
import { checkOrigin, cleanText, empty, HttpError, json, limit, notFound, readBody, readJson } from './http';
import { requireSharer, type Session } from './session';

const DECK_MIME = 'application/vnd.koomean.slide+zip';
const MAX_THUMB = 512 * 1024;

export interface ShareRow {
  id: string; owner: string; author: string; title: string; allow_copy: number; file_key: string; size: number;
  thumb_key: string | null; thumb_size: number; created_at: number; updated_at: number;
}

const summary = (row: ShareRow, env: Env, request: Request) => ({
  id: row.id, url: `${siteOrigin(env, request)}/s/${row.id}`, title: row.title, allowCopy: row.allow_copy === 1, size: row.size,
  hasThumb: row.thumb_key !== null, createdAt: row.created_at, updatedAt: row.updated_at,
});

/** Bytes in use plus bytes promised to running uploads. */
const USED = '((SELECT COALESCE(SUM(size + thumb_size), 0) FROM shares) + (SELECT COALESCE(SUM(bytes), 0) FROM reservations))';

async function sharer(request: Request, env: Env): Promise<Session> {
  checkOrigin(request, env);
  const session = await requireSharer(request, env);
  await limit(env.RL_WRITE, session.owner);
  return session;
}

/** Someone else's share looks the same as one that does not exist. */
async function ownShare(id: string, session: Session, env: Env): Promise<ShareRow> {
  const row = await env.DB.prepare('SELECT * FROM shares WHERE id = ? AND owner = ?').bind(id, session.owner).first<ShareRow>();
  if (!row) throw notFound();
  return row;
}

/* ----------------------------------------------------------------- upload */

/** A .kslide file is a ZIP whose first entry is "mimetype", stored without compression. */
function isDeckFile(head: Uint8Array): boolean {
  const view = new DataView(head.buffer, head.byteOffset, head.length);
  return head.length >= 38 + DECK_MIME.length && view.getUint32(0) === 0x504b0304 && view.getUint16(8, true) === 0
    && view.getUint16(26, true) === 8 && view.getUint16(28, true) === 0
    && new TextDecoder().decode(head.subarray(30, 38 + DECK_MIME.length)) === `mimetype${DECK_MIME}`;
}

/**
 * Streams the body to R2. The first bytes are checked here; the rest is piped by the runtime without passing through
 * JavaScript, and FixedLengthStream fails the upload when the body is longer or shorter than announced.
 */
async function storeDeck(body: ReadableStream<Uint8Array>, length: number, key: string, env: Env): Promise<void> {
  const reader = body.getReader(), wanted = 38 + DECK_MIME.length;
  let head: Uint8Array = new Uint8Array(0), ended = false;
  while (head.length < wanted && !ended) {
    const { done, value } = await reader.read();
    if (done) { ended = true; break; }
    const joined = new Uint8Array(head.length + value.length);
    joined.set(head);
    joined.set(value, head.length);
    head = joined;
  }
  if (!isDeckFile(head)) { await reader.cancel().catch(() => {}); throw new HttpError(400, 'not-a-deck'); }
  reader.releaseLock();

  const stop = new AbortController(), fixed = new FixedLengthStream(length);
  const pump = (async () => {
    const writer = fixed.writable.getWriter();
    await writer.write(head);
    writer.releaseLock();
    await body.pipeTo(fixed.writable, { signal: stop.signal });
  })();
  const put = env.DECKS.put(key, fixed.readable, { httpMetadata: { contentType: 'application/octet-stream' } });
  try { await Promise.all([put, pump]); } catch (e) {
    // Either side can fail first and leave the other waiting for ever, so the first failure ends both.
    stop.abort();
    console.error('upload', e instanceof Error ? e.message : 'failed');
    throw new HttpError(502, 'upload-failed');
  }
}

/** Reserves room, stores the file under a new key, and hands over to `commit`. Whatever fails, nothing is left behind. */
async function upload<T>(request: Request, env: Env, key: string, commit: (size: number) => Promise<T>): Promise<T> {
  const announced = request.headers.get('Content-Length');
  if (!request.body || !announced || !/^\d{1,12}$/.test(announced)) throw new HttpError(411, 'length-required');
  const size = Number(announced);
  if (size > env.MAX_DECK_BYTES) throw new HttpError(413, 'too-large');

  // One statement, so two uploads at the same moment cannot both take the last room.
  const reserved = await env.DB.prepare(`INSERT INTO reservations (file_key, bytes, created_at) SELECT ?1, ?2, ?3 WHERE ${USED} + ?2 <= ?4`)
    .bind(key, size, Date.now(), env.MAX_TOTAL_BYTES).run();
  if (reserved.meta.changes !== 1) throw new HttpError(507, 'storage-full');
  let sent = false;
  try {
    await storeDeck(request.body as ReadableStream<Uint8Array>, size, key, env);
    sent = true;
    return await commit(size);
  } catch (e) {
    // When the answer to the commit got lost, the share may already point at the new file. Then it has to stay;
    // if it turns out to be unused, the daily clean-up finds it.
    const inUse = sent && await env.DB.prepare('SELECT 1 FROM shares WHERE file_key = ?').bind(key).first().then(row => row !== null, () => true);
    if (!inUse) await Promise.allSettled([env.DECKS.delete(key), release(key, env).run()]);
    throw e;
  }
}

const release = (key: string, env: Env): D1PreparedStatement => env.DB.prepare('DELETE FROM reservations WHERE file_key = ?').bind(key);
/** A file that could not be deleted now is found by the daily clean-up. */
const discard = async (keys: (string | null)[], env: Env): Promise<void> => {
  const list = keys.filter(key => key !== null);
  if (list.length) await env.DECKS.delete(list).catch(() => { console.error('delete failed'); });
};

/* --------------------------------------------------------------- handlers */

export async function listShares(request: Request, env: Env): Promise<Response> {
  const session = await requireSharer(request, env);
  const [shares, used] = await env.DB.batch<Record<string, unknown>>([
    env.DB.prepare('SELECT * FROM shares WHERE owner = ? ORDER BY updated_at DESC LIMIT 1000').bind(session.owner),
    env.DB.prepare(`SELECT ${USED} AS bytes`),
  ]);
  return json({
    shares: (shares.results as unknown as ShareRow[]).map(row => summary(row, env, request)), usedBytes: Number(used.results[0]?.bytes ?? 0), limitBytes: env.MAX_TOTAL_BYTES,
  });
}

export async function createShare(request: Request, env: Env): Promise<Response> {
  const session = await sharer(request, env), query = new URL(request.url).searchParams;
  const id = randomId(22), key = `decks/${id}/${randomId(12)}`, now = Date.now();
  const row = await upload(request, env, key, async size => {
    const [added] = await env.DB.batch<ShareRow>([
      env.DB.prepare(`INSERT INTO shares (id, owner, author, title, allow_copy, file_key, size, created_at, updated_at)
        VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?8) RETURNING *`)
        .bind(id, session.owner, session.name, cleanText(query.get('title'), 200), query.get('allowCopy') === '1' ? 1 : 0, key, size, now),
      release(key, env),
    ]);
    return added.results[0];
  });
  return json({ share: summary(row, env, request) }, 201);
}

export async function replaceShare(request: Request, env: Env, id: string): Promise<Response> {
  const session = await sharer(request, env), title = new URL(request.url).searchParams.get('title');
  await ownShare(id, session, env);
  const key = `decks/${id}/${randomId(12)}`;
  const { row, old } = await upload(request, env, key, async size => {
    // Reading the old key inside the batch gives the file that this update really replaces, even with two at once.
    const [before, after] = await env.DB.batch<ShareRow>([
      env.DB.prepare('SELECT * FROM shares WHERE id = ? AND owner = ?').bind(id, session.owner),
      env.DB.prepare('UPDATE shares SET file_key = ?1, size = ?2, author = ?3, title = COALESCE(?4, title), updated_at = ?5 WHERE id = ?6 AND owner = ?7 RETURNING *')
        .bind(key, size, session.name, title === null ? null : cleanText(title, 200), Date.now(), id, session.owner),
      release(key, env),
    ]);
    if (!after.results[0]) throw notFound();   // turned off while the file was on its way
    return { row: after.results[0], old: before.results[0].file_key };
  });
  await discard([old], env);
  return json({ share: summary(row, env, request) });
}

export async function patchShare(request: Request, env: Env, id: string): Promise<Response> {
  const session = await sharer(request, env), { allowCopy } = await readJson(request);
  if (typeof allowCopy !== 'boolean') throw new HttpError(400, 'bad-request');
  const row = await env.DB.prepare('UPDATE shares SET allow_copy = ? WHERE id = ? AND owner = ? RETURNING *')
    .bind(allowCopy ? 1 : 0, id, session.owner).first<ShareRow>();
  if (!row) throw notFound();
  return json({ share: summary(row, env, request) });
}

export async function putThumb(request: Request, env: Env, id: string): Promise<Response> {
  const session = await sharer(request, env);
  await ownShare(id, session, env);
  const bytes = await readBody(request, MAX_THUMB);
  if (bytes.length < 4 || bytes[0] !== 0xff || bytes[1] !== 0xd8 || bytes[2] !== 0xff) throw new HttpError(400, 'not-a-jpeg');
  const key = `thumbs/${id}/${randomId(12)}`;
  await env.DECKS.put(key, bytes, { httpMetadata: { contentType: 'image/jpeg' } });
  const [before, after] = await env.DB.batch<ShareRow>([
    env.DB.prepare('SELECT * FROM shares WHERE id = ? AND owner = ?').bind(id, session.owner),
    env.DB.prepare(`UPDATE shares SET thumb_key = ?1, thumb_size = ?2 WHERE id = ?3 AND owner = ?4 AND ${USED} - thumb_size + ?2 <= ?5 RETURNING *`)
      .bind(key, bytes.length, id, session.owner, env.MAX_TOTAL_BYTES),
  ]);
  if (!after.results[0]) {
    await discard([key], env);
    throw before.results[0] ? new HttpError(507, 'storage-full') : notFound();
  }
  await discard([before.results[0].thumb_key], env);
  return empty();
}

export async function deleteShare(request: Request, env: Env, id: string): Promise<Response> {
  const session = await sharer(request, env);
  // The link stops working first; the files follow.
  const row = await env.DB.prepare('DELETE FROM shares WHERE id = ? AND owner = ? RETURNING *').bind(id, session.owner).first<ShareRow>();
  if (!row) throw notFound();
  await discard([row.file_key, row.thumb_key], env);
  return empty();
}
