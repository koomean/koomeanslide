import { readFileSync } from 'node:fs';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { makeDeck } from '../src/model/factory';
import { packDeck } from '../src/storage/file';
import { FakeD1, FakeFixedLengthStream, FakeHTMLRewriter, FakeR2 } from './worker-fakes';

const ORIGIN = 'https://slide.koomean.com', CLIENT = 'client.apps.googleusercontent.com', DAY = 86_400_000;
const INDEX = '<!doctype html><html><head><title>Koo Mean Slide</title><meta property="og:title" content="app"></head><body><div id="root"></div></body></html>';

interface Worker { fetch(request: Request, env: unknown, ctx: unknown): Promise<Response>; scheduled(controller: unknown, env: unknown): Promise<void> }
let worker: Worker, http: { PAGE_HEADERS: Record<string, string> };

const pair = async () => crypto.subtle.generateKey({ name: 'RSASSA-PKCS1-v1_5', modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]), hash: 'SHA-256' }, true, ['sign', 'verify']);
let good: CryptoKeyPair, other: CryptoKeyPair;
const jwksFetch = vi.fn(), waitUntil = vi.fn();

beforeAll(async () => {
  vi.stubGlobal('FixedLengthStream', FakeFixedLengthStream);
  vi.stubGlobal('HTMLRewriter', FakeHTMLRewriter);
  [good, other] = [await pair(), await pair()];
  // The worker has its own tsconfig with Cloudflare's types, so it is loaded by path instead of being pulled into this one.
  const load = (path: string): Promise<unknown> => import(/* @vite-ignore */ new URL(path, import.meta.url).href);
  worker = (await load('../worker/index.ts') as { default: Worker }).default;
  http = await load('../worker/http.ts') as typeof http;
});

const b64 = (data: Uint8Array | object) => Buffer.from(data instanceof Uint8Array ? data : JSON.stringify(data)).toString('base64url');
async function token(claims: object = {}, header: object = {}, key = good.privateKey): Promise<string> {
  const now = Math.floor(Date.now() / 1000);
  const text = `${b64({ alg: 'RS256', kid: 'k1', typ: 'JWT', ...header })}.${b64({
    iss: 'https://accounts.google.com', aud: CLIENT, azp: CLIENT, sub: '1234567890', email: 'me@example.test', email_verified: true, iat: now, exp: now + 3600,
    name: 'คูมีน', picture: 'https://lh3.googleusercontent.com/a/x=s96-c', ...claims })}`;
  return `${text}.${b64(new Uint8Array(await crypto.subtle.sign('RSASSA-PKCS1-v1_5', key, new TextEncoder().encode(text))))}`;
}

function makeEnv(over: object = {}) {
  const portal = vi.fn(async (_url: string, _init: RequestInit): Promise<Response> => Response.json({ user: { role: 'public; Slide' } }));
  const limiter = () => ({ limit: vi.fn(async (_options: { key: string }) => ({ success: true })) });
  return {
    DB: new FakeD1(), DECKS: new FakeR2(), PORTAL: { fetch: portal }, ASSETS: { fetch: vi.fn(async (_r: Request) => new Response(INDEX, { headers: { 'Content-Type': 'text/html', ETag: '"i"' } })) },
    RL_PUBLIC: limiter(), RL_SIGNIN: limiter(), RL_WRITE: limiter(), GOOGLE_CLIENT_ID: CLIENT, SHARE_ROLES: 'admin,slide', MAX_DECK_BYTES: 5_000_000, MAX_TOTAL_BYTES: 20_000_000,
    PUBLIC_ORIGIN: ORIGIN, ...over,
  };
}
let env: ReturnType<typeof makeEnv>;

interface Call { method?: string; body?: BodyInit; cookie?: string; origin?: string | null; headers?: Record<string, string>; host?: string }
function call(path: string, { method = 'GET', body, cookie, origin = ORIGIN, headers = {}, host = ORIGIN }: Call = {}): Promise<Response> {
  const init: RequestInit & { duplex?: string } = { method, body, headers: { 'CF-Connecting-IP': '203.0.113.7', ...(cookie && { Cookie: cookie }), ...(origin && { Origin: origin }), ...headers }, duplex: 'half' };
  if (body instanceof Uint8Array && !('Content-Length' in headers)) (init.headers as Record<string, string>)['Content-Length'] = String(body.length);
  return worker.fetch(new Request(host + path, init), env, { waitUntil });
}
const post = (data: object, over: Call = {}) => call('/api/session', { method: 'POST', body: JSON.stringify(data), ...over });
const errorOf = async (response: Response) => [response.status, (await response.json() as { error: string }).error];
async function signIn(claims: object = {}): Promise<string> {
  const response = await post({ idToken: await token(claims) });
  expect(response.status).toBe(200);
  return response.headers.get('Set-Cookie')!.split(';')[0];
}
async function deckFile(title = 'x'): Promise<Uint8Array<ArrayBuffer>> { return new Uint8Array(await (await packDeck(makeDeck({ title }), () => undefined)).arrayBuffer()); }
interface Share { id: string; url: string; title: string; allowCopy: boolean; size: number; hasThumb: boolean; createdAt: number; updatedAt: number }
async function publish(cookie: string, query = '?title=Plan&allowCopy=1', file?: Uint8Array<ArrayBuffer>): Promise<Share> {
  const response = await call(`/api/shares${query}`, { method: 'POST', body: file ?? await deckFile(), cookie });
  expect(response.status).toBe(201);
  return (await response.json() as { share: Share }).share;
}

beforeEach(async () => {
  env = makeEnv();
  jwksFetch.mockImplementation(async () => Response.json({ keys: [{ ...(await crypto.subtle.exportKey('jwk', good.publicKey)), kid: 'k1', use: 'sig', alg: 'RS256' }] }, { headers: { 'Cache-Control': 'public, max-age=3600' } }));
  vi.stubGlobal('fetch', jwksFetch);
  vi.spyOn(console, 'error').mockImplementation(() => {});
  vi.spyOn(console, 'log').mockImplementation(() => {});
});
afterEach(() => { vi.useRealTimers(); vi.restoreAllMocks(); });

describe('sign-in', () => {
  it('sets a hardened cookie, stores only hashes and no email address', async () => {
    const response = await post({ idToken: await token() });
    expect(await response.json()).toEqual({ user: { name: 'คูมีน', picture: 'https://lh3.googleusercontent.com/a/x=s96-c', canShare: true }, clientId: CLIENT });
    const cookie = response.headers.get('Set-Cookie')!;
    expect(cookie).toMatch(/^__Host-ks_session=[A-Za-z0-9_-]{43}; HttpOnly; Secure; SameSite=Lax; Path=\/; Max-Age=3600$/);
    const stored = JSON.stringify(env.DB.rows('SELECT * FROM sessions'));
    expect(stored).not.toContain(cookie.slice(18, 61));
    expect(stored).not.toMatch(/example\.test|1234567890/);
    expect(await (await call('/api/me', { cookie: cookie.split(';')[0] })).json()).toMatchObject({ user: { canShare: true } });
    expect(await (await call('/api/me')).json()).toEqual({ user: null, clientId: CLIENT });
  });

  it('asks the portal with the token, in the form it expects', async () => {
    const idToken = await token();
    await post({ idToken });
    const [url, init] = env.PORTAL.fetch.mock.calls[0];
    expect(url).toBe('https://koomean-proxy.internal/');
    expect(init).toMatchObject({ method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' } });
    expect(Object.fromEntries(new URLSearchParams(init.body as string))).toEqual({ action: 'bootstrap', client: 'portal', idToken });
  });

  it.each([
    ['wrong key', async () => token({}, {}, other.privateKey)],
    ['unknown key id', async () => token({}, { kid: 'nope' })],
    ['another algorithm', async () => token({}, { alg: 'HS256' })],
    ['no signature', async () => `${(await token({}, { alg: 'none' })).split('.').slice(0, 2).join('.')}.`],
    ['another audience', async () => token({ aud: 'x' })],
    ['another party', async () => token({ azp: 'x' })],
    ['a list audience without our party', async () => token({ aud: [CLIENT, 'x'], azp: 'x' })],
    ['another issuer', async () => token({ iss: 'https://evil.test' })],
    ['expired', async () => token({ exp: Math.floor(Date.now() / 1000) - 1 })],
    ['issued in the future', async () => token({ iat: Math.floor(Date.now() / 1000) + 600 })],
    ['text for a time', async () => token({ exp: '9999999999' })],
    ['unverified email', async () => token({ email_verified: false })],
    ['no subject', async () => token({ sub: '' })],
    ['changed claims', async () => { const [h, , s] = (await token()).split('.'); return `${h}.${b64({ sub: '1' })}.${s}`; }],
    ['rubbish', async () => 'a.b.c'],
    ['too long', async () => 'x'.repeat(9000)],
  ])('refuses a token with %s', async (_name, make) => {
    expect(await errorOf(await post({ idToken: await make() }))).toEqual([401, 'invalid-token']);
    expect(env.PORTAL.fetch).not.toHaveBeenCalled();
    expect(env.DB.rows('SELECT * FROM sessions')).toEqual([]);
  });

  it('decides by role, and lets people without one sign in without publishing', async () => {
    const roles: [unknown, boolean][] = [[{ user: { role: 'admin' } }, true], [{ user: { role: 'public|SLIDE' } }, true], [{ user: { role: 'slider, admins' } }, false], [{ requireRegistration: true, user: { role: 'public' } }, false]];
    for (const [reply, canShare] of roles) {
      env.PORTAL.fetch.mockResolvedValueOnce(Response.json(reply));
      const response = await post({ idToken: await token() });
      expect(await response.json()).toMatchObject({ user: { canShare } });
      if (!canShare) expect(await errorOf(await call('/api/shares', { cookie: response.headers.get('Set-Cookie')!.split(';')[0] }))).toEqual([403, 'not-allowed']);
    }
  });

  it('fails closed when the portal gives no clear answer', async () => {
    const answers: (() => Promise<Response>)[] = [async () => { throw new Error('down'); }, async () => new Response('x', { status: 500 }), async () => new Response('<html>'), async () => Response.json({}), async () => Response.json(null)];
    for (const answer of answers) {
      env.PORTAL.fetch.mockImplementationOnce(answer);
      expect(await errorOf(await post({ idToken: await token() }))).toEqual([503, 'portal-unavailable']);
    }
    env.PORTAL.fetch.mockResolvedValueOnce(Response.json({ authError: 'INVALID_TOKEN', user: { role: 'admin' } }));
    expect(await errorOf(await post({ idToken: await token() }))).toEqual([401, 'invalid-token']);
    expect(env.DB.rows('SELECT * FROM sessions')).toEqual([]);
  });

  it('ends sessions on sign-out, on expiry and on a new sign-in', async () => {
    const cookie = await signIn();
    const out = await call('/api/session', { method: 'DELETE', cookie });
    expect(out.status).toBe(204);
    expect(out.headers.get('Set-Cookie')).toMatch(/^__Host-ks_session=; .*Max-Age=0$/);
    expect(await (await call('/api/me', { cookie })).json()).toMatchObject({ user: null });
    const second = await signIn();
    await post({ idToken: await token() }, { cookie: second });
    expect(env.DB.rows('SELECT * FROM sessions')).toHaveLength(1);
    const third = await signIn();
    env.DB.sqlite.exec('UPDATE sessions SET expires_at = 1');
    expect(await (await call('/api/me', { cookie: third })).json()).toMatchObject({ user: null });
  });

  it('needs our own origin, small JSON and patience', async () => {
    for (const origin of [null, 'https://evil.test', 'null', `${ORIGIN}.evil.test`, 'http://localhost:5178']) {
      expect(await errorOf(await post({ idToken: 'x' }, { origin }))).toEqual([403, 'bad-origin']);
    }
    expect(await errorOf(await call('/api/session', { method: 'POST', body: '[1]' }))).toEqual([400, 'bad-request']);
    expect(await errorOf(await call('/api/session', { method: 'POST', body: 'x'.repeat(20_000) }))).toEqual([413, 'too-large']);
    env.RL_SIGNIN.limit.mockResolvedValueOnce({ success: false });
    expect(await errorOf(await post({ idToken: 'x' }))).toEqual([429, 'too-many-requests']);
  });

  it('has a development sign-in that needs both DEV and a local host', async () => {
    const local = { host: 'http://localhost:8788', origin: 'http://localhost:5178' };
    expect(await errorOf(await post({ devUser: 'me' }, local))).toEqual([403, 'bad-origin']);
    expect(await errorOf(await post({ devUser: 'me' }))).toEqual([400, 'bad-request']);
    env = makeEnv({ DEV: '1' });
    expect(await errorOf(await post({ devUser: 'me' }))).toEqual([400, 'bad-request']);
    expect(await errorOf(await post({ devUser: 'me' }, { host: 'https://localhost.evil.test' }))).toEqual([400, 'bad-request']);
    const response = await post({ devUser: 'me' }, local);
    expect(await response.json()).toMatchObject({ user: { name: 'me', canShare: true } });
    expect(response.headers.get('Set-Cookie')).toMatch(/^ks_session=[^;]+; HttpOnly; SameSite=Lax/);
    const made = await call('/api/shares?title=x', { method: 'POST', body: await deckFile(), cookie: response.headers.get('Set-Cookie')!.split(';')[0], ...local });
    expect((await made.json() as { share: Share }).share.url).toMatch(/^http:\/\/localhost:8788\/s\//);
  });
});

describe('shares', () => {
  it('publish, list, change, serve and delete', async () => {
    const cookie = await signIn(), file = await deckFile(), share = await publish(cookie, '?title=%E0%B9%81%E0%B8%9C%E0%B8%99&allowCopy=1', file);
    expect(share).toMatchObject({ url: `${ORIGIN}/s/${share.id}`, title: 'แผน', allowCopy: true, size: file.length, hasThumb: false });
    expect(share.id).toMatch(/^[A-Za-z0-9]{22}$/);
    expect(await (await call('/api/shares', { cookie })).json()).toEqual({ shares: [share], usedBytes: file.length, limitBytes: 20_000_000 });
    expect(env.DB.rows('SELECT * FROM reservations')).toEqual([]);

    expect(await (await call(`/api/public/${share.id}`)).json()).toEqual({ title: 'แผน', allowCopy: true, updatedAt: share.updatedAt, size: file.length, author: 'คูมีน' });
    const got = await call(`/api/public/${share.id}/file`);
    expect(new Uint8Array(await got.arrayBuffer())).toEqual(file);
    expect(Object.fromEntries(got.headers)).toMatchObject({ 'content-type': 'application/octet-stream', 'x-content-type-options': 'nosniff', 'content-disposition': `attachment; filename="slides.kslide"; filename*=UTF-8''${encodeURIComponent('แผน.kslide')}`, 'content-length': String(file.length) });
    expect(got.headers.get('Access-Control-Allow-Origin')).toBeNull();
    const again = await call(`/api/public/${share.id}/file`, { headers: { 'If-None-Match': got.headers.get('ETag')! } });
    expect([again.status, await again.text()]).toEqual([304, '']);

    const jpeg = new Uint8Array([0xff, 0xd8, 0xff, 1, 2, 3]);
    for (let i = 0; i < 2; i++) expect((await call(`/api/shares/${share.id}/thumb`, { method: 'PUT', body: jpeg, cookie })).status).toBe(204);
    const thumb = await call(`/api/public/${share.id}/thumb`);
    expect([thumb.headers.get('Content-Type'), new Uint8Array(await thumb.arrayBuffer())]).toEqual(['image/jpeg', jpeg]);
    expect(env.DECKS.objects.size).toBe(2);

    const closed = await call(`/api/shares/${share.id}?allowCopy=0`, { method: 'PUT', body: file, cookie });
    expect(await closed.json()).toMatchObject({ share: { title: 'แผน', allowCopy: false, hasThumb: true } });
    expect(await (await call(`/api/shares/${share.id}?allowCopy=1`, { method: 'PUT', body: file, cookie })).json()).toMatchObject({ share: { allowCopy: true } });
    // The file and the switch change together or not at all.
    expect((await call(`/api/shares/${share.id}`, { method: 'PATCH', body: '{"allowCopy":false}', cookie })).status).toBe(405);

    expect((await call(`/api/shares/${share.id}`, { method: 'DELETE', cookie })).status).toBe(204);
    expect(env.DECKS.objects.size).toBe(0);
    expect(await errorOf(await call(`/api/public/${share.id}/file`))).toEqual([404, 'not-found']);
  });

  it('swap in an update and drop the old file', async () => {
    const cookie = await signIn(), share = await publish(cookie), next = await deckFile('a longer title');
    const response = await call(`/api/shares/${share.id}?title=New`, { method: 'PUT', body: next, cookie });
    expect(await response.json()).toMatchObject({ share: { id: share.id, title: 'New', size: next.length, allowCopy: true } });
    expect(env.DECKS.objects.size).toBe(1);
    expect(new Uint8Array(await (await call(`/api/public/${share.id}/file`)).arrayBuffer())).toEqual(next);
    await call(`/api/shares/${share.id}`, { method: 'PUT', body: next, cookie });
    expect(await (await call(`/api/public/${share.id}`)).json()).toMatchObject({ title: 'New' });
  });

  it('keep the live link working when an update fails, and leave nothing behind', async () => {
    const cookie = await signIn(), file = await deckFile(), share = await publish(cookie, '', file), url = `/api/shares/${share.id}`;
    const whole = async () => {
      expect(new Uint8Array(await (await call(`/api/public/${share.id}/file`)).arrayBuffer())).toEqual(file);
      expect([env.DECKS.objects.size, env.DB.rows('SELECT * FROM reservations').length]).toEqual([1, 0]);
    };
    env.DECKS.failPut = true;
    expect(await errorOf(await call(url, { method: 'PUT', body: file, cookie }))).toEqual([502, 'upload-failed']);
    env.DECKS.failPut = false;
    await whole();
    expect(await errorOf(await call(url, { method: 'PUT', body: new TextEncoder().encode('PK'.repeat(200)), cookie }))).toEqual([400, 'not-a-deck']);
    await whole();
    expect(await errorOf(await call(url, { method: 'PUT', body: file, cookie, headers: { 'Content-Length': String(file.length + 5) } }))).toEqual([502, 'upload-failed']);
    await whole();
    expect(await errorOf(await call(url, { method: 'PUT', body: file, cookie, headers: { 'Content-Length': String(file.length - 5) } }))).toEqual([502, 'upload-failed']);
    await whole();
  });

  it('keep the new file when only the answer of the commit got lost', async () => {
    const cookie = await signIn(), share = await publish(cookie), next = await deckFile('next');
    env.DB.loseNextBatch = true;
    expect(await errorOf(await call(`/api/shares/${share.id}`, { method: 'PUT', body: next, cookie }))).toEqual([500, 'server-error']);
    expect(new Uint8Array(await (await call(`/api/public/${share.id}/file`)).arrayBuffer())).toEqual(next);
  });

  it('serve the new file when an update lands during a download', async () => {
    const cookie = await signIn(), share = await publish(cookie), next = await deckFile('swapped');
    env.DECKS.beforeGet = () => {
      env.DECKS.beforeGet = undefined;
      const [old] = env.DECKS.objects.keys();
      env.DECKS.objects.set('new', { ...env.DECKS.objects.get(old)!, bytes: next });
      env.DECKS.objects.delete(old);
      env.DB.sqlite.exec("UPDATE shares SET file_key = 'new'");
    };
    expect(new Uint8Array(await (await call(`/api/public/${share.id}/file`)).arrayBuffer())).toEqual(next);
  });

  it('refuse uploads over the limits', async () => {
    const cookie = await signIn(), file = await deckFile(), to = (over: Call) => call('/api/shares', { method: 'POST', body: file, cookie, ...over });
    expect(await errorOf(await to({ headers: { 'Content-Length': '5000001' } }))).toEqual([413, 'too-large']);
    expect(await errorOf(await call('/api/shares', { method: 'POST', cookie, body: new Blob([file]).stream() }))).toEqual([411, 'length-required']);
    env.MAX_TOTAL_BYTES = file.length * 2 - 1;
    const both = await Promise.all([to({}), to({})]);
    expect(both.map(r => r.status).sort()).toEqual([201, 507]);
    expect(await errorOf(both.find(r => r.status === 507)!)).toEqual([507, 'storage-full']);
    const [{ id }] = env.DB.rows('SELECT id FROM shares') as { id: string }[];
    expect(await errorOf(await call(`/api/shares/${id}/thumb`, { method: 'PUT', cookie, body: new Uint8Array(file.length).fill(0xff).with(1, 0xd8) }))).toEqual([507, 'storage-full']);
    expect(await errorOf(await call(`/api/shares/${id}/thumb`, { method: 'PUT', cookie, body: new Uint8Array(512 * 1024 + 1) }))).toEqual([413, 'too-large']);
    expect(await errorOf(await call(`/api/shares/${id}/thumb`, { method: 'PUT', cookie, body: new TextEncoder().encode('<svg/>') }))).toEqual([400, 'not-a-jpeg']);
    expect(env.DECKS.objects.size).toBe(1);
  });

  it('are out of reach for everyone else', async () => {
    const mine = await signIn(), share = await publish(mine), stranger = await signIn({ sub: '99' }), url = `/api/shares/${share.id}`, file = await deckFile();
    const tries: [string, Call][] = [[url, { method: 'PUT', body: file }], [`${url}?allowCopy=1`, { method: 'PUT', body: file }], [url, { method: 'DELETE' }], [`${url}/thumb`, { method: 'PUT', body: new Uint8Array([0xff, 0xd8, 0xff, 0]) }]];
    for (const [path, options] of tries) {
      expect(await errorOf(await call(path, { ...options, cookie: stranger }))).toEqual([404, 'not-found']);
      expect(await errorOf(await call(path, options))).toEqual([401, 'sign-in-required']);
      expect(await errorOf(await call(path, { ...options, cookie: mine, origin: 'https://evil.test' }))).toEqual([403, 'bad-origin']);
      expect(await errorOf(await call(path, { ...options, cookie: mine, origin: null }))).toEqual([403, 'bad-origin']);
    }
    expect(await (await call('/api/shares', { cookie: stranger })).json()).toMatchObject({ shares: [] });
    expect((await call(`/api/public/${share.id}/file`)).status).toBe(200);
    expect(env.DECKS.objects.size).toBe(1);
  });

  it('are slowed down when too many requests come in', async () => {
    const cookie = await signIn(), share = await publish(cookie);
    env.RL_PUBLIC.limit.mockResolvedValue({ success: false });
    for (const path of [`/api/public/${share.id}`, `/api/public/${share.id}/file`, `/s/${share.id}`]) expect((await call(path)).status).toBe(429);
    env.RL_WRITE.limit.mockResolvedValue({ success: false });
    expect((await call(`/api/shares/${share.id}`, { method: 'DELETE', cookie })).status).toBe(429);
  });
});

describe('pages and routes', () => {
  it('put the title and picture into the shared page, escaped', async () => {
    const cookie = await signIn({ name: 'A "B" <i>' }), share = await publish(cookie, `?title=${encodeURIComponent('</title><script>x</script> "&\'')}`);
    await call(`/api/shares/${share.id}/thumb`, { method: 'PUT', body: new Uint8Array([0xff, 0xd8, 0xff, 1]), cookie });
    const page = await call(`/s/${share.id}`, { headers: { 'If-None-Match': '"i"' } }), html = await page.text();
    expect(page.status).toBe(200);
    expect(html).not.toMatch(/<script>|<i>|content="app"/);
    expect(html).toContain('<title>&lt;/title&gt;&lt;script&gt;');
    expect(html).toContain('content="&lt;/title&gt;&lt;script&gt;x&lt;/script&gt; &quot;&amp;&#39;"');
    expect(html).toMatch(new RegExp(`<meta property="og:image" content="${ORIGIN}/api/public/${share.id}/thumb\\?v=\\d+">`));
    expect(html).toContain('<meta name="robots" content="noindex, nofollow">');
    expect(html).toContain('summary_large_image');
    expect(page.headers.get('X-Robots-Tag')).toBe('noindex, nofollow');
    expect(page.headers.get('ETag')).toBeNull();
    for (const [name, value] of Object.entries(http.PAGE_HEADERS)) expect(page.headers.get(name)).toBe(value);
    const [asked] = env.ASSETS.fetch.mock.calls[0];
    expect([new URL(asked.url).pathname, asked.headers.get('If-None-Match')]).toEqual(['/', null]);
  });

  it('serve the app with 404 for unknown links', async () => {
    for (const path of [`/s/${'A'.repeat(22)}`, '/s/x', '/s/', "/s/'%20OR%201=1"]) {
      const page = await call(path);
      expect([page.status, (await page.text()).includes('id="root"')], path).toEqual([404, true]);
    }
  });

  it('never answer for a missing script with a page', async () => {
    for (const path of ['/assets/HomePage-abc123.js', '/fonts/none.woff2']) {
      const response = await call(path);
      expect([await errorOf(response), response.headers.get('Cache-Control')], path).toEqual([[404, 'not-found'], 'no-store']);
    }
    expect(env.ASSETS.fetch).not.toHaveBeenCalled();
    expect((await call('/old-worker.js')).status).toBe(404);
  });

  it('give the app for the addresses inside it', async () => {
    for (const path of ['/edit/abc', '/play/abc?from=2', '/console/abc', '/nothing-here']) {
      const page = await call(path, { headers: { 'If-None-Match': '"old"' } });
      expect([page.status, (await page.text()).includes('id="root"')], path).toEqual([200, true]);
      for (const [name, value] of Object.entries(http.PAGE_HEADERS)) expect(page.headers.get(name)).toBe(value);
    }
    const asked = env.ASSETS.fetch.mock.calls.map(([request]) => [new URL(request.url).pathname, request.headers.get('If-None-Match')]);
    expect(asked).toEqual(Array(4).fill(['/', '"old"']));
    // Only then does a missing file reach the worker at all.
    expect(readFileSync(new URL('../wrangler.jsonc', import.meta.url), 'utf8')).toContain('"not_found_handling": "none"');
  });

  it('show the app instead of bare data when a link is opened too often', async () => {
    env.RL_PUBLIC.limit.mockResolvedValue({ success: false });
    const page = await call(`/s/${'A'.repeat(22)}`);
    expect([page.status, page.headers.get('Cache-Control'), page.headers.get('Retry-After'), (await page.text()).includes('id="root"')]).toEqual([429, 'no-store', '60', true]);
    for (const [name, value] of Object.entries(http.PAGE_HEADERS)) expect(page.headers.get(name)).toBe(value);
  });

  it('answer unknown routes and methods', async () => {
    expect(await errorOf(await call('/api/nope'))).toEqual([404, 'not-found']);
    expect(await errorOf(await call('/api/public/short'))).toEqual([404, 'not-found']);
    const wrong = await call('/api/me', { method: 'POST', body: '{}' });
    expect([wrong.status, wrong.headers.get('Allow')]).toEqual([405, 'GET']);
    expect((await call('/s/x', { method: 'POST' })).status).toBe(405);
    const head = await call('/api/me', { method: 'HEAD' });
    expect([head.status, await head.text()]).toEqual([200, '']);
  });

  it('say little when something breaks', async () => {
    env.DB.prepare = () => { throw new Error('secret detail'); };
    expect(await errorOf(await call(`/api/public/${'A'.repeat(22)}`))).toEqual([500, 'server-error']);
  });

  it('send the same headers as the static files get', () => {
    const block = readFileSync(new URL('../public/_headers', import.meta.url), 'utf8').split(/^\/\*$/m)[1].split(/^\//m)[0];
    const fixed = Object.fromEntries([...block.matchAll(/^ {2}([\w-]+): (.+)$/gm)].map(m => [m[1], m[2]]));
    expect(fixed).toEqual(http.PAGE_HEADERS);
    const csp = http.PAGE_HEADERS['Content-Security-Policy'];
    expect(csp).toContain("frame-ancestors 'none'");
    expect(/script-src [^;]*'unsafe-(inline|eval)'/.test(csp)).toBe(false);
  });
});

describe('daily clean-up', () => {
  it('removes old sessions, stale reservations and orphaned files only', async () => {
    const cookie = await signIn(), share = await publish(cookie), now = Date.now();
    await call(`/api/shares/${share.id}/thumb`, { method: 'PUT', body: new Uint8Array([0xff, 0xd8, 0xff, 1]), cookie });
    const old = new Date(now - 2 * DAY), blob = { bytes: new Uint8Array(1), etag: 'x' };
    for (const o of env.DECKS.objects.values()) o.uploaded = old;
    env.DECKS.objects.set('decks/a/orphan', { ...blob, uploaded: old });
    env.DECKS.objects.set('decks/z/orphan', { ...blob, uploaded: old });
    env.DECKS.objects.set('decks/b/running', { ...blob, uploaded: new Date(now) });
    env.DB.sqlite.exec(`INSERT INTO reservations VALUES ('dead', 10, ${now - DAY}), ('running', 20, ${now})`);
    env.DB.sqlite.exec(`INSERT INTO sessions VALUES ('h', 'o', '', '', 1, 0, ${now - 1})`);
    await worker.scheduled({}, env);
    expect([...env.DECKS.objects.keys()].filter(k => !k.includes(share.id))).toEqual(['decks/b/running']);
    expect(env.DECKS.objects.size).toBe(3);
    expect(env.DB.rows('SELECT file_key FROM reservations')).toEqual([{ file_key: 'running' }]);
    expect(env.DB.rows('SELECT * FROM sessions')).toHaveLength(1);
  });
});

describe('Google keys', () => {
  it('are fetched once, and again for a new key id or after max-age', async () => {
    vi.useFakeTimers({ toFake: ['Date'], now: Date.now() + 10 * DAY });
    jwksFetch.mockClear();
    await signIn();
    await signIn();
    expect(jwksFetch).toHaveBeenCalledTimes(1);
    expect(jwksFetch.mock.calls[0][0]).toBe('https://www.googleapis.com/oauth2/v3/certs');
    await post({ idToken: await token({}, { kid: 'new' }) });
    expect(jwksFetch).toHaveBeenCalledTimes(1);   // asked a moment ago
    vi.setSystemTime(Date.now() + 60_000);
    await post({ idToken: await token({}, { kid: 'new' }) });
    expect(jwksFetch).toHaveBeenCalledTimes(2);
    vi.setSystemTime(Date.now() + 3_700_000);
    jwksFetch.mockResolvedValueOnce(new Response('', { status: 500 }));
    expect(await errorOf(await post({ idToken: await token() }))).toEqual([503, 'google-unavailable']);
    await signIn();
  });
});
