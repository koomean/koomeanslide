import { base64Url, sha256 } from './crypto';
import { isDev, type Env } from './env';
import { verifyIdToken } from './google';
import { checkOrigin, cleanText, clientIp, empty, HttpError, json, limit, readJson } from './http';
import { mayShare } from './portal';

/**
 * In seconds. The portal is only asked for the person's role while they sign in, so this is also the longest time someone
 * can go on publishing after the role was taken away.
 */
const SESSION = 3600;

export interface Session { owner: string; name: string; picture: string; canShare: boolean }

/** The __Host- prefix and Secure do not work over http, so local development uses another name. */
const cookieName = (env: Env, request: Request): string => (isDev(env, request) ? 'ks_session' : '__Host-ks_session');

function cookie(env: Env, request: Request, value: string, maxAge: number): string {
  return `${cookieName(env, request)}=${value}; HttpOnly; ${isDev(env, request) ? '' : 'Secure; '}SameSite=Lax; Path=/; Max-Age=${maxAge}`;
}

/** Only a hash of the cookie is stored, so a leaked database opens no sessions. */
async function sessionHash(env: Env, request: Request): Promise<string | undefined> {
  const name = cookieName(env, request);
  for (const pair of (request.headers.get('Cookie') ?? '').split(';')) {
    const at = pair.indexOf('=');
    if (at < 0 || pair.slice(0, at).trim() !== name) continue;
    const token = pair.slice(at + 1).trim();
    return /^[A-Za-z0-9_-]{43}$/.test(token) ? sha256(token) : undefined;
  }
  return undefined;
}

export async function getSession(request: Request, env: Env): Promise<Session | null> {
  const hash = await sessionHash(env, request);
  if (!hash) return null;
  const row = await env.DB.prepare('SELECT owner, name, picture, can_share FROM sessions WHERE id_hash = ? AND expires_at > ?')
    .bind(hash, Date.now()).first<{ owner: string; name: string; picture: string; can_share: number }>();
  return row && { owner: row.owner, name: row.name, picture: row.picture, canShare: row.can_share === 1 };
}

/** The signed-in person, who must be allowed to publish. */
export async function requireSharer(request: Request, env: Env): Promise<Session> {
  const session = await getSession(request, env);
  if (!session) throw new HttpError(401, 'sign-in-required');
  if (!session.canShare) throw new HttpError(403, 'not-allowed');
  return session;
}

const describe = (session: Session | null, env: Env) => ({
  user: session && { name: session.name, picture: session.picture, canShare: session.canShare }, clientId: env.GOOGLE_CLIENT_ID,
});

export const me = async (request: Request, env: Env): Promise<Response> => json(describe(await getSession(request, env), env));

async function identify(body: Record<string, unknown>, request: Request, env: Env): Promise<Session> {
  if (typeof body.devUser === 'string' && isDev(env, request)) {
    const name = cleanText(body.devUser, 50) || 'dev';
    return { owner: await sha256(`dev:${name}`), name, picture: '', canShare: true };
  }
  if (typeof body.idToken !== 'string' || !body.idToken) throw new HttpError(400, 'bad-request');
  const user = await verifyIdToken(body.idToken, env), canShare = await mayShare(body.idToken, env);
  const picture = /^https:\/\/lh3\.googleusercontent\.com\/[\w./=~-]{1,500}$/.test(user.picture) ? user.picture : '';
  return { owner: await sha256(`google:${user.sub}`), name: cleanText(user.name, 50), picture, canShare };
}

export async function signIn(request: Request, env: Env): Promise<Response> {
  checkOrigin(request, env);
  await limit(env.RL_SIGNIN, clientIp(request));
  const session = await identify(await readJson(request), request, env);
  const token = base64Url(crypto.getRandomValues(new Uint8Array(32))), now = Date.now(), previous = await sessionHash(env, request);
  await env.DB.batch([
    env.DB.prepare('INSERT INTO sessions (id_hash, owner, name, picture, can_share, created_at, expires_at) VALUES (?, ?, ?, ?, ?, ?, ?)')
      .bind(await sha256(token), session.owner, session.name, session.picture, session.canShare ? 1 : 0, now, now + SESSION * 1000),
    ...(previous ? [env.DB.prepare('DELETE FROM sessions WHERE id_hash = ?').bind(previous)] : []),
  ]);
  return json(describe(session, env), 200, { 'Set-Cookie': cookie(env, request, token, SESSION) });
}

export async function signOut(request: Request, env: Env): Promise<Response> {
  checkOrigin(request, env);
  const hash = await sessionHash(env, request);
  if (hash) await env.DB.prepare('DELETE FROM sessions WHERE id_hash = ?').bind(hash).run();
  return empty({ 'Set-Cookie': cookie(env, request, '', 0) });
}
