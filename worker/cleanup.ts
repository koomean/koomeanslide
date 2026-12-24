import type { Env } from './env';

const HOUR = 3_600_000, DAY = 24 * HOUR;
/** Keeps one run inside the limits of a scheduled worker; the rest waits for the next day. */
const MAX_PAGES = 20;

/** Daily: ends old sessions, gives back room promised to uploads that died, and deletes files no share points to. */
export async function cleanUp(env: Env, now = Date.now()): Promise<void> {
  await env.DB.batch([
    env.DB.prepare('DELETE FROM sessions WHERE expires_at <= ?').bind(now),
    env.DB.prepare('DELETE FROM reservations WHERE created_at <= ?').bind(now - 6 * HOUR),
  ]);
  let cursor: string | undefined;
  for (let page = 0; page < MAX_PAGES; page++) {
    const list = await env.DECKS.list({ limit: 1000, cursor });
    // A file younger than a day may belong to an upload that is about to be committed.
    const old = list.objects.filter(object => object.uploaded.getTime() < now - DAY).map(object => object.key);
    if (old.length) {
      const { results } = await env.DB.prepare('SELECT file_key, thumb_key FROM shares').all<{ file_key: string; thumb_key: string | null }>();
      const used = new Set(results.flatMap(row => [row.file_key, row.thumb_key])), orphans = old.filter(key => !used.has(key));
      if (orphans.length) { await env.DECKS.delete(orphans); console.log(`cleaned ${orphans.length} files`); }
    }
    if (!list.truncated) return;
    cursor = list.cursor;
  }
}
