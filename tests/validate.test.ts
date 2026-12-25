import { describe, expect, it } from 'vitest';
import { EFFECTS } from '../src/engine/presets';
import type { EffectCtx } from '../src/engine/effects/types';
import {
  makeAnimation, makeDeck, makeGroup, makeImage, makeLine, makeShape, makeSlide, makeStroke, makeText, makeTextElement, presetShape, solid,
} from '../src/model/factory';
import type { Deck, SlideElement } from '../src/model/types';
import { capText, DeckError, LIMITS, usedAssets, validateDeck, visitImageRefs } from '../src/model/validate';

const PIC = 'a'.repeat(64), PIC2 = 'b'.repeat(64), FONT = 'c'.repeat(64), BG = 'd'.repeat(64), UNUSED = 'e'.repeat(64);

/** Uses every optional field of the model at least once. */
function fullDeck(): Deck {
  const text = makeText('สวัสดีครับ ที่นี่\nHello', { highlight: '#ffee00' }, { bullet: { type: 'number', format: 'a.' } }, {
    curve: { type: 'arc', amount: -40 }, fit: 'stretch',
    effects: {
      fill: { type: 'image', assetId: PIC2, fit: 'tile', opacity: 0.5 }, outline: { color: '@accent2', width: 2, hollow: true },
      shadow: { dx: 1, dy: 2, blur: 3, color: '#00000080' }, neon: { color: '#ff00ff', intensity: 0.7 }, glass: { tint: '#ffffff', opacity: 0.4, shine: 0.6 },
      echo: { dx: 4, dy: 4, count: 3, color: '@accent1' }, extrude: { depth: 12, angle: 45, color: '@text2' },
      glitch: { offset: 3, colorA: '#00ffff', colorB: '#ff0000' }, background: { color: '@bg2', padding: 6, radius: 4 },
    },
  });
  text.paragraphs[0].runs = [{ text: 'กำ\vน้ำ', style: { weight: 700, font: 'Uploaded Font', baseline: 'super' } }, { text: 'x', style: {} }];
  text.paragraphs[1].bullet = { type: 'char', char: '→' };
  const el = makeTextElement(text, 10, 20, 300, 80, {
    shadow: { dx: 1, dy: 1, blur: 4, spread: 2, color: '#00000040' }, glass: { blur: 10, tint: '#ffffff33', saturation: 1.4, edge: 0.5 }, blur: 1.5,
    blend: 'multiply', link: { type: 'url', url: 'https://koomean.com/?a=1#b' }, alt: 'บรรทัดแรก\nline two', stroke: makeStroke(), radius: 8,
  });
  const shape = makeShape({ kind: 'path', vw: 10, vh: 20, evenOdd: true, subpaths: [{ closed: true, nodes: [
    { x: 0, y: 0, hin: { x: -1, y: 0 }, hout: { x: 1, y: 0 }, smooth: true }, { x: 10, y: 20 }] }] }, 0, 0, 50, 50, {
    text: makeText('in shape'), stroke: makeStroke('@accent3', 3, { dash: 'dashdot', cap: 'square', join: 'bevel' }),
    fill: { type: 'linear', angle: 90, stops: [{ at: 0, color: '@accent1' }, { at: 1, color: 'transparent' }] },
  });
  const image = makeImage(PIC, 0, 0, 200, 100, { crop: { x: 0.1, y: 0, w: 0.8, h: 1 }, stroke: makeStroke() });
  const line = makeLine({ x: 0, y: 0 }, { x: 100, y: 0 }, { kind: 'curve', c1: { x: 10, y: 10 }, c2: { x: 20, y: 20 }, endHead: 'triangle' });
  const group = makeGroup([image, line], 100, 100, 300, 200);
  const second = makeSlide({ background: { type: 'image', assetId: BG, fit: 'cover', opacity: 1 } });
  const button = presetShape('star', 5, 5, 60, 60, { link: { type: 'slide', slideId: second.id }, fill: { type: 'radial', cx: 0.5, cy: 0.5, r: 0.7, stops: [{ at: 0.5, color: '#123456' }] } }, { points: 5, inner: 0.4 });
  const a1 = makeAnimation(el.id, { split: { by: 'letter', stagger: 40, order: 'center' }, origin: { x: 0, y: 1 }, options: { direction: 'left', amount: 1.2, color: '@accent1', loop: true } });
  const a2 = makeAnimation(shape.id, { cls: 'path', effect: 'path', start: { on: 'with', ref: a1.id }, delay: -100, easing: { type: 'bezier', p: [0.2, -0.5, 0.8, 1.5] },
    path: { nodes: [{ x: 0, y: 0 }, { x: 100, y: 50, hin: { x: 50, y: 0 } }], closed: false, orient: true }, repeat: { mode: 'until-next' } });
  const a3 = makeAnimation(image.id, { cls: 'keyframes', effect: 'keyframes', start: { on: 'after' }, easing: { type: 'spring', bounce: 0.4 }, repeat: { mode: 'until-slide-end' },
    tracks: [{ prop: 'x', keys: [{ at: 0, value: 0 }, { at: 1, value: 100, easing: 'bounceOut' }] }, { prop: 'fill', keys: [{ at: 0.5, value: '@accent4' }] }] });
  const a4 = makeAnimation(group.id, { start: { on: 'object', elementId: button.id }, easing: { type: 'steps', count: 6 }, cls: 'exit', after: 'hide' });
  const first = makeSlide({
    name: 'หน้าแรก', elements: [el, shape, group, button], animations: [a1, a2, a3, a4], notes: 'พูดช้า ๆ\nthen pause', hidden: true,
    transition: { type: 'morph', duration: 800, direction: 'in', easing: 'cubicInOut', autoAdvance: 2500 },
  });
  second.elements = [presetShape('rect', 0, 0, 10, 10, { morphKey: shape.morphKey, link: { type: 'action', action: 'last' } })];
  const meta = (id: string) => ({ id, kind: 'image' as const, mime: 'image/png', name: 'p.png', size: 10, w: 4, h: 3 });
  return makeDeck({
    title: 'งานนำเสนอ', slides: [first, second],
    assets: {
      [PIC]: meta(PIC), [PIC2]: meta(PIC2), [BG]: meta(BG), [UNUSED]: meta(UNUSED),
      [FONT]: { id: FONT, kind: 'font', mime: 'font/woff2', name: 'u.woff2', size: 5, family: 'Uploaded Font', weight: 700, italic: true },
    },
    settings: { loop: true, overlapClicks: true, showSlideNumbers: true, guides: [{ axis: 'x', at: 640 }, { axis: 'y', at: 360 }], grid: 20 },
  });
}

const code = (input: unknown): string | undefined => {
  try { validateDeck(input); return undefined; } catch (e) { if (e instanceof DeckError) return e.code; throw e; }
};
const withElements = (...elements: unknown[]): Deck => makeDeck({ slides: [makeSlide({ elements: elements as SlideElement[] })] });

describe('validateDeck', () => {
  it('returns a valid deck unchanged, with every optional field', () => {
    const deck = fullDeck();
    const before = JSON.stringify(deck);
    expect(validateDeck(deck)).toStrictEqual(deck);
    expect(validateDeck(JSON.parse(before))).toStrictEqual(deck);
    expect(JSON.stringify(deck)).toBe(before);
    expect(validateDeck(makeDeck())).toMatchObject({ title: '' });
  });

  it('refuses things that are not decks, and later versions', () => {
    for (const bad of [null, undefined, 1, 'x', [], {}, { format: 'pptx' }, { format: 'kslide', version: 1 }, { ...makeDeck(), version: 0 }]) expect(code(bad)).toBe('not-a-deck');
    expect(code({ ...makeDeck(), version: 2 })).toBe('newer-version');
  });

  it('drops unknown fields everywhere', () => {
    const deck = withElements({ ...presetShape('rect', 0, 0, 10, 10), onclick: 'alert(1)', style: 'x' }, { type: 'iframe', id: 'z', src: 'x' }) as Deck & { evil?: string };
    deck.evil = 'yes';
    const out = validateDeck(deck);
    expect(JSON.stringify(out)).not.toMatch(/evil|onclick|iframe|style":"x/);
    expect(out.slides[0].elements).toHaveLength(1);
  });

  it('replaces colours, fonts and links that could carry code', () => {
    const el = makeTextElement(makeText('x', { color: 'url(https://x.test/a)', font: "a'; } body { background: red" }), 0, 0, 10, 10, {
      fill: solid('red;background:url(x)'), link: { type: 'url', url: 'javascript:alert(1)' },
    });
    const deck = withElements(el);
    deck.theme.colors.accent1 = '@accent1';
    deck.theme.fonts.heading = 'x"; src: url(y)';
    const out = validateDeck(deck), got = out.slides[0].elements[0];
    expect(got.type === 'text' && got.text.style).toMatchObject({ color: '@text', font: '@body' });
    expect(got.link).toBeUndefined();
    expect(out.theme.colors.accent1).toMatch(/^#/);
    expect(out.theme.fonts.heading).toBe('IBM Plex Sans Thai');
    expect(JSON.stringify(out)).not.toMatch(/url\(|javascript/);
    for (const url of ['java\nscript:alert(1)', ' javascript:1', 'data:text/html,x', '//x.test', 'https://', 'vbscript:x']) {
      expect(validateDeck(withElements(presetShape('rect', 0, 0, 1, 1, { link: { type: 'url', url } }))).slides[0].elements[0].link).toBeUndefined();
    }
  });

  it('clamps numbers and replaces ones that are not finite', () => {
    const [el] = validateDeck(withElements(presetShape('rect', NaN, Infinity, -5, 1e99, { opacity: 7, rotation: 'x' as unknown as number }))).slides[0].elements;
    expect(el).toMatchObject({ x: 0, y: 0, w: 0.01, h: 1e6, opacity: 1, rotation: 0 });
  });

  it('gives duplicate and unusable ids new ones and moves references along', () => {
    const a = presetShape('rect', 0, 0, 1, 1, { id: 'same' }), b = presetShape('rect', 0, 0, 1, 1, { id: 'same' }), c = presetShape('rect', 0, 0, 1, 1, { id: 'bad id!' });
    const deck = withElements(a, b);
    deck.slides.push(makeSlide({
      id: deck.slides[0].id, elements: [{ ...a, link: { type: 'slide', slideId: deck.slides[0].id } }, c],
      animations: [makeAnimation('same', { id: 'dup' }), makeAnimation('bad id!', { id: 'dup', start: { on: 'with', ref: 'dup' } })],
    }));
    const out = validateDeck(deck);
    const ids = out.slides.flatMap(s => s.elements.map(e => e.id));
    expect(new Set(ids).size).toBe(4);
    expect(ids[0]).toBe('same');
    expect(new Set(out.slides.map(s => s.id)).size).toBe(2);
    const [first, second] = out.slides[1].animations;
    expect([first.target, second.target]).toEqual([ids[2], ids[3]]);
    expect(second.start).toEqual({ on: 'with', ref: first.id });
    expect(out.slides[1].elements[0].link).toEqual({ type: 'slide', slideId: out.slides[0].id });
    expect(validateDeck(out)).toStrictEqual(out);
  });

  it('repairs dangling references', () => {
    const el = presetShape('rect', 0, 0, 1, 1, { link: { type: 'slide', slideId: 'gone' }, morphKey: 'k' }), twin = presetShape('rect', 0, 0, 1, 1, { morphKey: 'k' });
    const deck = withElements(el, twin);
    const lost = makeAnimation('nobody');
    deck.slides[0].animations = [lost, makeAnimation(el.id, { start: { on: 'after', ref: lost.id } }), makeAnimation(el.id, { id: 'me', start: { on: 'with', ref: 'me' } }),
      makeAnimation(el.id, { start: { on: 'object', elementId: 'nobody' } })];
    const slide = validateDeck(deck).slides[0];
    expect(slide.animations.map(a => a.start)).toEqual([{ on: 'after' }, { on: 'with' }, { on: 'click' }]);
    expect(slide.elements[0].link).toBeUndefined();
    expect(slide.elements.map(e => e.morphKey)).toEqual(['k', twin.id]);
  });

  it('keeps unknown effects by name but not as free text', () => {
    const el = presetShape('rect', 0, 0, 1, 1);
    const deck = withElements(el);
    deck.slides[0].animations = [makeAnimation(el.id, { effect: 'fromTheFuture' }), makeAnimation(el.id, { effect: 'a b<c>', cls: 'emphasis', options: JSON.parse('{"__proto__":1,"ok":"@accent1","bad":"url(x)"}') })];
    const [a, b] = validateDeck(deck).slides[0].animations;
    expect(a.effect).toBe('fromTheFuture');
    expect(b.effect).toBe('pulse');
    expect(b.options).toEqual({ ok: '@accent1' });
  });

  it('refuses decks over the limits', () => {
    const many = <T,>(n: number, make: (i: number) => T) => Array.from({ length: n }, (_, i) => make(i));
    expect(code(makeDeck({ slides: many(LIMITS.slides + 1, () => makeSlide()) }))).toBe('too-large');
    const el = presetShape('rect', 0, 0, 1, 1);
    expect(code(withElements(...many(LIMITS.elementsPerSlide, i => ({ ...el, id: `e${i}`, morphKey: `e${i}` }))))).toBeUndefined();
    expect(code(withElements(...many(LIMITS.elementsPerSlide + 1, () => el)))).toBe('too-large');
    const slide = makeSlide({ elements: [el], animations: many(LIMITS.animationsPerSlide + 1, () => makeAnimation(el.id)) });
    expect(code(makeDeck({ slides: [slide] }))).toBe('too-large');
    const nodes = many(LIMITS.pathNodes / 2 + 1, () => ({ x: 0, y: 0 }));
    expect(code(withElements(makeShape({ kind: 'path', vw: 1, vh: 1, subpaths: [{ closed: true, nodes }, { closed: true, nodes }] }, 0, 0, 1, 1)))).toBe('too-large');
    const nest = (depth: number): SlideElement => (depth ? makeGroup([nest(depth - 1)], 0, 0, 1, 1) : presetShape('rect', 0, 0, 1, 1));
    expect(code(withElements(nest(8)))).toBeUndefined();
    expect(code(withElements(nest(9)))).toBe('too-deep');
  });

  it('keeps only assets of allowed kinds under a proper hash', () => {
    const deck = fullDeck(), any = deck.assets as Record<string, unknown>;
    any['../../x'] = { ...deck.assets[PIC] };
    any['f'.repeat(64)] = { ...deck.assets[PIC], mime: 'text/html' };
    any['1'.repeat(64)] = { ...deck.assets[PIC], kind: 'font' };
    expect(Object.keys(validateDeck(deck).assets).sort()).toEqual([PIC, PIC2, FONT, BG, UNUSED].sort());
  });

  it('cleans text without splitting Thai', () => {
    const [el] = validateDeck(withElements(makeTextElement(makeText('ก\u0000ี่\ud800a'), 0, 0, 1, 1))).slides[0].elements;
    expect(el.type === 'text' && el.text.paragraphs[0].runs[0].text).toBe('กี่\ufffda');
    expect(capText('ที่นี่', 4)).toBe('ที่');
    expect(capText('ที่นี่', 3)).toBe('ที่');
    expect(capText('ที่นี่', 2)).toBe('');
    expect(capText('👨‍👩‍👧x', 5)).toBe('');
    const title = 'น้ำ'.repeat(200);
    const out = validateDeck({ ...makeDeck(), title }).title;
    expect(title.startsWith(out)).toBe(true);
    expect(out.length % 3).toBe(0);
  });

  it('turns line breaks inside a run into soft breaks and fills in empty text', () => {
    const el = makeTextElement(makeText('a'), 0, 0, 1, 1);
    el.text.paragraphs[0].runs[0].text = 'a\r\nb\nc';
    const [got, blank] = validateDeck(withElements(el, { type: 'text' })).slides[0].elements;
    expect(got.type === 'text' && got.text.paragraphs[0].runs[0].text).toBe('a\vb\vc');
    expect(blank.type === 'text' && blank.text.paragraphs).toHaveLength(1);
  });
});

describe('usedAssets', () => {
  it('finds pictures in elements, paints and backgrounds, and fonts by family', () => {
    expect([...usedAssets(fullDeck())].sort()).toEqual([PIC, PIC2, BG, FONT].sort());
  });
  it('works on a frozen deck and lets references be replaced', () => {
    const deck = fullDeck();
    Object.freeze(deck.slides[1].background);
    usedAssets(deck);
    const copy = structuredClone(deck);
    visitImageRefs(copy, holder => { holder.assetId = UNUSED; });
    expect([...usedAssets(copy)].sort()).toEqual([UNUSED, FONT].sort());
  });
});

describe('fuzz', () => {
  // Deterministic, so a failure can be repeated.
  function random(seed: number) {
    return () => { seed = (seed + 0x6d2b79f5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  }
  const junk: unknown[] = [null, undefined, true, 0, -1, NaN, Infinity, 1e308, '', 'x', '__proto__', 'constructor', '\ud800', 'url(x)', '@accent1', 'image', 'group', 'path', [], {}, [[]],
    [null], { type: 'group', children: [] }, { type: 'image' }, { toString: 1 }, { x: {} }, 'ก'.repeat(400), () => 1, 10n, Symbol('s'), new Date(0), new Map()];
  type Node = Record<string, unknown> | unknown[];
  const isNode = (v: unknown): v is Node => typeof v === 'object' && v !== null;

  function mutate(root: Node, rnd: () => number): void {
    let node = root;
    for (let depth = Math.floor(rnd() * 9); depth > 0; depth--) {
      const children = Object.values(node).filter(isNode);
      if (!children.length) break;
      node = children[Math.floor(rnd() * children.length)];
    }
    const target = node as Record<string, unknown>, keys = Object.keys(target);
    if (!keys.length) return;
    const key = keys[Math.floor(rnd() * keys.length)], other = keys[Math.floor(rnd() * keys.length)], how = rnd();
    if (how < 0.2) delete target[key];
    else if (how < 0.35) target[key] = target[other];
    else if (how < 0.45 && Array.isArray(node)) node.push(node[0]);
    else target[key] = junk[Math.floor(rnd() * junk.length)];
  }

  it('never throws anything but DeckError and always settles in one pass', () => {
    const base = fullDeck();
    let accepted = 0;
    for (let seed = 1; seed <= 3000; seed++) {
      const rnd = random(seed), deck = structuredClone(base);
      for (let n = 1 + Math.floor(rnd() * 12); n > 0; n--) mutate(deck as unknown as Node, rnd);
      let out: Deck;
      try { out = validateDeck(deck); } catch (e) { if (!(e instanceof DeckError)) throw new Error(`seed ${seed}`, { cause: e }); continue; }
      accepted++;
      expect(validateDeck(out), `seed ${seed}`).toStrictEqual(out);
      expect(validateDeck(JSON.parse(JSON.stringify(out))), `seed ${seed}`).toEqual(out);
      usedAssets(out);
    }
    expect(accepted).toBeGreaterThan(1500);
  });
});

describe('blurs on something many times larger than a slide', () => {
  const soft = { shadow: { dx: 0, dy: 0, blur: 90, spread: 0, color: '#000000' }, glass: { blur: 40, tint: '#ffffff33', saturation: 1, edge: 0 }, blur: 60 };
  const read = (el: SlideElement): SlideElement => validateDeck(makeDeck({ slides: [makeSlide({ elements: [el] })] })).slides[0].elements[0];
  const vast = 20_000;
  it.each<[string, SlideElement]>([
    ['a shape', presetShape('rect', 0, 0, vast, vast, soft)],
    ['a line with a small box', { ...makeLine({ x: 0, y: 0 }, { x: vast, y: vast }, soft), w: 5, h: 5 }],
    ['a small group around it', { ...makeGroup([presetShape('rect', 0, 0, vast, vast)], 0, 0, 10, 10), ...soft }],
    ['a group around a group around a line', { ...makeGroup([{ ...makeGroup([{ ...makeLine({ x: 0, y: 0 }, { x: vast, y: vast }), w: 5, h: 5 }], 0, 0, 10, 10) }], 0, 0, 10, 10), ...soft }],
    ['letters in a box without a width', makeTextElement(makeText('A'.repeat(300), { size: 3000 }, {}, { effects: { shadow: { dx: 0, dy: 0, blur: 90, color: '#000000' }, neon: { color: '#ff0000', intensity: 1 } } }), 0, 0, 0.01, 0.01, soft)],
    ['letters that run out of their box', makeTextElement(makeText('A'.repeat(300), { size: 3000 }, {}, { effects: { shadow: { dx: 0, dy: 0, blur: 90, color: '#000000' }, neon: { color: '#ff0000', intensity: 1 } } }), 0, 0, 50, 50, soft)],
    ['a picture', makeImage(PIC, 0, 0, vast, vast, { ...soft, filters: { ...makeImage(PIC, 0, 0, 1, 1).filters, blur: 50 } })],
  ])('are left out: %s', (_name, el) => {
    const got = read(el);
    expect([got.blur, got.shadow?.blur, got.glass?.blur]).toEqual([undefined, 0, 0]);
    if (got.type === 'image') expect(got.filters.blur).toBe(0);
    if (got.type === 'text') expect([got.text.effects.shadow?.blur, got.text.effects.neon]).toEqual([0, undefined]);
  });
  it('do not come back through an animation', () => {
    const tracks = (el: SlideElement) => validateDeck(makeDeck({ slides: [makeSlide({ elements: [el], animations: [makeAnimation(el.id, { cls: 'keyframes', effect: 'keyframes', tracks: [{ prop: 'blur', keys: [{ at: 0, value: 40 }] }, { prop: 'x', keys: [{ at: 0, value: 40 }] }] })] })] })).slides[0].animations[0].tracks!.map(t => t.prop);
    expect(tracks(presetShape('rect', 0, 0, vast, vast))).toEqual(['x']);
    expect(tracks(presetShape('rect', 0, 0, 500, 500))).toEqual(['blur', 'x']);
  });
  it('do not come back through an effect', () => {
    const at: EffectCtx = { box: { x: 0, y: 0, w: 100, h: 100 }, slide: { w: 1280, h: 720 }, options: {}, color: c => c, index: 0, count: 1 };
    const blurring = Object.values(EFFECTS).filter(e => [0, 0.1, 0.5, 0.9].some(p => e.frame(p, at).blur));
    expect(blurring.length).toBeGreaterThan(0);
    const kept = (side: number) => blurring.map(({ cls, id }) => { const el = presetShape('rect', 0, 0, side, side); return validateDeck(makeDeck({ slides: [makeSlide({ elements: [el], animations: [makeAnimation(el.id, { cls, effect: id })] })] })).slides[0].animations[0].effect; });
    expect(kept(vast)).toEqual(blurring.map(e => (e.cls === 'emphasis' ? 'pulse' : 'fade')));
    expect(kept(500)).toEqual(blurring.map(e => e.id));
  });
  it('stay on everything of an ordinary size', () => {
    for (const el of [presetShape('rect', 0, 0, 2560, 1440, soft), makeLine({ x: 0, y: 0 }, { x: 2000, y: 900 }, soft), makeTextElement(makeText('ข้อความ '.repeat(300), { size: 40 }), 0, 0, 900, 900, soft)]) {
      expect(read(el)).toMatchObject(soft);
    }
  });
});
