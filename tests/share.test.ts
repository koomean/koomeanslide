import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { makeDeck } from '../src/model/factory';
import { ApiError, downloadShare, getMe, listShares, publishDeck, setAllowCopy, signIn, unpublish, updateShare } from '../src/share/client';
import { unpackDeck } from '../src/storage/file';

const { setShare, getDeckMeta } = vi.hoisted(() => ({ setShare: vi.fn(async () => {}), getDeckMeta: vi.fn(async (): Promise<{ thumb?: Blob } | null> => null) }));
vi.mock('../src/storage/db', () => ({ setShare, getDeckMeta }));
vi.mock('../src/storage/assets', () => ({ getAssetBlob: async () => undefined }));

const summary = { id: 'A'.repeat(22), url: 'https://slide.koomean.com/s/A', title: 't', allowCopy: true, size: 9, hasThumb: false, createdAt: 1, updatedAt: 2 };

class FakeXhr {
  static last: FakeXhr;
  static reply: { status: number; text: string } | 'offline' | 'wait' = { status: 201, text: JSON.stringify({ share: summary }) };
  method = ''; url = ''; status = 0; responseText = ''; body?: Blob;
  upload: { onprogress?: (e: { lengthComputable: boolean; loaded: number; total: number }) => void } = {};
  onload?: () => void; onerror?: () => void; onabort?: () => void; onloadend?: () => void;
  constructor() { FakeXhr.last = this; }
  open(method: string, url: string) { this.method = method; this.url = url; }
  setRequestHeader() {}
  abort() { this.onabort?.(); this.onloadend?.(); }
  send(body: Blob) {
    this.body = body;
    const { reply } = FakeXhr;
    if (reply === 'wait') return;
    queueMicrotask(() => {
      this.upload.onprogress?.({ lengthComputable: true, loaded: 1, total: 2 });
      if (reply === 'offline') this.onerror?.(); else { this.status = reply.status; this.responseText = reply.text; this.onload?.(); }
      this.onloadend?.();
    });
  }
}

const fetchMock = vi.fn(async (_path: string, _init?: RequestInit): Promise<Response> => new Response(null, { status: 204 }));
beforeEach(() => {
  FakeXhr.reply = { status: 201, text: JSON.stringify({ share: summary }) };
  vi.stubGlobal('XMLHttpRequest', FakeXhr);
  vi.stubGlobal('fetch', fetchMock);
});
afterEach(() => { vi.clearAllMocks(); fetchMock.mockReset().mockImplementation(async () => new Response(null, { status: 204 })); });

const failed = (promise: Promise<unknown>) => promise.then(() => 'done', (e: unknown) => (e instanceof ApiError ? [e.code, e.status] : (e as Error).name));

describe('publishing', () => {
  it('uploads a file that opens again, reports progress and remembers the link', async () => {
    const deck = makeDeck({ title: 'แผน & "x"' }), progress = vi.fn();
    getDeckMeta.mockResolvedValueOnce({ thumb: new Blob([new Uint8Array([0xff, 0xd8, 0xff, 1])]) });
    const info = await publishDeck(deck, { allowCopy: true, onProgress: progress });
    expect(info).toEqual({ id: summary.id, url: summary.url, allowCopy: true, createdAt: 1, updatedAt: 2, deckUpdatedAt: deck.updatedAt });
    const sent = new URL(FakeXhr.last.url, 'https://x.test');
    expect([FakeXhr.last.method, sent.pathname, sent.searchParams.get('title'), sent.searchParams.get('allowCopy')]).toEqual(['POST', '/api/shares', deck.title, '1']);
    expect((await unpackDeck(FakeXhr.last.body!)).deck).toEqual(deck);
    expect(progress).toHaveBeenCalledWith(0.5);
    expect(setShare).toHaveBeenCalledWith(deck.id, info);
    expect(fetchMock).toHaveBeenCalledWith(`/api/shares/${summary.id}/thumb`, expect.objectContaining({ method: 'PUT' }));
  });

  it('succeeds even when the preview picture or the local note fails', async () => {
    const thumb = new Blob([new Uint8Array([0xff, 0xd8, 0xff, 1])]);
    setShare.mockRejectedValueOnce(new Error('full'));
    fetchMock.mockRejectedValueOnce(new TypeError('offline'));
    await expect(updateShare(makeDeck(), summary, { thumb })).resolves.toMatchObject({ id: summary.id });
    expect(FakeXhr.last.method).toBe('PUT');
  });

  it('explains failures by code', async () => {
    FakeXhr.reply = { status: 507, text: '{"error":"storage-full"}' };
    expect(await failed(publishDeck(makeDeck()))).toEqual(['storage-full', 507]);
    FakeXhr.reply = { status: 502, text: '<html>Bad gateway</html>' };
    expect(await failed(publishDeck(makeDeck()))).toEqual(['unknown', 502]);
    FakeXhr.reply = 'offline';
    expect(await failed(publishDeck(makeDeck()))).toEqual(['offline', 0]);
    expect(setShare).not.toHaveBeenCalled();
  });

  it('can be stopped', async () => {
    FakeXhr.reply = 'wait';
    const stop = new AbortController(), going = failed(publishDeck(makeDeck(), { signal: stop.signal }));
    await vi.waitFor(() => { expect(FakeXhr.last.body).toBeDefined(); });
    stop.abort();
    expect(await going).toBe('AbortError');
    expect(await failed(publishDeck(makeDeck(), { signal: stop.signal }))).toBe('AbortError');
  });

  it('changes and turns off a link', async () => {
    const share = { ...summary, deckUpdatedAt: 7 };
    fetchMock.mockResolvedValueOnce(Response.json({ share: { ...summary, allowCopy: false } }));
    expect(await setAllowCopy('d', share, false)).toMatchObject({ allowCopy: false, deckUpdatedAt: 7 });
    fetchMock.mockResolvedValueOnce(Response.json({ error: 'not-found' }, { status: 404 }));
    await unpublish(summary.id, 'd');
    expect(setShare).toHaveBeenLastCalledWith('d', undefined);
    fetchMock.mockResolvedValueOnce(Response.json({ error: 'sign-in-required' }, { status: 401 }));
    expect(await failed(unpublish(summary.id, 'd'))).toEqual(['sign-in-required', 401]);
    expect(setShare).toHaveBeenCalledTimes(2);
  });
});

describe('requests', () => {
  it('send JSON and turn every kind of failure into an ApiError', async () => {
    fetchMock.mockResolvedValueOnce(Response.json({ user: null, clientId: 'c' }));
    expect(await signIn('tok')).toEqual({ user: null, clientId: 'c' });
    expect(fetchMock.mock.calls[0]).toEqual(['/api/session', expect.objectContaining({ method: 'POST', body: '{"idToken":"tok"}', credentials: 'same-origin' })]);
    fetchMock.mockRejectedValueOnce(new TypeError('Failed to fetch'));
    expect(await failed(getMe())).toEqual(['offline', 0]);
    fetchMock.mockResolvedValueOnce(new Response('<html>', { status: 200 }));
    expect(await failed(getMe())).toEqual(['unknown', 200]);
    fetchMock.mockResolvedValueOnce(Response.json({ error: 'not-allowed' }, { status: 403 }));
    expect(await failed(listShares())).toEqual(['not-allowed', 403]);
  });

  it('download with progress', async () => {
    const progress = vi.fn();
    fetchMock.mockResolvedValueOnce(new Response(new Uint8Array([1, 2, 3, 4]), { headers: { 'Content-Length': '4' } }));
    const blob = await downloadShare('A', { onProgress: progress });
    expect(new Uint8Array(await blob.arrayBuffer())).toEqual(new Uint8Array([1, 2, 3, 4]));
    expect(progress).toHaveBeenLastCalledWith(1);
    const broken = new ReadableStream({ start(c) { c.enqueue(new Uint8Array(1)); }, pull(c) { c.error(new TypeError('cut')); } });
    fetchMock.mockResolvedValueOnce(new Response(broken));
    expect(await failed(downloadShare('A'))).toEqual(['offline', 0]);
  });
});
