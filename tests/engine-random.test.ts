import { describe, expect, it } from 'vitest';
import { buildTimeline, evaluate, headAt } from '../src/engine/timeline';
import { makeAnimation, makeDeck, makeShape, makeSlide, RECT } from '../src/model/factory';
import type { Animation, AnimStart, Slide } from '../src/model/types';
import { PlayController } from '../src/player/controller';
import { isMoving, timelineOf } from '../src/player/timelines';

/** The same numbers on every run, so a failure can be looked into. */
function dice(seed: number) {
  const next = () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  return { next, pick: <T>(list: readonly T[]): T => list[Math.floor(next() * list.length)] };
}
type Dice = ReturnType<typeof dice>;

const IDS = ['a', 'b', 'button'], RUNS = 2500;
const CLASSES = ['entrance', 'exit', 'emphasis', 'path', 'keyframes'] as const;
const EFFECTS = { entrance: 'fade', exit: 'fadeOut', emphasis: 'colorFill', path: 'path', keyframes: 'keyframes' };

/** A slide whose effects refer to each other, start early or late, and all work on the same two elements. */
function randomSlide({ next, pick }: Dice, { loops, objects }: { loops: boolean; objects: boolean }): Slide {
  const animations = Array.from({ length: 2 + Math.floor(next() * 5) }, (_, i): Animation => {
    const cls = pick(CLASSES), on = pick(objects ? ['click', 'with', 'after', 'object'] as const : ['click', 'with', 'after', 'with'] as const);
    const ref = i && next() < 0.4 ? { ref: `n${Math.floor(next() * i)}` } : {};
    const start: AnimStart = on === 'click' ? { on } : on === 'object' ? { on, elementId: 'button' } : { on, ...ref };
    return makeAnimation(pick(['a', 'b']), {
      id: `n${i}`, cls, effect: cls === 'emphasis' ? pick(['colorFill', 'pulse']) : EFFECTS[cls], start, easing: 'linear',
      delay: pick([0, 0, 200, 700, 1500, -300, -900]), duration: pick([0, 300, 800]), after: pick(['hold', 'hold', 'hold', 'reset', 'hide'] as const),
      repeat: loops && next() < 0.4 ? { mode: pick(['until-next', 'until-slide-end'] as const) } : { mode: 'count', count: pick([1, 1, 2]) },
      options: cls === 'emphasis' ? { color: pick(['#ff0000', '#00ff00', '#0000ff']) } : {},
      ...(cls === 'path' ? { path: { nodes: [{ x: 0, y: 0 }, { x: Math.floor(next() * 100), y: 7 }], closed: false, orient: false } } : {}),
      ...(cls === 'keyframes' ? { tracks: [{ prop: 'fill', keys: [{ at: 1, value: pick(['#123456', '#654321']) }] }, { prop: 'x', keys: [{ at: 0, value: 0 }, { at: 1, value: Math.floor(next() * 90) }] }] } : {}),
    });
  });
  return makeSlide({ elements: IDS.map(id => makeShape(RECT, 100, 100, 100, 100, { id, morphKey: id })), animations });
}
const looks = (frames: ReturnType<typeof evaluate>): string => IDS.map(id => { const f = frames.get(id); return f && !f.visible ? 'hidden' : JSON.stringify(f); }).join('\n');
const told = (slide: Slide, ...more: unknown[]): string => JSON.stringify([...more, slide.animations.map(a => [a.id, a.target, a.effect, a.start, a.delay, a.duration, a.repeat, a.after])]);

describe('random slides', () => {
  it('end the same whether each step was played out or cut short', () => {
    const d = dice(1), wrong: string[] = [];
    for (let run = 0; run < RUNS; run++) {
      const slide = randomSlide(d, { loops: false, objects: false }), deck = makeDeck({ slides: [slide] }), tl = buildTimeline(slide);
      const slow: number[] = [], fast: number[] = [];
      let s = 0, f = 0;
      for (const { duration } of tl.steps) { slow.push(s); fast.push(f); s += duration + 100; f += d.next() < 0.7 ? duration * d.next() : duration + 50; }
      const end = (starts: number[]) => looks(evaluate(tl, slide, deck, { now: 1e6, starts, sequences: {} }));
      if (end(slow) !== end(fast)) wrong.push(told(slide, fast));
    }
    expect(wrong).toEqual([]);
  });

  it('look the same in the preview and in the show', () => {
    const d = dice(5), wrong: string[] = [];
    for (let run = 0; run < RUNS; run++) {
      const slide = randomSlide(d, { loops: false, objects: false }), deck = makeDeck({ slides: [slide] });
      let now = 0;
      const c = new PlayController(deck, { now: () => now }), step = Math.floor(d.next() * c.timeline.steps.length), ms = d.pick([0, 50, 150, 400, 700, 1300, 2500]);
      // Every step but the last is cut short, which must not show.
      for (let i = 0; i < step; i++) { now += 3000 * d.next(); c.tick(); c.next(); }
      now += ms;
      if (looks(evaluate(c.timeline, slide, deck, c.head())) !== looks(evaluate(c.timeline, slide, deck, headAt(c.timeline, step, ms)))) wrong.push(told(slide, step, ms));
    }
    expect(wrong).toEqual([]);
  });

  it('stand still once the show stops drawing them', () => {
    const d = dice(7), wrong: string[] = [];
    for (let run = 0; run < RUNS; run++) {
      const slide = randomSlide(d, { loops: true, objects: true }), deck = makeDeck({ slides: [slide] }), overlap = run % 3 > 0;
      deck.settings.overlapClicks = overlap;
      let now = 5000;
      const c = new PlayController(deck, { now: () => now }), tl = timelineOf(slide);
      const at = (time: number) => looks(evaluate(tl, slide, deck, c.head(undefined, time)));
      for (let turn = 0; turn < 6; turn++) {
        const act = d.pick(['next', 'next', 'previous', 'press', 'wait'] as const);
        if (act === 'next' && c.step < c.stepCount) c.next();
        if (act === 'previous' && c.step > 0) c.previous();
        if (act === 'press') c.trigger('button');
        now += d.next() * (act === 'wait' ? 2500 : 400);
        if (isMoving(tl, c.head(), overlap)) continue;
        if ([16, 100, 350, 700, 1500, 4000].some(later => at(now + later) !== at(now))) { wrong.push(told(slide, overlap)); break; }
      }
    }
    expect(wrong).toEqual([]);
  });
});
