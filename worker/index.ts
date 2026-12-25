import { cleanUp } from './cleanup';
import type { Env } from './env';
import { HttpError, json, notFound, PAGE_HEADERS } from './http';
import { publicFile, publicInfo, sharePage } from './public';
import { me, signIn, signOut } from './session';
import { createShare, deleteShare, listShares, patchShare, putThumb, replaceShare } from './shares';

type Handler = (request: Request, env: Env, id: string) => Promise<Response>;

const ROUTES: [pattern: RegExp, methods: Record<string, Handler>][] = [
  [/^\/api\/me$/, { GET: me }],
  [/^\/api\/session$/, { POST: signIn, DELETE: signOut }],
  [/^\/api\/shares$/, { GET: listShares, POST: createShare }],
  [/^\/api\/shares\/([A-Za-z0-9]{22})$/, { PUT: replaceShare, PATCH: patchShare, DELETE: deleteShare }],
  [/^\/api\/shares\/([A-Za-z0-9]{22})\/thumb$/, { PUT: putThumb }],
  [/^\/api\/public\/([A-Za-z0-9]{22})$/, { GET: publicInfo }],
  [/^\/api\/public\/([A-Za-z0-9]{22})\/(file)$/, { GET: (request, env, id) => publicFile(request, env, id, 'file') }],
  [/^\/api\/public\/([A-Za-z0-9]{22})\/(thumb)$/, { GET: (request, env, id) => publicFile(request, env, id, 'thumb') }],
];

async function route(request: Request, env: Env): Promise<Response> {
  const { pathname } = new URL(request.url), method = request.method === 'HEAD' ? 'GET' : request.method;
  for (const [pattern, methods] of ROUTES) {
    const match = pattern.exec(pathname);
    if (!match) continue;
    const handler = Object.hasOwn(methods, method) ? methods[method] : undefined;
    if (!handler) return json({ error: 'method-not-allowed' }, 405, { Allow: Object.keys(methods).join(', ') });
    return handler(request, env, match[1]);
  }
  if (pathname.startsWith('/api/')) throw notFound();
  if (method !== 'GET') return json({ error: 'method-not-allowed' }, 405, { Allow: 'GET' });
  if (pathname.startsWith('/s/')) return sharePage(request, env, /^\/s\/([A-Za-z0-9]{22})\/?$/.exec(pathname)?.[1]);

  // Only what matches no file gets here. A script that is missing during a release must not turn into a page that browsers keep.
  if (/^\/(assets|fonts)\//.test(pathname)) throw notFound();
  // Everything else is an address inside the app. One that looks like a file is told to be missing all the same.
  const page = await env.ASSETS.fetch(new Request(new URL('/', request.url), request)), copy = new Response(page.body, page.ok && /\.\w+$/.test(pathname) ? { status: 404, headers: page.headers } : page);
  for (const [name, value] of Object.entries(PAGE_HEADERS)) copy.headers.set(name, value);
  return copy;
}

export default {
  async fetch(request, env, ctx) {
    const work = route(request, env);
    // A change goes on when the visitor leaves, so a cut-off upload still gives back its reserved room.
    if (request.method !== 'GET' && request.method !== 'HEAD') ctx.waitUntil(work.catch(() => {}));
    let response: Response;
    try { response = await work; } catch (e) {
      if (e instanceof HttpError) response = json({ error: e.code }, e.status);
      else {
        console.error('unhandled', e instanceof Error ? e.stack : 'unknown');
        response = json({ error: 'server-error' }, 500);
      }
    }
    if (request.method !== 'HEAD') return response;
    await response.body?.cancel();
    return new Response(null, response);
  },
  async scheduled(_controller, env) { await cleanUp(env); },
} satisfies ExportedHandler<Env>;
