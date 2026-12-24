import type { Env } from './env';
import { HttpError } from './http';

interface PortalReply { user?: { role?: unknown }; requireRegistration?: boolean; authError?: unknown }

const roles = (text: string): string[] => text.toLowerCase().split(/[,;|]/).map(r => r.trim()).filter(Boolean);

/**
 * Asks the koomean.com portal which roles the person has. Sign-in fails when it gives no clear answer, so an outage
 * can never grant anything.
 */
export async function mayShare(idToken: string, env: Env): Promise<boolean> {
  let reply: PortalReply;
  try {
    const response = await env.PORTAL.fetch('https://koomean-proxy.internal/', {
      method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({ action: 'bootstrap', client: 'portal', idToken }).toString(), signal: AbortSignal.timeout(8000),
    });
    if (!response.ok) throw new Error(`status ${response.status}`);
    reply = await response.json<PortalReply>();
    if (typeof reply !== 'object' || reply === null) throw new Error('no object');
  } catch (e) {
    console.error('portal', e instanceof Error ? e.message : 'failed');
    throw new HttpError(503, 'portal-unavailable');
  }
  if (reply.authError) throw new HttpError(401, 'invalid-token');
  if (reply.requireRegistration) return false;
  if (typeof reply.user?.role !== 'string') throw new HttpError(503, 'portal-unavailable');
  const allowed = new Set(roles(env.SHARE_ROLES));
  return roles(reply.user.role).some(role => allowed.has(role));
}
