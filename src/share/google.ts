export type GoogleErrorCode =
  /** the script did not load: offline, a content blocker, or a strict browser */
  | 'blocked'
  /** this address is not on the list of the Google client id */
  | 'origin'
  /** the caller gave up, for example by closing the dialog */
  | 'closed';

export class GoogleError extends Error {
  readonly code: GoogleErrorCode;
  constructor(code: GoogleErrorCode) { super(`google: ${code}`); this.name = 'GoogleError'; this.code = code; }
}

interface ButtonOptions { type: 'standard'; theme: 'outline' | 'filled_blue' | 'filled_black'; size: 'large'; text: 'signin_with'; shape: 'pill' | 'rectangular'; locale?: string; width?: number }
interface GoogleId {
  initialize(config: { client_id: string; callback: (reply: { credential?: string }) => void; ux_mode: 'popup'; auto_select: false }): void;
  renderButton(parent: HTMLElement, options: ButtonOptions): void;
  cancel(): void;
}
declare global { interface Window { google?: { accounts?: { id?: GoogleId } } } }

const SCRIPT = 'https://accounts.google.com/gsi/client';
let loading: Promise<GoogleId> | undefined;

/** Loads Google's script once. A failed attempt is forgotten, so trying again can work. */
function loadGoogle(): Promise<GoogleId> {
  const ready = window.google?.accounts?.id;
  if (ready) return Promise.resolve(ready);
  loading ??= new Promise<GoogleId>((resolve, reject) => {
    const script = document.createElement('script');
    const fail = () => { clearTimeout(timer); loading = undefined; script.remove(); reject(new GoogleError('blocked')); };
    const timer = setTimeout(fail, 15_000);
    script.src = SCRIPT;
    script.async = true;
    script.onerror = fail;
    script.onload = () => {
      const id = window.google?.accounts?.id;
      if (!id) { fail(); return; }
      clearTimeout(timer);
      resolve(id);
    };
    document.head.append(script);
  });
  return loading;
}

/**
 * Google does not tell the page when it refuses the address. Its button frame then loads but keeps a height of zero,
 * while a working one asks for its real size within half a second.
 */
function watchOrigin(parent: HTMLElement, onRefused: () => void): () => void {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const loaded = (event: Event) => {
    const frame = event.target;
    if (!(frame instanceof HTMLIFrameElement)) return;
    clearTimeout(timer);
    timer = setTimeout(() => { if (frame.isConnected && (parseFloat(frame.style.height) || 0) === 0) onRefused(); }, 2500);
  };
  // load does not bubble, but it can be caught on the way down.
  parent.addEventListener('load', loaded, true);
  return () => { clearTimeout(timer); parent.removeEventListener('load', loaded, true); };
}

export interface GoogleButtonOptions { signal?: AbortSignal; theme?: ButtonOptions['theme']; locale?: string; width?: number }

/**
 * Draws Google's button into `parent`, an empty element that React does not fill, and resolves with an ID token once the person has signed in. Closing Google's
 * window changes nothing: the button stays and can be used again. Abort `signal` when the dialog closes.
 */
export async function googleSignIn(parent: HTMLElement, clientId: string, options: GoogleButtonOptions = {}): Promise<string> {
  const { signal, theme = 'outline', locale, width } = options;
  const check = () => { if (signal?.aborted) throw new GoogleError('closed'); };
  check();
  const google = await loadGoogle();
  check();
  let stopWatching = () => {}, close = () => {};
  try {
    return await new Promise<string>((resolve, reject) => {
      close = () => { reject(new GoogleError('closed')); };
      signal?.addEventListener('abort', close);
      stopWatching = watchOrigin(parent, () => { reject(new GoogleError('origin')); });
      google.initialize({ client_id: clientId, ux_mode: 'popup', auto_select: false, callback: reply => { if (reply.credential) resolve(reply.credential); } });
      google.renderButton(parent, { type: 'standard', theme, size: 'large', text: 'signin_with', shape: 'rectangular', ...(locale && { locale }), ...(width && { width }) });
    });
  } finally {
    stopWatching();
    signal?.removeEventListener('abort', close);
    google.cancel();
    parent.replaceChildren();
  }
}
