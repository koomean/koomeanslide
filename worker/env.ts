export interface Env {
  ASSETS: Fetcher;
  DB: D1Database;
  DECKS: R2Bucket;
  PORTAL: Fetcher;
  RL_PUBLIC: RateLimit;
  RL_SIGNIN: RateLimit;
  RL_WRITE: RateLimit;
  GOOGLE_CLIENT_ID: string;
  /** comma separated roles that may publish */
  SHARE_ROLES: string;
  MAX_DECK_BYTES: number;
  MAX_TOTAL_BYTES: number;
  PUBLIC_ORIGIN: string;
  /** '1' in .dev.vars only */
  DEV?: string;
}

const LOCAL_HOSTS = new Set(['localhost', '127.0.0.1']);

/** Two separate conditions, so that a stray DEV variable on the deployed worker changes nothing. */
export const isDev = (env: Env, request: Request): boolean => env.DEV === '1' && LOCAL_HOSTS.has(new URL(request.url).hostname);

export const isLocalOrigin = (origin: string): boolean => {
  try { const url = new URL(origin); return url.origin === origin && LOCAL_HOSTS.has(url.hostname); } catch { return false; }
};

/** Where links point: the public address, or the local server while developing. */
export const siteOrigin = (env: Env, request: Request): string => (isDev(env, request) ? new URL(request.url).origin : env.PUBLIC_ORIGIN);
