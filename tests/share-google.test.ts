// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { GoogleError, googleSignIn } from '../src/share/google';

type Config = { client_id: string; callback(reply: { credential?: string }): void };
let config: Config, height = '44px';
const cancel = vi.fn();
const google = {
  initialize: (c: Config) => { config = c; },
  renderButton: (parent: HTMLElement) => {
    const frame = document.createElement('span');
    frame.style.height = height;
    parent.append(frame);
    frame.dispatchEvent(new Event('load'));
  },
  cancel,
};
let parent: HTMLElement;
const code = (promise: Promise<string>) => promise.catch((e: unknown) => (e instanceof GoogleError ? e.code : e));

// A real iframe would make happy-dom try to load a page.
beforeEach(() => { vi.stubGlobal('HTMLIFrameElement', HTMLSpanElement); vi.useFakeTimers(); parent = document.createElement('div'); document.body.append(parent); height = '44px'; });
afterEach(() => { vi.unstubAllGlobals(); vi.useRealTimers(); vi.restoreAllMocks(); delete window.google; document.body.replaceChildren(); document.head.replaceChildren(); });

describe('googleSignIn', () => {
  it('says blocked when the script does not load, and can be tried again', async () => {
    // Adding the script would make happy-dom go online, so the test plays the network itself.
    const append = vi.spyOn(document.head, 'append').mockImplementation(node => { queueMicrotask(() => { (node as HTMLScriptElement).onerror?.(new Event('error')); }); });
    expect(await code(googleSignIn(parent, 'c'))).toBe('blocked');
    append.mockImplementation(() => {});
    const slow = code(googleSignIn(parent, 'c'));
    await vi.advanceTimersByTimeAsync(15_000);
    expect(await slow).toBe('blocked');
    append.mockImplementation(node => { window.google = { accounts: { id: google } }; queueMicrotask(() => { (node as HTMLScriptElement).onload?.(new Event('load')); }); });
    const going = googleSignIn(parent, 'c');
    await vi.advanceTimersByTimeAsync(0);
    config.callback({ credential: 'token' });
    expect(await going).toBe('token');
    expect(append).toHaveBeenCalledTimes(3);
  });

  it('gives the token, ignores empty replies and clears the button', async () => {
    window.google = { accounts: { id: google } };
    const going = googleSignIn(parent, 'client');
    await vi.advanceTimersByTimeAsync(5000);
    expect([config.client_id, parent.childElementCount]).toEqual(['client', 1]);
    config.callback({});
    config.callback({ credential: 'abc' });
    expect(await going).toBe('abc');
    expect(parent.childElementCount).toBe(0);
    expect(cancel).toHaveBeenCalled();
  });

  it('says origin when Google refuses the address, and closed when the dialog closes', async () => {
    window.google = { accounts: { id: google } };
    height = '0px';
    const refused = code(googleSignIn(parent, 'c'));
    await vi.advanceTimersByTimeAsync(2600);
    expect(await refused).toBe('origin');
    height = '44px';
    const stop = new AbortController(), closed = code(googleSignIn(parent, 'c', { signal: stop.signal }));
    await vi.advanceTimersByTimeAsync(3000);
    stop.abort();
    expect(await closed).toBe('closed');
    expect(await code(googleSignIn(parent, 'c', { signal: stop.signal }))).toBe('closed');
  });
});
