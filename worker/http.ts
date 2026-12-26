import { isDev, isLocalOrigin, type Env } from './env';

/** Becomes the reply `{ "error": code }`. */
export class HttpError extends Error {
  readonly status: number;
  readonly code: string;
  constructor(status: number, code: string) { super(code); this.status = status; this.code = code; }
}

export const notFound = (): HttpError => new HttpError(404, 'not-found');

/** The same values are in public/_headers for the files that are served without the worker. A test keeps them equal. */
export const PAGE_HEADERS: Record<string, string> = {
  'Content-Security-Policy': [
    "default-src 'self'",
    "script-src 'self' 'wasm-unsafe-eval' https://accounts.google.com/gsi/client",
    "style-src 'self' 'unsafe-inline' https://accounts.google.com/gsi/style",
    "img-src 'self' blob: data: https://lh3.googleusercontent.com",
    "font-src 'self' blob: data:",
    "media-src 'self' blob: data:",
    "connect-src 'self' blob: data: https://accounts.google.com/gsi/ https://commons.wikimedia.org https://upload.wikimedia.org https://thumb.wikimedia.org",
    "worker-src 'self' blob:",
    'frame-src https://accounts.google.com/gsi/',
    "manifest-src 'self'",
    "form-action 'self'",
    "frame-ancestors 'none'",
    "base-uri 'none'",
    "object-src 'none'",
  ].join('; '),
  'Referrer-Policy': 'strict-origin-when-cross-origin',
  'Cross-Origin-Opener-Policy': 'same-origin-allow-popups',
  'Permissions-Policy': 'fullscreen=(self), window-management=(self), camera=(), microphone=(), geolocation=(), payment=(), usb=()',
  'X-Content-Type-Options': 'nosniff',
};

const API_HEADERS: Record<string, string> = {
  'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'no-referrer',
  'Content-Security-Policy': "default-src 'none'; frame-ancestors 'none'", 'X-Robots-Tag': 'noindex',
};

export const json = (data: unknown, status = 200, headers: Record<string, string> = {}): Response =>
  new Response(JSON.stringify(data), { status, headers: { ...API_HEADERS, 'Content-Type': 'application/json; charset=utf-8', ...headers } });

export const empty = (headers: Record<string, string> = {}): Response => new Response(null, { status: 204, headers: { ...API_HEADERS, ...headers } });

/** Changes are accepted only from the app's own pages. */
export function checkOrigin(request: Request, env: Env): void {
  const origin = request.headers.get('Origin');
  if (origin !== null && (origin === env.PUBLIC_ORIGIN || (isDev(env, request) && isLocalOrigin(origin)))) return;
  throw new HttpError(403, 'bad-origin');
}

export async function limit(limiter: RateLimit, key: string): Promise<void> {
  if (!(await limiter.limit({ key })).success) throw new HttpError(429, 'too-many-requests');
}

export const clientIp = (request: Request): string => request.headers.get('CF-Connecting-IP') ?? 'unknown';

/** Reads a small body, and stops as soon as it is larger than `max` whatever Content-Length says. */
export async function readBody(request: Request, max: number): Promise<Uint8Array<ArrayBuffer>> {
  if (Number(request.headers.get('Content-Length') ?? 0) > max) throw new HttpError(413, 'too-large');
  const chunks: Uint8Array[] = [];
  let size = 0;
  if (request.body) {
    const reader = (request.body as ReadableStream<Uint8Array>).getReader();
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.length;
      if (size > max) { await reader.cancel(); throw new HttpError(413, 'too-large'); }
      chunks.push(value);
    }
  }
  const out = new Uint8Array(size);
  let at = 0;
  for (const chunk of chunks) { out.set(chunk, at); at += chunk.length; }
  return out;
}

export async function readJson(request: Request): Promise<Record<string, unknown>> {
  const body = await readBody(request, 16 * 1024);
  let data: unknown;
  try { data = JSON.parse(new TextDecoder().decode(body)); } catch { /* reported below */ }
  if (typeof data !== 'object' || data === null || Array.isArray(data)) throw new HttpError(400, 'bad-request');
  return data as Record<string, unknown>;
}

const graphemes = new Intl.Segmenter(undefined, { granularity: 'grapheme' });

/** One line of text for display: no control characters, cut between whole characters so Thai stays intact. */
export function cleanText(value: unknown, max: number): string {
  if (typeof value !== 'string') return '';
  const text = value.slice(0, max * 4).replace(/[\u0000-\u001f\u007f\u2028\u2029]+/g, ' ').replace(/[\ud800-\udfff]/gu, '\ufffd').trim();
  return text.length <= max ? text : text.slice(0, graphemes.segment(text).containing(max)?.index ?? max).trim();
}
