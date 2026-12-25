// @vitest-environment happy-dom
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createTransition } from '../src/engine';
import { makeAnimation, makeDeck, makeShape, makeSlide, makeText, makeTextElement, RECT } from '../src/model/factory';
import type { Slide } from '../src/model/types';
import { run } from '../src/player/commands';
import { PlayController } from '../src/player/controller';
import { keyIsForButton } from '../src/player/focus';
import { enterFullscreen } from '../src/player/fullscreen';
import { InkStore } from '../src/player/ink';
import { type Layer, Painter } from '../src/player/painter';
import { ShowSurface } from '../src/player/ShowSurface';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const slide = (id: string, over: Partial<Slide> = {}): Slide => makeSlide({ id, elements: [makeTextElement(makeText(`Text of ${id}`, { size: 40 }), 50, 50, 600, 80, { id: `${id}-text` })], ...over });
const link = makeShape(RECT, 100, 300, 100, 100, { id: 'web', link: { type: 'url', url: 'https://example.com/' } });
const wait = (ms = 0) => act(() => new Promise<void>(done => { setTimeout(done, ms); }));

let root: Root | null = null, filled: Element | null = null, allow: () => void = () => undefined;
/** The browser fills or leaves the screen, and says so. */
const screenIs = (full: boolean) => { filled = full ? document.documentElement : null; document.dispatchEvent(new Event('fullscreenchange')); };

beforeEach(() => {
  filled = null;
  Object.defineProperty(HTMLElement.prototype, 'clientWidth', { value: 1280, configurable: true });
  Object.defineProperty(HTMLElement.prototype, 'clientHeight', { value: 720, configurable: true });
  Object.defineProperty(document, 'fullscreenEnabled', { value: true, configurable: true });
  Object.defineProperty(document, 'fullscreenElement', { get: () => filled, configurable: true });
  document.exitFullscreen = async () => screenIs(false);
  // Takes its time, like a browser that slides the page over the whole screen first.
  document.documentElement.requestFullscreen = () => new Promise(done => { allow = () => { allow = () => undefined; screenIs(true); done(); }; });
});
afterEach(async () => { await act(async () => root?.unmount()); root = null; document.body.innerHTML = ''; vi.restoreAllMocks(); });

async function show(slides: Slide[], start = 0) {
  const controller = new PlayController(makeDeck({ slides }), { start }), ink = new InkStore(), exit = vi.fn(), host = document.body.appendChild(document.createElement('div'));
  root = createRoot(host);
  await act(async () => root!.render(<ShowSurface controller={controller} assets={() => undefined} ink={ink} onCommand={c => { run(controller, c); }} onExit={exit} />));
  await wait(400);   // longer than the echo of the click that started the show
  const surface = host.querySelector<HTMLElement>('.pl-show')!;
  const pointer = (type: string, x = 500, over: PointerEventInit = {}, on: Element = surface) => act(async () => {
    vi.spyOn(document, 'elementFromPoint').mockReturnValue(on);
    on.dispatchEvent(new PointerEvent(type, { bubbles: true, cancelable: true, pointerId: 1, isPrimary: true, pointerType: 'mouse', clientX: x, clientY: 200, ...over }));
  });
  return {
    controller, ink, exit, host, surface, pointer,
    click: async (on?: Element) => { await pointer('pointerdown', 500, {}, on); await pointer('pointerup', 500, {}, on); },
    key: (key: string, code = key) => act(async () => { (document.activeElement ?? document.body).dispatchEvent(new KeyboardEvent('keydown', { key, code, bubbles: true, cancelable: true })); }),
    drawn: () => [...host.querySelectorAll<HTMLElement>('.pl-layer')].filter(l => l.style.visibility !== 'hidden').map(l => l.textContent).join('|'),
    hint: () => host.querySelector('.pl-hint')?.textContent ?? '',
  };
}

describe('a show whose deck is edited', () => {
  it('draws the edit at once, and a slide that was added', async () => {
    const { controller, drawn } = await show([slide('one'), slide('two')]);
    const [one, two] = controller.deck.slides, edited = { ...one, elements: slide('better').elements };
    await act(async () => controller.setDeck({ ...controller.deck, slides: [edited, slide('added'), two] }));
    expect(drawn()).toBe('Text of better');
    await act(async () => { controller.next(); });
    expect(drawn()).toBe('Text of added');
  });
});

describe('the painter', () => {
  const layer = (...ids: string[]): Layer => ({ root: document.createElement('div'), side: document.createElement('div'), nodes: new Map(ids.map(id => [id, document.createElement('div')])) });
  it('takes the black away when a morph begins before the slide has come out of it', () => {
    let time = 0;
    const slides = [slide('one'), slide('two', { transition: { ...createTransition('fadeBlack'), duration: 1000 } }), slide('three', { transition: { ...createTransition('morph'), duration: 1000 } })];
    const controller = new PlayController(makeDeck({ slides }), { now: () => time }), cover = document.createElement('div');
    const stage = { layer: layer(), items: [], backdrop: null, redraw: () => undefined };
    let morphing = false;
    const painter = new Painter(controller, { layers: new Map(slides.map(s => [s.id, layer(...s.elements.map(e => e.id))])), morph: () => (morphing ? stage : null), cover: () => cover, calm: () => false });
    time = 5000; controller.next(); time += 500; painter.paint();
    expect(cover.style.backgroundColor).not.toBe('');
    controller.next(); morphing = true; time += 100; painter.paint();
    expect(cover.style.backgroundColor).toBe('');
  });
  it('brings an element back to rest when an edit took its animation away', () => {
    const one = slide('one'), id = one.elements[0].id, deck = makeDeck({ slides: [{ ...one, animations: [makeAnimation(id, { id: 'in' })] }] });
    const controller = new PlayController(deck, { now: () => 0 }), own = layer(id), node = own.nodes.get(id)!;
    const painter = new Painter(controller, { layers: new Map([['one', own]]), morph: () => null, cover: () => null, calm: () => false });
    painter.paint(); expect(node.style.visibility).toBe('hidden');
    controller.setDeck({ ...deck, slides: [one] }); painter.paint();
    expect(node.style.visibility).toBe('');
  });
});

describe('full screen', () => {
  it('takes the first click of a show opened by its address', async () => {
    const { controller, click, hint } = await show([slide('one'), slide('two')]);
    expect(hint()).not.toBe('');
    await click(); await act(async () => allow());
    expect([controller.index, hint()]).toEqual([0, '']);
    await click(); expect(controller.index).toBe(1);
  });
  it('that comes late takes no click of a show started with one', async () => {
    void enterFullscreen();
    const { controller, click, hint } = await show([slide('one'), slide('two'), slide('three')]);
    expect(hint()).toBe('');
    await click(); expect(controller.index).toBe(1);
    await act(async () => allow());
    await click(); expect(controller.index).toBe(2);
  });
  it('ends the show when it is left, but not when a link took it away', async () => {
    void enterFullscreen(); allow();
    const { controller, click, key, exit, host, hint } = await show([slide('one', { elements: [link] }), slide('two'), slide('three')]);
    const opened = vi.spyOn(window, 'open').mockReturnValue(null);
    await click(host.querySelector('[data-id=web]')!);
    expect(opened).toHaveBeenCalledOnce();
    await act(async () => screenIs(false));
    expect(exit).not.toHaveBeenCalled();
    expect([controller.index, hint() !== '']).toEqual([0, true]);
    await click(); await act(async () => allow());
    expect([controller.index, filled !== null, hint()]).toEqual([0, true, '']);
    await key('ArrowRight'); expect(controller.index).toBe(1);
    await wait(1600);
    await act(async () => screenIs(false));
    expect(exit).toHaveBeenCalledOnce();
  });
  it('comes back with the key press of a remote control, which also counts', async () => {
    void enterFullscreen(); allow();
    const { controller, exit, key } = await show([slide('one'), slide('two')]);
    await act(async () => { document.dispatchEvent(new Event('visibilitychange')); screenIs(false); });
    await key('PageDown'); await act(async () => allow());
    expect([controller.index, filled !== null]).toEqual([1, true]);
    expect(exit).not.toHaveBeenCalled();
  });
});

describe('fingers', () => {
  const touch = { pointerType: 'touch' } as const, second = { ...touch, pointerId: 2, isPrimary: false };
  beforeEach(() => { Object.defineProperty(document, 'fullscreenEnabled', { value: false, configurable: true }); });
  it('turn pages one at a time, and not when two of them pinch', async () => {
    const { controller, pointer } = await show([slide('one'), slide('two'), slide('three')]);
    const swipe = async (from: number, to: number) => { await pointer('pointerdown', from, touch); await pointer('pointermove', to, touch); await pointer('pointerup', to, touch); };
    await swipe(600, 300); expect(controller.index).toBe(1);
    await swipe(300, 600); expect(controller.index).toBe(0);
    const pinch = async (first: () => Promise<void>, then: () => Promise<void>) => { await pointer('pointerdown', 500, touch); await pointer('pointerdown', 700, second); await first(); await then(); };
    const one = () => pointer('pointerup', 400, touch), two = () => pointer('pointerup', 800, second);
    await pinch(one, two); expect(controller.index).toBe(0);
    await pinch(two, one); expect(controller.index).toBe(0);
  });
  it('go on drawing after the system took one away', async () => {
    const { ink, controller, pointer, key, surface } = await show([slide('one')]);
    surface.setPointerCapture = () => undefined;
    await key('p', 'KeyP');
    for (const end of ['pointerup', 'pointercancel', 'pointerup']) { await pointer('pointerdown', 100, touch); await pointer('pointermove', 200, touch); await pointer(end, 200, touch); }
    expect(ink.on('one')).toHaveLength(3);
    expect(controller.index).toBe(0);
  });
});

describe('keys', () => {
  it('close the slide grid after a click beside the slides, and move in it', async () => {
    const { controller, key, host } = await show([slide('one'), slide('two'), slide('three')]);
    const grid = () => host.querySelector('.pl-grid') !== null, astray = () => act(async () => (document.activeElement as HTMLElement).blur());
    await key('g', 'KeyG'); expect(grid()).toBe(true);
    await astray(); await key('Escape'); expect(grid()).toBe(false);
    await key('g', 'KeyG'); await astray(); await key('g', 'KeyG'); expect(grid()).toBe(false);
    await key('g', 'KeyG'); await astray(); await key('End');
    expect(document.activeElement?.getAttribute('aria-label')).toBe('Slide 3');
    expect(controller.index).toBe(0);
  });
  it('belong to a button only when it was reached with Tab', () => {
    const button = document.body.appendChild(document.createElement('button')), other = document.body.appendChild(document.createElement('p'));
    const press = (key: string, on: Element = button) => { let mine = false; const hear = (e: KeyboardEvent) => { mine = keyIsForButton(e); }; window.addEventListener('keydown', hear, { once: true }); on.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true })); return mine; };
    button.focus(); press('Tab');
    expect([press(' '), press('Enter'), press('ArrowRight'), press(' ', other)]).toEqual([true, true, false, false]);
    button.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true }));
    expect(press(' ')).toBe(false);
    expect(document.activeElement).not.toBe(button);
  });
});
