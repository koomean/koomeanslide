import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { elementBounds, walk } from '../src/model/transform';
import type { Deck, Slide, SlideElement } from '../src/model/types';
import { LIMITS, validateDeck } from '../src/model/validate';
import { SLIDE_LAYOUTS } from '../src/home/layouts';
import { BUILTIN_TEMPLATES } from '../src/home/templates/builtin';
import { settle, startsAt } from '../src/home/templates/steps';
import { makeAnimation, makeDeck } from '../src/model/factory';
import { timelineOf } from '../src/player/timelines';
import { roughMeasurer, setMeasurer } from '../src/render/text/measure';
import { setLang, type Lang } from '../src/ui/i18n';

beforeAll(() => {
  vi.stubGlobal('localStorage', { getItem: () => null, setItem: () => {} });
  vi.stubGlobal('document', { documentElement: { lang: '' } });
  setMeasurer(roughMeasurer);
});
afterEach(() => setLang('en'));

const inLang = <T>(lang: Lang, build: () => T): T => { setLang(lang); return build(); };
const plain = (deck: Deck): unknown => JSON.parse(JSON.stringify(deck));
const all = (slide: Slide): SlideElement[] => { const out: SlideElement[] = []; walk(slide.elements, el => { out.push(el); }); return out; };
const depth = (els: readonly SlideElement[]): number => Math.max(0, ...els.map(e => (e.type === 'group' ? 1 + depth(e.children) : 0)));
const words = (deck: Deck): string => deck.slides.flatMap(all).flatMap(e => ((e.type === 'text' || e.type === 'shape') && e.text ? e.text.paragraphs.flatMap(p => p.runs.map(r => r.text)) : [])).join(' ');

describe.each(['en', 'th'] as const)('built-in templates (%s)', lang => {
  it.each(BUILTIN_TEMPLATES.map(tpl => [tpl.id, tpl] as const))('%s is a sound deck', (_id, tpl) => {
    const deck = inLang(lang, tpl.build);
    expect(deck.slides.length).toBeGreaterThanOrEqual(4);
    expect(deck.slides.length).toBeLessThanOrEqual(7);
    // What the validator gives back is what went in: nothing was clamped, renamed or dropped.
    expect(plain(validateDeck(plain(deck)))).toEqual(plain(deck));
    for (const slide of deck.slides) {
      const els = all(slide), keys = slide.elements.flatMap(e => (e.morphKey ? [e.morphKey] : []));
      expect(els.length).toBeLessThan(LIMITS.elementsPerSlide / 2);
      expect(slide.animations.length).toBeLessThan(LIMITS.animationsPerSlide / 2);
      expect(depth(slide.elements)).toBeLessThanOrEqual(LIMITS.groupDepth);
      expect(new Set(keys).size).toBe(keys.length);
      const ids = new Set(els.map(e => e.id));
      for (const a of slide.animations) {
        expect(ids.has(a.target)).toBe(true);
        if (a.start.on === 'object') expect(ids.has(a.start.elementId)).toBe(true);
      }
    }
  });
  it('is written in one language', () => {
    for (const tpl of BUILTIN_TEMPLATES) expect(/[฀-๿]/.test(words(inLang(lang, tpl.build)))).toBe(lang === 'th');
  });
});

describe('built-in templates', () => {
  it('have their own id, label and look', () => {
    expect(new Set(BUILTIN_TEMPLATES.map(b => b.id)).size).toBe(BUILTIN_TEMPLATES.length);
    for (const { label, group } of BUILTIN_TEMPLATES) for (const l of [label, group]) { expect(l.en).toBeTruthy(); expect(l.th).toMatch(/[฀-๿]/); }
    const looks = BUILTIN_TEMPLATES.map(b => JSON.stringify(b.build().theme.colors));
    expect(new Set(looks).size).toBe(looks.length);
  });
  it('are new decks each time', () => {
    for (const { build } of BUILTIN_TEMPLATES) {
      const a = build(), b = build(), ids = new Set(a.slides.flatMap(s => [s.id, ...all(s).map(e => e.id), ...s.animations.map(x => x.id)]));
      expect(a.id).not.toBe(b.id);
      expect(b.slides.flatMap(s => [s.id, ...all(s).map(e => e.id), ...s.animations.map(x => x.id)]).some(id => ids.has(id))).toBe(false);
    }
  });
  it('never keep anyone waiting for something to appear', () => {
    for (const { id, build } of BUILTIN_TEMPLATES) {
      build().slides.forEach((slide, i) => {
        const [opening] = timelineOf(slide).steps, last = Math.max(0, ...opening.items.filter(x => x.anim.cls === 'entrance').map(x => x.end));
        expect(last, `${id}, slide ${i + 1}`).toBeLessThanOrEqual(4000);
      });
    }
  });
  it('show the battle with more than forty units on the move at once', () => {
    const deck = BUILTIN_TEMPLATES[0].build();
    const busiest = Math.max(...deck.slides.flatMap(s => timelineOf(s).steps.map(step => {
      const moves = step.items.filter(x => x.anim.cls === 'path');
      return Math.max(0, ...moves.map(m => new Set(moves.filter(o => o.start <= m.start && o.end > m.start).map(o => o.anim.target)).size));
    })));
    expect(BUILTIN_TEMPLATES[0].id).toBe('austerlitz');
    expect(busiest).toBeGreaterThanOrEqual(40);
    expect(deck.slides.every(s => s.notes.length > 40)).toBe(true);
  });
});

describe('animations placed by time', () => {
  const anim = (id: string, over = {}) => makeAnimation('el', { id, start: { on: 'with' }, delay: 0, duration: 100, ...over });
  const startsOf = (list: ReturnType<typeof anim>[]) => {
    const slide: Slide = { ...makeDeck({}).slides[0], elements: [{ ...SLIDE_LAYOUTS[0].build(makeDeck({})).elements[0], id: 'el' }], animations: list };
    return timelineOf(slide).steps.map(s => Object.fromEntries(s.items.map(i => [i.anim.id, i.start])));
  };
  it('begin at that time after their step, in any order', () => {
    const [a, b, c, d] = [anim('a'), anim('b'), anim('c'), anim('d', { delay: 50 })];
    startsAt(a, 300); startsAt(b, 100); startsAt(c, 200);
    expect(startsOf(settle([a, b, c, d]))).toEqual([{ a: 300, b: 100, c: 200, d: 250 }]);
  });
  it('leave the ones before and after a click where they are', () => {
    const [a, b, click, c, d] = [anim('a', { delay: 40 }), anim('b'), anim('click', { start: { on: 'click' } }), anim('c'), anim('d', { start: { on: 'after' }, delay: 10 })];
    startsAt(b, 10); startsAt(c, 500);
    expect(startsOf(settle([a, b, click, c, d]))).toEqual([{ a: 40, b: 10 }, { click: 0, c: 500, d: 610 }]);
  });
  it('change nothing where no time is given', () => {
    const list = [anim('a'), anim('b', { delay: 20 })];
    expect(settle(list)).toEqual(list);
  });
});

describe('slide layouts', () => {
  const SIZES = [[1280, 720], [960, 720], [720, 1280], [1080, 1080], [794, 1123], [1920, 1080], [400, 300]] as const;
  it('are about a dozen, each with a name in both languages', () => {
    expect(SLIDE_LAYOUTS.length).toBeGreaterThanOrEqual(12);
    expect(new Set(SLIDE_LAYOUTS.map(l => l.id)).size).toBe(SLIDE_LAYOUTS.length);
    expect(SLIDE_LAYOUTS.some(l => l.id === 'blank' && !l.build(makeDeck({})).elements.length)).toBe(true);
  });
  it.each(SIZES)('stay inside a slide of %i x %i and pass the validator', (w, h) => {
    for (const lang of ['en', 'th'] as const) for (const theme of [makeDeck({}).theme, ...BUILTIN_TEMPLATES.slice(1, 4).map(b => b.build().theme)]) {
      const look = { size: { w, h }, theme }, deck = makeDeck({ ...look, slides: inLang(lang, () => SLIDE_LAYOUTS.map(l => l.build(look))) });
      expect(plain(validateDeck(plain(deck)))).toEqual(plain(deck));
      deck.slides.forEach((slide, i) => slide.elements.forEach(el => {
        const b = elementBounds(el), where = `${SLIDE_LAYOUTS[i].id} ${lang}`;
        expect(b.x, where).toBeGreaterThanOrEqual(-0.5);
        expect(b.y, where).toBeGreaterThanOrEqual(-0.5);
        expect(b.x + b.w, where).toBeLessThanOrEqual(w + 0.5);
        expect(b.y + b.h, where).toBeLessThanOrEqual(h + 0.5);
      }));
    }
  });
});
