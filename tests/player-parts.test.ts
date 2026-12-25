import { describe, expect, it, vi } from 'vitest';
import { InkStore, type InkStroke } from '../src/player/ink';
import { keyReader } from '../src/player/keys';
import { Newest, ShowLink } from '../src/player/link';
import { clockText, elapsed, isRunning, newTimer, pace, pauseTimer, resetTimer, startTimer } from '../src/player/timer';

const key = (k: string, code = k, over = {}) => ({ key: k, code, ctrlKey: false, metaKey: false, altKey: false, shiftKey: false, ...over });

describe('presenter keys', () => {
  it('turn pages with arrows, space, Enter, Backspace and clickers', () => {
    const read = keyReader(() => 9);
    for (const k of ['ArrowRight', 'ArrowDown', 'PageDown', ' ', 'Enter']) expect(read(key(k))).toEqual({ command: { do: 'next' } });
    for (const k of ['ArrowLeft', 'ArrowUp', 'PageUp', 'Backspace']) expect(read(key(k))).toEqual({ command: { do: 'previous' } });
    expect(read(key('Home'))).toEqual({ command: { do: 'first' } });
    expect(read(key('End'))).toEqual({ command: { do: 'last' } });
    expect(read(key('Escape'))).toEqual({ action: 'exit' });
  });
  it('jump to a typed number, no further than the last slide', () => {
    let now = 0;
    const read = keyReader(() => 9, () => now);
    expect(read(key('1', 'Digit1'))).toEqual({ digits: '1' });
    expect(read(key('2', 'Numpad2'))).toEqual({ digits: '12' });
    expect(read(key('Enter'))).toEqual({ command: { do: 'goTo', index: 8 } });
    read(key('4', 'Digit4'));
    expect(read(key('Enter'))).toEqual({ command: { do: 'goTo', index: 3 } });
    // Backspace takes a number back instead of turning a page, and an old number is forgotten.
    read(key('4', 'Digit4'));
    expect(read(key('Backspace'))).toEqual({ digits: '' });
    read(key('4', 'Digit4')); now += 5000;
    expect(read(key('Enter'))).toEqual({ command: { do: 'next' } });
  });
  it('work on a Thai keyboard', () => {
    const read = keyReader(() => 30);
    expect(read(key('ิ', 'KeyB'))).toEqual({ command: { do: 'black' } });
    expect(read(key('ๅ', 'Digit1'))).toEqual({ digits: '1' });
    expect(read(key('Enter'))).toEqual({ command: { do: 'goTo', index: 0 } });
  });
  it('leave browser shortcuts alone', () => {
    const read = keyReader(() => 9);
    expect(read(key('r', 'KeyR', { metaKey: true }))).toBeNull();
    expect(read(key('ArrowLeft', 'ArrowLeft', { altKey: true }))).toBeNull();
    expect(read(key('z', 'KeyZ', { ctrlKey: true }))).toEqual({ action: 'undo' });
    expect(read(key('Tab'))).toBeNull();
  });
});

describe('ink', () => {
  const stroke = (id: string): InkStroke => ({ id, tool: 'pen', color: '#e5352b', width: 4, points: [{ x: 0, y: 0 }] });
  it('is kept by slide, grows, and is undone or cleared', () => {
    const ink = new InkStore(), heard = vi.fn();
    ink.subscribe(heard);
    ink.apply({ op: 'begin', slideId: 'a', stroke: stroke('1') });
    ink.apply({ op: 'extend', slideId: 'a', id: '1', points: [{ x: 5, y: 5 }] });
    ink.apply({ op: 'begin', slideId: 'a', stroke: stroke('2') });
    ink.apply({ op: 'begin', slideId: 'b', stroke: stroke('3') });
    expect(ink.on('a').map(s => s.points.length)).toEqual([2, 1]);
    ink.apply({ op: 'undo', slideId: 'a' });
    expect(ink.on('a').map(s => s.id)).toEqual(['1']);
    ink.apply({ op: 'clear', slideId: 'a' });
    expect([ink.on('a').length, ink.on('b').length]).toEqual([0, 1]);
    expect(heard).toHaveBeenCalledTimes(6);
  });
  it('reaches a window that opens late in one message', () => {
    const here = new InkStore(), there = new InkStore();
    here.apply({ op: 'begin', slideId: 'a', stroke: stroke('1') });
    there.apply({ op: 'all', strokes: structuredClone(here.all()) });
    expect(there.on('a')).toEqual(here.on('a'));
  });
});

describe('leaving a show', () => {
  it('goes back one page, however often the end is announced', async () => {
    const page = new EventTarget(), back = vi.fn(), entry = { state: { startedHere: true } as object | null, back, pushState: vi.fn(), replaceState: vi.fn() };
    vi.stubGlobal('window', page); vi.stubGlobal('history', entry); vi.stubGlobal('location', { pathname: '/play/d', search: '' });
    vi.stubGlobal('addEventListener', vi.fn()); vi.stubGlobal('dispatchEvent', vi.fn());
    const { leaveShow } = await import('../src/player/present');
    leaveShow('d'); leaveShow('d'); leaveShow('d');
    expect(back).toHaveBeenCalledTimes(1);
    page.dispatchEvent(new Event('popstate'));
    leaveShow('d');
    expect(back).toHaveBeenCalledTimes(2);
    page.dispatchEvent(new Event('popstate'));
    entry.state = null; // opened by its address: there is nothing of ours to go back to
    leaveShow('d');
    expect(back).toHaveBeenCalledTimes(2);
    vi.unstubAllGlobals();
  });
});

describe('the timer', () => {
  it('counts only while it runs', () => {
    let timer = startTimer(newTimer(), 1000);
    expect(elapsed(timer, 4000)).toBe(3000);
    timer = pauseTimer(timer, 4000);
    expect([elapsed(timer, 9000), isRunning(timer)]).toEqual([3000, false]);
    timer = startTimer(timer, 10_000);
    expect(elapsed(timer, 11_000)).toBe(4000);
    expect(startTimer(timer, 20_000)).toBe(timer);
    expect(elapsed(resetTimer(timer, 12_000), 13_000)).toBe(1000);
  });
  it('warns towards the end of the time that was planned', () => {
    const timer = startTimer(newTimer(600_000), 0);
    expect([pace(timer, 0), pace(timer, 539_000), pace(timer, 541_000), pace(timer, 601_000)]).toEqual(['fine', 'fine', 'soon', 'over']);
    expect(pace(startTimer(newTimer(), 0), 9e6)).toBe('fine');
  });
  it('reads as minutes, and as hours from one hour on', () => {
    expect([clockText(0), clockText(65_900), clockText(3_605_000), clockText(-5000)]).toEqual(['0:00', '1:05', '1:00:05', '0:05']);
  });
});

describe('the link between the two windows', () => {
  const wait = () => new Promise(r => setTimeout(r, 30));
  it('carries messages one way each, within one show', async () => {
    const heard: string[] = [], hear = (who: string) => (body: { t: string }) => { heard.push(`${who}:${body.t}`); };
    const presenter = new ShowLink<{ t: string }, { t: string }>('deck', 's1', 'presenter', hear('presenter')), audience = new ShowLink<{ t: string }, { t: string }>('deck', 's1', 'audience', hear('audience'));
    const stranger = new ShowLink<{ t: string }, { t: string }>('deck', 's2', 'audience', hear('stranger')), late = new ShowLink<{ t: string }, { t: string }>('deck', '', 'audience', hear('late'));
    presenter.send({ t: 'state' });
    await wait();
    audience.send({ t: 'hello' });
    await wait();
    expect(heard.sort()).toEqual(['audience:state', 'late:state', 'presenter:hello']);
    expect(late.session).toBe('s1');
    [presenter, audience, stranger, late].forEach(l => l.close());
  });
  it('lets consoles hear each other, with the show they belong to', async () => {
    const heard: string[] = [], make = (name: string, session: string) => new ShowLink<{ t: string }, { t: string }>('deck', session, 'presenter', m => { heard.push(`${name}<${m.t}`); }, (m, of) => { heard.push(`${name}:${m.t}@${of}`); });
    const one = make('one', 's1'), copy = make('copy', 's1'), other = make('other', 's2');
    one.send({ t: 'state' });
    await new Promise(done => setTimeout(done, 30));
    expect(heard.sort()).toEqual(['copy:state@s1', 'other:state@s1']);
    [one, copy, other].forEach(l => l.close());
  });
  it('agrees on the newest of states that cross', () => {
    const a = new Newest(), b = new Newest(), first = a.mark(), second = b.mark();
    expect(second).not.toBe(first);
    // Each hears the other after it has spoken itself: exactly one of them gives in.
    expect([a.take(second), b.take(first)].filter(Boolean)).toHaveLength(1);
    expect(a.take(first - 5000)).toBe(false);
    expect(b.mark()).toBeGreaterThan(Math.max(first, second));
    expect(a.take(first - 3_600_000)).toBe(true);
  });
});
