/** Turns what someone types into a link the deck accepts. null when it is not a web or mail address. */
export function normaliseUrl(input: string): string | null {
  const text = input.trim();
  if (!text || /[\s\u0000-\u001f]/.test(text)) return null;
  if (/^[^\s@/:]+@[^\s@/:]+\.[^\s@/:]+$/.test(text)) return `mailto:${text}`;
  const scheme = /^([a-z][a-z0-9+.-]*):/i.exec(text)?.[1].toLowerCase();
  // "localhost:3000" and "example.com:8080" look like a scheme but are a host with a port.
  const known = scheme && !/^[^/]+:\d+(\/|$)/.test(text);
  if (known && !['http', 'https', 'mailto'].includes(scheme)) return null;
  if (scheme === 'mailto') return /^mailto:[^\s@]+@[^\s@]+$/i.test(text) ? text : null;
  try {
    const url = new URL(known ? text : `https://${text.replace(/^\/+/, '')}`);
    if (url.protocol !== 'http:' && url.protocol !== 'https:') return null;
    if (!url.hostname || (!url.hostname.includes('.') && url.hostname !== 'localhost')) return null;
    return url.href.length <= 2048 ? url.href : null;
  } catch { return null; }
}
