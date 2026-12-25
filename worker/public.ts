import { siteOrigin, type Env } from './env';
import { clientIp, HttpError, json, limit, notFound, PAGE_HEADERS } from './http';
import type { ShareRow } from './shares';

const findShare = (id: string, env: Env): Promise<ShareRow | null> => env.DB.prepare('SELECT * FROM shares WHERE id = ?').bind(id).first<ShareRow>();

export async function publicInfo(request: Request, env: Env, id: string): Promise<Response> {
  await limit(env.RL_PUBLIC, clientIp(request));
  const row = await findShare(id, env);
  if (!row) throw notFound();
  return json({ title: row.title, allowCopy: row.allow_copy === 1, updatedAt: row.updated_at, size: row.size, author: row.author });
}

/** RFC 5987 form, so Thai titles survive; the plain name is for clients that do not know it. */
const disposition = (title: string): string =>
  `attachment; filename="slides.kslide"; filename*=UTF-8''${encodeURIComponent(`${title.replace(/[\\/:*?"<>|]/g, ' ').trim() || 'slides'}.kslide`).replace(/['()*]/g, c => `%${c.charCodeAt(0).toString(16).toUpperCase()}`)}`;

export async function publicFile(request: Request, env: Env, id: string, what: 'file' | 'thumb'): Promise<Response> {
  await limit(env.RL_PUBLIC, clientIp(request));
  const known = /^(?:W\/)?"([^"]+)"$/.exec(request.headers.get('If-None-Match') ?? '')?.[1];
  // An update can swap the file between the two reads, so a missing object is looked up once more.
  for (let attempt = 0; attempt < 2; attempt++) {
    const row = await findShare(id, env), key = what === 'file' ? row?.file_key : row?.thumb_key;
    if (!row || !key) throw notFound();
    const object = await env.DECKS.get(key, known ? { onlyIf: { etagDoesNotMatch: known } } : {});
    if (!object) continue;
    const headers = new Headers({
      ETag: object.httpEtag, 'Cache-Control': 'public, max-age=60, must-revalidate', 'X-Content-Type-Options': 'nosniff', 'X-Robots-Tag': 'noindex',
      'Content-Security-Policy': "default-src 'none'; frame-ancestors 'none'",
    });
    if (!('body' in object)) return new Response(null, { status: 304, headers });
    headers.set('Content-Length', String(object.size));
    if (what === 'thumb') {
      headers.set('Content-Type', 'image/jpeg');
      headers.set('Cross-Origin-Resource-Policy', 'cross-origin');   // link previews in chat apps
    } else {
      headers.set('Content-Type', 'application/octet-stream');
      headers.set('Content-Disposition', disposition(row.title));
      headers.set('Cross-Origin-Resource-Policy', 'same-origin');
    }
    return new Response(object.body, { headers });
  }
  throw notFound();
}

const ENTITIES: Record<string, string> = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
const escapeHtml = (text: string): string => text.replace(/[&<>"']/g, c => ENTITIES[c]);

/**
 * The app's page for a shared link, with a title and picture for link previews. Unknown links get the same page with 404,
 * and an address that asks too often gets it with 429: the app then says so and offers to try again.
 */
export async function sharePage(request: Request, env: Env, id: string | undefined): Promise<Response> {
  const { success: free } = await env.RL_PUBLIC.limit({ key: clientIp(request) });
  const row = id === undefined || !free ? null : await findShare(id, env);
  // Asked for as '/', because '/index.html' answers with a redirect. The visitor's own headers stay out: a 304 has no page.
  const page = await env.ASSETS.fetch(new Request(new URL('/', request.url)));
  if (!page.ok) throw new HttpError(503, 'app-unavailable');

  const headers = new Headers(page.headers);
  for (const name of ['ETag', 'Last-Modified', 'Content-Length']) headers.delete(name);
  for (const [name, value] of Object.entries(PAGE_HEADERS)) headers.set(name, value);
  headers.set('Cache-Control', free ? 'no-cache' : 'no-store');
  headers.set('X-Robots-Tag', 'noindex, nofollow');
  if (!free) { headers.set('Retry-After', '60'); return new Response(page.body, { status: 429, headers }); }

  const title = row?.title || 'Koo Mean Slide', tags: [string, string, string][] = [['name', 'robots', 'noindex, nofollow']];
  if (row) {
    const site = siteOrigin(env, request);
    tags.push(['property', 'og:type', 'website'], ['property', 'og:site_name', 'Koo Mean Slide'], ['property', 'og:url', `${site}/s/${row.id}`], ['property', 'og:title', title],
      ['property', 'og:description', row.author ? `Slides by ${row.author}` : 'Slides made with Koo Mean Slide']);
    if (row.thumb_key) tags.push(['property', 'og:image', `${site}/api/public/${row.id}/thumb?v=${row.updated_at}`]);
    tags.push(['name', 'twitter:card', row.thumb_key ? 'summary_large_image' : 'summary']);
  }
  const added = tags.map(([kind, name, content]) => `<meta ${kind}="${name}" content="${escapeHtml(content)}">`).join('');
  return new HTMLRewriter()
    .on('head > title', { element(el) { el.setInnerContent(title); } })
    // The app's own preview tags would otherwise come first and win.
    .on('meta[property^="og:"], meta[name^="twitter:"], meta[name="robots"]', { element(el) { el.remove(); } })
    .on('head', { element(el) { el.append(added, { html: true }); } })
    .transform(new Response(page.body, { status: row ? 200 : 404, headers }));
}
