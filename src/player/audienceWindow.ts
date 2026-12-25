import { uid } from '../model/factory';
import type { Id } from '../model/types';

/** The parts of the Window Management API that are used; TypeScript does not know it yet. */
interface ScreenArea { availLeft: number; availTop: number; availWidth: number; availHeight: number }
interface ScreenDetails extends EventTarget { screens: ScreenArea[]; currentScreen: ScreenArea }
type ScreenWindow = Window & { getScreenDetails?(): Promise<ScreenDetails> };

const key = (deckId: Id): string => `ks-show-session-${deckId}`;
/** One id per tab that presents, kept over a reload so the audience window stays connected. */
export function showSession(deckId: Id): string {
  let id = sessionStorage.getItem(key(deckId));
  if (!id) sessionStorage.setItem(key(deckId), id = uid(12));
  return id;
}
/** Makes this tab one more console of a show that runs in another. */
export function joinSession(deckId: Id, id: string): string { sessionStorage.setItem(key(deckId), id); return id; }

/* ----------------------------------------------------------------- status */

/** What became of the audience window. 'open' is only said once its page has answered. */
export type AudienceStatus = 'closed' | 'opening' | 'blocked' | 'open';
let status: AudienceStatus = 'closed';
let audience: Window | null = null;
const listeners = new Set<() => void>();

export const audienceStatus = (): AudienceStatus => status;
export const onAudienceStatus = (cb: () => void): (() => void) => { listeners.add(cb); return () => { listeners.delete(cb); }; };
export function setAudienceStatus(next: AudienceStatus): void {
  if (next === status) return;
  status = next;
  for (const cb of [...listeners]) cb();
}
/** The window, when this page still holds on to it. After a reload it is found again by name. */
export const audienceWindow = (): Window | null => (audience && !audience.closed ? audience : null);

/** True when this page opened the window and someone has closed it since. */
export const audienceGone = (): boolean => !!audience?.closed;

/* ---------------------------------------------------------------- screens */

/** True or false when the browser says whether a second display is connected, undefined when it does not. */
const hasSecondScreen = (): boolean | undefined => (screen as Screen & { isExtended?: boolean }).isExtended;
export const canPlaceWindows = (): boolean => typeof (window as ScreenWindow).getScreenDetails === 'function' && hasSecondScreen() !== false;

/** Whether starting the console opens the audience window by itself. On one screen it would only cover the console. */
export function opensAudience(): boolean {
  return hasSecondScreen() ?? !matchMedia('(pointer: coarse)').matches;
}

async function otherScreen(ask: boolean): Promise<ScreenArea | null> {
  try {
    if (!ask) {
      // Asking takes time, and the window has to open while the click still counts. So only use a permission that is there.
      const { state } = await navigator.permissions.query({ name: 'window-management' as PermissionName });
      if (state !== 'granted') return null;
    }
    const { screens, currentScreen } = await (window as ScreenWindow).getScreenDetails!();
    return screens.find(s => s !== currentScreen) ?? null;
  } catch { return null; }
}

/* ----------------------------------------------------------------- window */

const windowName = (deckId: Id): string => `ks-audience-${showSession(deckId)}`;

/**
 * Opens the window for the big screen, on the other display when the browser lets us choose one. Call it from a click.
 * The window has a name, and a named window exists only once, so there is never a second one.
 */
export async function openAudience(deckId: Id, slide = 0): Promise<void> {
  const open = audienceWindow();
  if (open && status !== 'closed') { open.focus(); return; }
  if (status === 'open') { audience = window.open('', windowName(deckId)); audience?.focus(); return; }
  // No waiting unless there is something to wait for: Safari forgets the click at the first pause.
  const area = canPlaceWindows() ? await otherScreen(false) : null;
  const width = Math.min(1120, screen.availWidth - 120), height = Math.min(660, screen.availHeight - 160);
  const place = area
    ? `left=${area.availLeft},top=${area.availTop},width=${area.availWidth},height=${area.availHeight},fullscreen`
    : `left=${Math.max(0, screen.availWidth - width - 40)},top=${Math.max(0, screen.availHeight - height - 40)},width=${width},height=${height}`;
  const url = `/play/${deckId}?follow=1&session=${showSession(deckId)}${slide > 0 ? `&slide=${slide + 1}` : ''}`;
  audience = window.open(url, windowName(deckId), `popup,${place}`);
  setAudienceStatus(audience ? 'opening' : 'blocked');
}

/** Moves the audience window to the other display. Asks for permission the first time. */
export async function moveAudience(): Promise<boolean> {
  const area = await otherScreen(true), target = audienceWindow();
  if (!target || !area) return false;
  try {
    target.moveTo(area.availLeft, area.availTop);
    target.resizeTo(area.availWidth, area.availHeight);
    target.focus();
    return true;
  } catch { return false; }
}

const ASK_FULLSCREEN = 'ks-fill-screen';
/**
 * Lets the audience window fill its screen on the strength of a click made here. Chrome and Edge can hand a click on to
 * another window; elsewhere someone has to click in that window.
 */
export function fillAudienceScreen(): void {
  try {
    audienceWindow()?.postMessage(ASK_FULLSCREEN, { targetOrigin: location.origin, delegate: 'fullscreen' } as WindowPostMessageOptions);
  } catch { /* the window has gone, or the click is too long ago */ }
}
/** In the audience window: calls back when the presenter asked it to fill the screen. */
export function onFillScreen(cb: () => void): () => void {
  const listen = (e: MessageEvent) => { if (e.origin === location.origin && e.data === ASK_FULLSCREEN) cb(); };
  window.addEventListener('message', listen);
  return () => window.removeEventListener('message', listen);
}

export function closeAudience(): void {
  audienceWindow()?.close();
  audience = null;
  setAudienceStatus('closed');
}
