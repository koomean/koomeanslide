import { fromBase64Url } from './crypto';
import type { Env } from './env';
import { HttpError } from './http';

const JWKS_URL = 'https://www.googleapis.com/oauth2/v3/certs';
const ISSUERS = new Set(['accounts.google.com', 'https://accounts.google.com']);
/** Google rotates keys every few days; an unknown key id asks again, but not more often than this. */
const REFRESH_GAP = 30_000;

interface Jwk { kid?: string; kty?: string; alg?: string; use?: string; n?: string; e?: string }

let cache: { keys: Map<string, CryptoKey>; expires: number; fetched: number } | undefined;

async function fetchKeys(): Promise<Map<string, CryptoKey>> {
  let list: Jwk[], maxAge: number;
  try {
    const response = await fetch(JWKS_URL, { signal: AbortSignal.timeout(5000), cf: { cacheTtl: 3600, cacheEverything: true } });
    if (!response.ok) throw new Error(`status ${response.status}`);
    list = (await response.json<{ keys: Jwk[] }>()).keys;
    maxAge = Number(/max-age=(\d+)/.exec(response.headers.get('Cache-Control') ?? '')?.[1] ?? 3600);
    if (!Array.isArray(list)) throw new Error('no keys');
  } catch { throw new HttpError(503, 'google-unavailable'); }
  const keys = new Map<string, CryptoKey>();
  for (const { kid, kty, alg, use, n, e } of list.slice(0, 16)) {
    if (!kid || kty !== 'RSA' || !n || !e || (alg !== undefined && alg !== 'RS256') || (use !== undefined && use !== 'sig')) continue;
    keys.set(kid, await crypto.subtle.importKey('jwk', { kty, n, e, alg: 'RS256', ext: true }, { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' }, false, ['verify']));
  }
  const now = Date.now();
  cache = { keys, fetched: now, expires: now + Math.min(Math.max(maxAge, 60), 86_400) * 1000 };
  return keys;
}

async function keyFor(kid: string): Promise<CryptoKey | undefined> {
  const now = Date.now();
  if (!cache || cache.expires <= now) return (await fetchKeys()).get(kid);
  return cache.keys.get(kid) ?? (now - cache.fetched > REFRESH_GAP ? (await fetchKeys()).get(kid) : undefined);
}

const part = (text: string): Record<string, unknown> => {
  const value: unknown = JSON.parse(new TextDecoder().decode(fromBase64Url(text)));
  if (typeof value !== 'object' || value === null) throw new Error('not an object');
  return value as Record<string, unknown>;
};

export interface GoogleUser { sub: string; name: string; picture: string }

/** Checks a Google ID token completely. Throws 401 invalid-token, or 503 when Google's keys cannot be fetched. */
export async function verifyIdToken(token: string, env: Env): Promise<GoogleUser> {
  const invalid = () => new HttpError(401, 'invalid-token');
  const pieces = token.split('.');
  if (token.length > 8192 || pieces.length !== 3) throw invalid();
  let header: Record<string, unknown>, claims: Record<string, unknown>, signature: Uint8Array<ArrayBuffer>;
  try { header = part(pieces[0]); claims = part(pieces[1]); signature = fromBase64Url(pieces[2]); } catch { throw invalid(); }
  if (header.alg !== 'RS256' || typeof header.kid !== 'string') throw invalid();

  const key = await keyFor(header.kid);
  if (!key || !(await crypto.subtle.verify('RSASSA-PKCS1-v1_5', key, signature, new TextEncoder().encode(`${pieces[0]}.${pieces[1]}`)))) throw invalid();

  const now = Date.now() / 1000, { iss, aud, azp, exp, iat, nbf, sub } = claims, client = env.GOOGLE_CLIENT_ID;
  const audienceOk = Array.isArray(aud) ? aud.includes(client) && azp === client : aud === client && (azp === undefined || azp === client);
  const timeOk = typeof exp === 'number' && exp > now && typeof iat === 'number' && iat <= now + 60 && (nbf === undefined || (typeof nbf === 'number' && nbf <= now + 60));
  if (typeof iss !== 'string' || !ISSUERS.has(iss) || !audienceOk || !timeOk || typeof sub !== 'string' || !sub || claims.email_verified !== true) throw invalid();
  return { sub, name: typeof claims.name === 'string' ? claims.name : '', picture: typeof claims.picture === 'string' ? claims.picture : '' };
}
