// @vitest-environment happy-dom
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { Deck, Slide, SlideElement, TextEffects } from '../src/model/types';
import {
  defaultFilters, defaultSettings, makeDeck, makeGroup, makeImage, makeLine, makeSlide, makeStroke, makeText, makeTextElement, NONE, presetShape, solid,
} from '../src/model/factory';
import { elementMatrix, matrixCss } from '../src/model/transform';
import { AssetProvider } from '../src/render/assets';
import { ElementView } from '../src/render/ElementView';
import { SHAPES } from '../src/render/shapes';
import { SlideView } from '../src/render/SlideView';
import { glassLayers, glassRegions, renderSlideSvg } from '../src/render/staticSvg';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const gradient = { type: 'linear' as const, angle: 30, stops: [{ at: 0, color: '#ff0000' }, { at: 1, color: '#0000ff80' }] };
const EFFECTS: TextEffects = {
  fill: gradient, outline: { color: '#ffffff', width: 2, hollow: false }, shadow: { dx: 2, dy: 3, blur: 4, color: '#00000080' }, neon: { color: '#ff00aa', intensity: 0.7 },
  glass: { tint: '#ffffff', opacity: 0.4, shine: 0.8 }, echo: { dx: 4, dy: 4, count: 3, color: '@accent2' }, extrude: { depth: 8, angle: 45, color: '#333333' },
  glitch: { offset: 2, colorA: '#00ffff', colorB: '#ff00ff' }, background: { color: '#ffff00', padding: 8, radius: 6 },
};
const glass = { blur: 12, tint: '#ffffff40', saturation: 1.4, edge: 0.8 };
const drop = { dx: 3, dy: 4, blur: 10, spread: 2, color: '#00000066' };
const T = (text: string, effects: TextEffects = {}, over = {}) => makeText(text, { size: 24 }, {}, { effects, ...over });

function sink(): { slide: Slide; deck: Deck } {
  const els: SlideElement[] = [
    ...SHAPES.map((s, i) => presetShape(s.id, (i % 12) * 100, Math.floor(i / 12) * 80, 90, 70, { stroke: makeStroke('#112233', 3, { dash: 'dashdot' }), shadow: drop, text: T('ก') })),
    presetShape('ellipse', 0, 0, 100, 100, { fill: { type: 'radial', cx: 0.5, cy: 0.5, r: 0.5, stops: gradient.stops }, blur: 4, blend: 'multiply', opacity: 0.5 }),
    presetShape('rect', 0, 0, 100, 100, { fill: { type: 'image', assetId: 'pic', fit: 'tile', opacity: 0.5 } }),
    presetShape('rect', 0, 0, 100, 100, { fill: { type: 'image', assetId: 'missing', fit: 'cover', opacity: 1 } }),
    presetShape('roundRect', 10, 10, 200, 100, { fill: NONE, glass, shadow: drop, opacity: 0.7 }),
    makeImage('pic', 10, 10, 100, 80, { crop: { x: 0.2, y: 0.1, w: 0.5, h: 0.6 }, filters: { ...defaultFilters(), brightness: 1.2, sepia: 0.4, hue: 30, blur: 3, grayscale: 0.2, contrast: 1.1, saturation: 1.5 }, shadow: drop, alt: 'A "quoted" <picture> & more' }),
    makeImage('missing', 10, 10, 100, 80),
    makeLine({ x: 0, y: 0 }, { x: 100, y: 0 }, { startHead: 'arrow', endHead: 'triangle', shadow: drop }),
    makeTextElement(T('A <b> & "q" \u0001\ud800 น้ำใจ', EFFECTS), 10, 10, 300, 100, { fill: solid('#ffffff'), radius: 8, rotation: 15 }),
    ...(['arc', 'wave', 'rise'] as const).map(type => makeTextElement(T('โค้ง curve', EFFECTS, { curve: type === 'arc' ? { type, amount: 60 } : type === 'wave' ? { type, amplitude: 0.5, cycles: 2 } : { type, angle: 12 } }), 10, 10, 300, 100)),
    makeTextElement(T('stretch', EFFECTS, { fit: 'stretch' }), 10, 10, 300, 100, { shadow: drop }),
    makeGroup([presetShape('rect', 0, 0, 50, 50, { id: 'inner' }), makeGroup([makeTextElement(T('deep'), 0, 0, 200, 40, { id: 'deep' })], 0, 0, 40, 40)], 20, 20, 100, 100, { id: 'group', shadow: drop, rotation: 30, flipX: true }),
    presetShape('rect', 0, 0, 10, 10, { id: 'hidden', hidden: true }),
  ];
  const slide = makeSlide({ elements: els, background: gradient });
  const deck = makeDeck({ slides: [slide], settings: { ...defaultSettings(), showSlideNumbers: true }, assets: { pic: { id: 'pic', kind: 'image', mime: 'image/png', name: 'pic', size: 1, w: 40, h: 30 } } });
  return { slide, deck };
}
const href = (id: string) => (id === 'pic' ? 'data:image/png;base64,AAAA&b=<1>' : undefined);
const html = (node: React.ReactNode) => { const el = document.createElement('div'); el.innerHTML = renderToStaticMarkup(node); return el; };

let cleanup: (() => void) | null = null;
afterEach(() => { cleanup?.(); cleanup = null; });
function mount(node: React.ReactNode) {
  const host = document.createElement('div'), root = createRoot(host);
  document.body.append(host);
  act(() => root.render(node));
  cleanup = () => { act(() => root.unmount()); host.remove(); };
  return { host, update: (next: React.ReactNode) => act(() => root.render(next)) };
}

describe('SlideView', () => {
  const { slide, deck } = sink();
  it('renders a slide with everything on it to markup', () => {
    for (const mode of ['static', 'play', 'edit'] as const) {
      const markup = renderToStaticMarkup(<AssetProvider value={href}><SlideView slide={slide} deck={deck} mode={mode} /></AssetProvider>);
      expect(markup).not.toMatch(/NaN|undefined|\[object|Infinity/);
      expect(markup.includes('data-id="hidden"')).toBe(mode === 'edit');
      expect(markup.includes('var(--ks-')).toBe(mode !== 'static');
    }
  });
  it('gives every definition its own id and points only at ids that exist', () => {
    const markup = renderToStaticMarkup(<AssetProvider value={href}><SlideView slide={slide} deck={deck} mode="play" /></AssetProvider>);
    const ids = [...markup.matchAll(/ id="([^"]+)"/g)].map(m => m[1]), refs = [...markup.matchAll(/url\(#([^)]+)\)|href="#([^"]+)"/g)].map(m => m[1] ?? m[2]);
    expect(new Set(ids).size).toBe(ids.length); expect(ids.every(id => /^[A-Za-z][\w-]*$/.test(id))).toBe(true);
    expect(refs.length).toBeGreaterThan(50); expect(refs.filter(r => !ids.includes(r))).toEqual([]);
  });
  it('follows the DOM contract', () => {
    const el = presetShape('rect', 10, 20, 100, 50, { id: 'a', rotation: 30, skewX: 5, flipY: true, stroke: makeStroke('#000000', 2), text: T('x'), opacity: 0.5 });
    const node = html(<ElementView el={el} theme={deck.theme} />).firstElementChild as HTMLElement;
    expect(node.classList.contains('ks-el')).toBe(true); expect(node.dataset.id).toBe('a');
    expect([node.style.left, node.style.top, node.style.width, node.style.height]).toEqual(['10px', '20px', '100px', '50px']);
    expect(node.style.transform).toBe('');
    const body = node.querySelector(':scope > .ks-anim > .ks-body') as HTMLElement;
    expect(body.style.transform).toBe(matrixCss(elementMatrix({ ...el, x: 0, y: 0 }))); expect(body.style.opacity).toBe('0.5');
    const path = body.querySelector(':scope > svg.ks-svg .ks-draw')!;
    expect(path.getAttribute('pathLength')).toBe('1'); expect(path.getAttribute('fill')).toBe('var(--ks-fill, #245beb)'); expect(path.getAttribute('stroke')).toBe('var(--ks-stroke, #000000)');
    expect(body.querySelector('text')!.getAttribute('fill')).toBe('var(--ks-text, #16233a)');
  });
  it('nests group children as .ks-el without an svg of its own', () => {
    const node = html(<ElementView el={slide.elements.find(e => e.id === 'group')!} theme={deck.theme} />);
    const body = node.querySelector('[data-id=group] > .ks-anim > .ks-body')!;
    expect([...body.children].every(c => c.classList.contains('ks-el'))).toBe(true);
    expect(body.querySelector('[data-id=deep] text')!.textContent).toBe('deep');
  });
  it('wraps split text into numbered parts, also inside groups', () => {
    const el = makeGroup([makeTextElement(T('ab น้ำ'), 0, 0, 300, 40, { id: 't' })], 0, 0, 300, 40);
    const node = html(<ElementView el={el} theme={deck.theme} splits={new Map([['t', 'letter']])} />);
    const parts = [...node.querySelectorAll('g.ks-part')];
    expect(parts.map(p => p.getAttribute('data-i'))).toEqual(['0', '1', '2']);
    expect(parts.map(p => p.textContent!.trim())).toEqual(['a', 'b', 'น้ำ']);
  });
  it('leaves out the text being edited and keeps the shape', () => {
    const s = makeSlide({ elements: [presetShape('rect', 0, 0, 50, 50, { id: 'x', text: T('hello') })] });
    const node = html(<SlideView slide={s} deck={deck} mode="edit" hideTextId="x" />);
    expect(node.querySelector('[data-id=x] path')).toBeTruthy(); expect(node.querySelector('[data-id=x] text')).toBeNull();
  });
  it('puts the frosted layer behind the svg and keeps opacity off the body, which would cut it off from the slide', () => {
    const node = html(<ElementView el={presetShape('ellipse', 0, 0, 80, 60, { fill: NONE, glass, opacity: 0.5 })} theme={deck.theme} />);
    const body = node.querySelector('.ks-body') as HTMLElement;
    expect(body.firstElementChild!.className).toBe('ks-glass'); expect(body.style.opacity).toBe('');
    expect(renderToStaticMarkup(<ElementView el={presetShape('ellipse', 0, 0, 80, 60, { fill: NONE, glass })} theme={deck.theme} />)).toMatch(/clip-path:path\(&quot;M/);
  });
  it('draws a placeholder for a missing picture', () => {
    const node = html(<ElementView el={makeImage('nope', 0, 0, 100, 80)} theme={deck.theme} />);
    expect(node.querySelector('image')).toBeNull(); expect(node.querySelector('circle')).toBeTruthy();
  });
  it('redraws only the element that changed and reports nodes once', () => {
    const reads = vi.fn();
    const spy = (id: string) => { const el = presetShape('rect', 0, 0, 10, 10, { id }); return Object.defineProperty(el, 'opacity', { enumerable: true, get: () => { reads(id); return 1; } }); };
    const a = spy('a'), b = spy('b'), refs = vi.fn();
    const view = (elements: SlideElement[]) => <SlideView slide={{ ...slide, elements }} deck={deck} mode="edit" elementRef={refs} />;
    const { update } = mount(view([a, b]));
    expect(refs.mock.calls.map(c => c[0])).toEqual(['a', 'b']);
    reads.mockClear(); refs.mockClear();
    update(view([a, spy('b')]));
    expect(new Set(reads.mock.calls.map(c => c[0]))).toEqual(new Set(['b'])); expect(refs).not.toHaveBeenCalled();
  });
});

describe('renderSlideSvg', () => {
  const { slide, deck } = sink();
  const parse = (svg: string) => new DOMParser().parseFromString(svg, 'image/svg+xml');
  it('is one well-formed SVG without HTML, scripts or CSS variables', () => {
    const svg = renderSlideSvg(slide, deck, { assetHref: href, css: '@font-face{font-family:"x";src:url(data:a)} /* a > b & c */' });
    const doc = parse(svg);
    expect(doc.querySelector('parsererror')).toBeNull(); expect(doc.documentElement.tagName.toLowerCase()).toBe('svg');
    expect(svg).not.toMatch(/foreignObject|<div|<script|var\(--|NaN|undefined/); expect(svg).not.toMatch(/[\u0000-\u0008\u000b\u000c]/); expect(svg.isWellFormed()).toBe(true);
    expect(svg).toContain('A &lt;b&gt; &amp;'); expect(svg.match(/<svg/g)).toHaveLength(1);
    // Every tag that opens also closes, in order.
    const stack: string[] = [];
    for (const m of svg.matchAll(/<(\/?)([A-Za-z:]+)(?:\s+[\w:-]+="[^"<]*")*\s*(\/?)>/g)) { if (m[3]) continue; if (m[1]) expect(stack.pop()).toBe(m[2]); else stack.push(m[2]); }
    expect(stack).toEqual([]);
  });
  it('skips hidden elements unless asked', () => {
    expect(renderSlideSvg(slide, deck, { assetHref: href })).not.toContain('data-id="hidden"');
    expect(renderSlideSvg(slide, deck, { assetHref: href, hidden: true })).toContain('data-id="hidden"');
  });
  it('places elements with the shared matrix and never reuses ids between documents', () => {
    const el = presetShape('rect', 10, 20, 30, 40, { rotation: 90, fill: gradient }), s = makeSlide({ elements: [el] });
    const first = renderSlideSvg(s, deck, { assetHref: href }), second = renderSlideSvg(s, deck, { assetHref: href });
    expect(first).toContain(matrixCss(elementMatrix(el)).replaceAll(',', ' '));
    const ids = (t: string) => [...t.matchAll(/ id="([^"]+)"/g)].map(m => m[1]);
    expect(ids(first).filter(i => ids(second).includes(i))).toEqual([]);
  });
  it('can draw a slice of the slide, for blurring behind glass', () => {
    const s = makeSlide({ elements: [presetShape('rect', 0, 0, 10, 10, { id: 'one' }), presetShape('rect', 0, 0, 10, 10, { id: 'two' })] });
    const svg = renderSlideSvg(s, deck, { assetHref: href, range: [1, 2], background: false });
    expect(svg).toContain('data-id="two"'); expect(svg).not.toContain('data-id="one"');
  });
});

describe('glassLayers', () => {
  it('lists visible frosted elements with their place on the slide', () => {
    const pane = (id: string, over = {}) => presetShape('rect', 5, 5, 20, 20, { id, glass, ...over });
    const s = makeSlide({ elements: [pane('a'), presetShape('rect', 0, 0, 9, 9), makeGroup([pane('b', { opacity: 0.5 })], 100, 50, 40, 40, { opacity: 0.5 }), pane('off', { hidden: true }), makeGroup([pane('gone')], 0, 0, 40, 40, { hidden: true })] });
    expect(glassLayers(s)).toEqual(['a', 'b']);
    const [, b] = glassRegions(s);
    expect(b.index).toBe(2); expect(b.opacity).toBe(0.25); expect(b.matrix.slice(4)).toEqual([105, 55]); expect(b.d).toMatch(/^M/);
  });
});
