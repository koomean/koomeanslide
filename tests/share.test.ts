import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { makeDeck, makeSlide, makeText, makeTextElement } from '../src/model/factory';
import { ApiError, checkShare, downloadShare, forgetGone, getMe, listShares, publishDeck, signIn, stopCopies, unpublish, updateShare } from '../src/share/client';
import { forViewers } from '../src/share/forViewers';
import { packDeck, unpackDeck } from '../src/storage/file';

const { setShare, getDeckMeta } = vi.hoisted(() => ({ setShare: vi.fn(async () => {}), getDeckMeta: vi.fn(async (): Promise<{ thumb?: Blob } | null> => null) }));
vi.mock('../src/storage/db', () => ({ setShare, getDeckMeta }));
vi.mock('../src/storage/assets', () => ({ getAssetBlob: async () => undefined }));

const summary = { id: 'A'.repeat(22), url: 'https://slide.koomean.com/s/A', title: 't', allowCopy: true, size: 9, hasThumb: false, createdAt: 1, updatedAt: 2 };

class FakeXhr {
  static last: FakeXhr;
  static reply: { status: number; text: string } | 'offline' | 'wait' = { status: 201, text: JSON.stringify({ share: summary }) };
  method = ''; url = ''; status = 0; responseText = ''; body?: Blob;
  upload: { onprogress?: (e: { lengthComputable: boolean; loaded: number; total: number }) => void; onload?: () => void } = {};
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

  it('cannot be stopped once everything is sent, because the server may already have it', async () => {
    FakeXhr.reply = 'wait';
    const stop = new AbortController(), progress = vi.fn(), deck = makeDeck(), before = FakeXhr.last, going = updateShare(deck, { ...summary, allowCopy: true }, { signal: stop.signal, onProgress: progress });
    await vi.waitFor(() => { expect(FakeXhr.last).not.toBe(before); expect(FakeXhr.last.body).toBeDefined(); });
    const xhr = FakeXhr.last;
    xhr.upload.onload!();
    expect(progress).toHaveBeenLastCalledWith(1);
    stop.abort();
    xhr.status = 200; xhr.responseText = JSON.stringify({ share: summary }); xhr.onload!(); xhr.onloadend!();
    expect(await going).toMatchObject({ allowCopy: true });
    expect(setShare).toHaveBeenLastCalledWith(deck.id, expect.objectContaining({ allowCopy: true }));
  });

  it('believes the server about a link, not the note on this device', async () => {
    const share = { id: summary.id, url: summary.url, allowCopy: false, createdAt: 1, updatedAt: 2, deckUpdatedAt: 7 }, says = (now: object) => fetchMock.mockResolvedValueOnce(Response.json({ title: 't', size: 9, author: 'a', ...now }));
    says({ allowCopy: false, updatedAt: 2 });
    expect(await checkShare('d', share)).toBe(share);
    expect(setShare).not.toHaveBeenCalled();
    says({ allowCopy: true, updatedAt: 5 });
    const found = await checkShare('d', share);
    expect(found).toEqual({ ...share, allowCopy: true, updatedAt: 5, deckUpdatedAt: 0 });
    expect(setShare).toHaveBeenLastCalledWith('d', found);
    fetchMock.mockResolvedValueOnce(Response.json({ error: 'not-found' }, { status: 404 }));
    expect(await checkShare('d', share)).toBeUndefined();
    expect(setShare).toHaveBeenLastCalledWith('d', undefined);
    fetchMock.mockRejectedValueOnce(new TypeError('offline'));
    expect(await failed(checkShare('d', share))).toEqual(['offline', 0]);
    expect(setShare).toHaveBeenCalledTimes(2);
  });

  it('changes and turns off a link', async () => {
    const share = { ...summary, deckUpdatedAt: 7 };
    FakeXhr.reply = { status: 200, text: JSON.stringify({ share: { ...summary, allowCopy: false } }) };
    fetchMock.mockResolvedValueOnce(new Response(await packDeck(makeDeck(), () => undefined)));
    expect(await stopCopies('d', share)).toMatchObject({ allowCopy: false, deckUpdatedAt: 7 });
    const gone = () => Response.json({ error: 'not-found' }, { status: 404 });
    fetchMock.mockResolvedValueOnce(gone()).mockResolvedValueOnce(gone());
    await unpublish(summary.id, 'd');
    expect(setShare).toHaveBeenLastCalledWith('d', undefined);
    fetchMock.mockResolvedValueOnce(Response.json({ error: 'sign-in-required' }, { status: 401 }));
    expect(await failed(unpublish(summary.id, 'd'))).toEqual(['sign-in-required', 401]);
    expect(setShare).toHaveBeenCalledTimes(2);
  });
});

describe('a link of another account', () => {
  const refused = () => fetchMock.mockResolvedValueOnce(Response.json({ error: 'not-found' }, { status: 404 }));

  it('is neither reported as ended nor forgotten', async () => {
    refused().mockResolvedValueOnce(Response.json({ title: 't', allowCopy: true, updatedAt: 2, size: 9, author: 'A' }));
    expect(await failed(unpublish(summary.id, 'd'))).toEqual(['other-account', 403]);
    fetchMock.mockResolvedValueOnce(Response.json({ title: 't', allowCopy: true, updatedAt: 2, size: 9, author: 'A' }));
    expect(await failed(forgetGone(summary.id, 'd'))).toEqual(['other-account', 403]);
    // Not knowing is no reason to forget it either.
    refused().mockRejectedValueOnce(new TypeError('offline'));
    expect(await failed(unpublish(summary.id, 'd'))).toEqual(['offline', 0]);
    expect(setShare).not.toHaveBeenCalled();
    refused();
    await forgetGone(summary.id, 'd');
    expect(setShare).toHaveBeenCalledWith('d', undefined);
  });
});

describe('what a link holds', () => {
  const box = (link?: string) => makeTextElement(makeText('x'), 0, 0, 9, 9, link ? { link: { type: 'slide', slideId: link } } : {});
  const deck = makeDeck({
    title: 'Plan', slides: [
      makeSlide({ id: 'draft', hidden: true, notes: 'n1' }), makeSlide({ id: 'a', notes: 'n2', elements: [box('extra')] }), makeSlide({ id: 'b', notes: 'n3' }),
      makeSlide({ id: 'extra', hidden: true, notes: 'n4', elements: [box('deeper'), box('a')] }), makeSlide({ id: 'deeper', hidden: true, notes: 'n5', elements: [box('extra')] }), makeSlide({ id: 'old', hidden: true, notes: 'n6', elements: [box('draft')] }),
    ],
  });
  const uploaded = async () => { const { deck: got } = await unpackDeck(FakeXhr.last.body!); return [got.slides.length, got.slides.map(s => s.notes).join(''), got.slides.filter(s => s.hidden).length]; };

  it('leaves out notes and hidden slides unless a link leads there', () => {
    expect(forViewers(deck).slides.map(s => [s.id, s.hidden, s.notes])).toEqual([['a', false, ''], ['b', false, ''], ['extra', true, ''], ['deeper', true, '']]);
    expect(deck.slides[1].notes).toBe('n2');
    expect(forViewers({ ...deck, slides: [deck.slides[0], deck.slides[5]] }).slides.map(s => s.id)).toEqual(['draft']);   // the link shows this one
  });

  it('keeps the places of hidden slides when numbers are printed on the slides, but nothing of what they hold', () => {
    const { slides } = forViewers({ ...deck, settings: { ...deck.settings, showSlideNumbers: true } });
    expect(slides.map(s => [s.id, s.elements.length, s.notes])).toEqual([['draft', 0, ''], ['a', 1, ''], ['b', 0, ''], ['extra', 2, ''], ['deeper', 1, ''], ['old', 0, '']]);
  });

  it('does not follow links that nobody can click', () => {
    const slides = [makeSlide({ id: 'a', elements: [{ ...box('extra'), hidden: true }] }), makeSlide({ id: 'extra', hidden: true })];
    expect(forViewers(makeDeck({ slides })).slides.map(s => s.id)).toEqual(['a']);
  });

  it('follows the switch', async () => {
    await publishDeck(deck);
    expect(await uploaded()).toEqual([4, '', 2]);
    await publishDeck(deck, { allowCopy: true });
    expect(await uploaded()).toEqual([6, 'n1n2n3n4n5n6', 4]);
    await updateShare(deck, { id: 'x', allowCopy: false });
    expect([await uploaded(), FakeXhr.last.url]).toEqual([[4, '', 2], '/api/shares/x?title=Plan&allowCopy=0']);
    await updateShare(deck, { id: 'x', allowCopy: true });
    expect([await uploaded(), FakeXhr.last.url]).toEqual([[6, 'n1n2n3n4n5n6', 4], '/api/shares/x?title=Plan&allowCopy=1']);
  });

  it('works on the uploaded file when copies end, so newer changes stay private', async () => {
    const published = { ...deck, slides: deck.slides.slice(0, 2) };
    fetchMock.mockResolvedValueOnce(new Response(await packDeck(published, () => undefined)));
    await stopCopies(deck.id, { ...summary, deckUpdatedAt: 7 });
    expect(fetchMock.mock.calls[0][0]).toBe(`/api/public/${summary.id}/file`);
    expect([FakeXhr.last.method, FakeXhr.last.url]).toEqual(['PUT', `/api/shares/${summary.id}?allowCopy=0`]);
    expect(await uploaded()).toEqual([1, '', 0]);
  });

  it('never shows a hidden first slide as the preview picture', async () => {
    getDeckMeta.mockResolvedValue({ thumb: new Blob([new Uint8Array([0xff, 0xd8, 0xff, 1])]) });
    await publishDeck(deck);
    expect((await unpackDeck(FakeXhr.last.body!)).thumb).toBeUndefined();
    getDeckMeta.mockResolvedValue(null);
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
