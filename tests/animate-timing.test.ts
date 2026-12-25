import { describe, expect, it } from 'vitest';
import type { Animation, AnimStart, Id, Slide } from '../src/model/types';
import { makeAnimation, makeSlide, presetShape } from '../src/model/factory';
import { buildTimeline } from '../src/engine';
import { readTiming, shownDelays } from '../src/editor/animate/timing';
import {
  cascade, cascadeRanks, duplicateAnims, insertAnims, moveInList, moveStep, NEW_CLICK, pasteAnims, removeAnims, retime, setShownDelay, setStartTime, setStartType, setStep,
} from '../src/editor/animate/moves';

const shape = (id: Id, x = 0) => presetShape('rect', x, 0, 100, 100, { id });
const anim = (id: Id, start: AnimStart, over: Partial<Animation> = {}): Animation => makeAnimation('e1', { id, start, duration: 1000, ...over });
const slideOf = (animations: Animation[], elements = ['e1', 'e2', 'e3', 'e4'].map((id, i) => shape(id, i * 100))): Slide => makeSlide({ elements, animations });
const after = (slide: Slide, animations: Animation[]): Slide => ({ ...slide, animations });

/** "step:start-end" of every animation, by id. */
function plays(slide: Slide): Record<Id, string> {
  const t = readTiming(slide);
  return Object.fromEntries(t.slots.map(s => [s.anim.id, `${s.track}:${Math.round(s.start)}-${Math.round(s.end)}`]));
}
const order = (animations: Animation[]) => animations.map(a => a.id).join('');
const kinds = (animations: Animation[]) => Object.fromEntries(animations.map(a => [a.id, a.start.on]));

describe('readTiming', () => {
  it('reads steps, objects and what each animation waits for', () => {
    const t = readTiming(slideOf([
      anim('a', { on: 'with' }), anim('b', { on: 'click' }), anim('c', { on: 'after' }), anim('d', { on: 'object', elementId: 'e2' }), anim('e', { on: 'with' }), anim('f', { on: 'after', ref: 'a' }),
    ]));
    expect(t.slots.map(s => s.track)).toEqual(['m0', 'm1', 'm1', 'o:e2:0', 'o:e2:0', 'm0']);
    expect(t.slots.map(s => s.dep)).toEqual([-1, -1, 1, -1, 3, 0]);
    expect(t.slots.map(s => s.implicit)).toEqual([false, false, true, false, true, false]);
  });

  it('agrees with the engine on every reference, circles included', () => {
    const random = seeded(7);
    for (let round = 0; round < 400; round++) {
      const slide = randomSlide(random, true);
      for (const s of readTiming(slide).slots) {
        const { delay, start } = s.anim, dep = s.dep < 0 ? undefined : readTiming(slide).slots[s.dep];
        const base = !dep ? 0 : start.on === 'after' ? dep.end : dep.start;
        expect(s.start).toBeCloseTo(Math.max(0, base + delay), 6);
        if (dep) expect(dep.track).toBe(s.track);
      }
    }
  });

  it('shows "with previous" delays from where the group begins', () => {
    const t = readTiming(slideOf([anim('a', { on: 'click' }, { delay: 200 }), anim('b', { on: 'with' }, { delay: 300 }), anim('c', { on: 'with' }, { delay: -500 }), anim('d', { on: 'after' }, { delay: 40 })]));
    expect(shownDelays(t)).toEqual([200, 500, 0, 40]);
  });
});

describe('time', () => {
  const chain = slideOf([anim('a', { on: 'click' }), anim('b', { on: 'with' }, { delay: 500 }), anim('c', { on: 'with' }), anim('d', { on: 'after' }), anim('e', { on: 'with', ref: 'b' })]);
  it('leaves "with previous" neighbours alone and takes followers along', () => {
    expect(plays(chain)).toEqual({ a: 'm1:0-1000', b: 'm1:500-1500', c: 'm1:500-1500', d: 'm1:1500-2500', e: 'm1:500-1500' });
    const moved = after(chain, setStartTime(chain, 'b', 800));
    expect(plays(moved)).toEqual({ a: 'm1:0-1000', b: 'm1:800-1800', c: 'm1:500-1500', d: 'm1:1500-2500', e: 'm1:800-1800' });
    expect(plays(after(chain, setStartTime(chain, 'c', 700))).d).toBe('m1:1700-2700');
  });
  it('moves a chain that is dragged as a whole once, not twice', () => {
    const moved = after(chain, retime(chain, new Map([['c', { start: 600 }], ['d', { start: 1600 }]])));
    expect(plays(moved)).toEqual({ a: 'm1:0-1000', b: 'm1:500-1500', c: 'm1:600-1600', d: 'm1:1600-2600', e: 'm1:500-1500' });
  });
  it('stretches passes, repeats and reverse, and pushes what comes after', () => {
    const slide = slideOf([anim('a', { on: 'click' }, { autoReverse: true, repeat: { mode: 'count', count: 2 } }), anim('b', { on: 'after' })]);
    expect(plays(after(slide, retime(slide, new Map([['a', { duration: 500 }]]))))).toEqual({ a: 'm1:0-2000', b: 'm1:2000-3000' });
  });
  it('never starts before the step', () => expect(plays(after(chain, setStartTime(chain, 'b', -400))).b).toBe('m1:0-1000'));
  it('sets shown delays without touching the neighbours', () => {
    const next = after(chain, setShownDelay(chain, ['b'], 900));
    expect(shownDelays(readTiming(next))).toEqual([0, 900, 500, 0, 0]);
    expect(plays(next).c).toBe('m1:500-1500');
  });
});

describe('steps', () => {
  const base = slideOf([
    anim('a', { on: 'with' }), anim('b', { on: 'click' }), anim('c', { on: 'with' }, { delay: 200 }), anim('d', { on: 'after' }), anim('e', { on: 'click' }), anim('f', { on: 'with' }, { delay: 100 }),
  ]);
  it('hands the click to the next one when the first of a step leaves', () => {
    const next = setStep(base, ['b'], 2);
    expect(plays(after(base, next))).toEqual({ a: 'm0:0-1000', b: 'm2:0-1000', c: 'm1:200-1200', d: 'm1:1200-2200', e: 'm2:0-1000', f: 'm2:100-1100' });
    expect(kinds(next)).toEqual({ a: 'with', b: 'with', c: 'click', d: 'after', e: 'click', f: 'with' });
  });
  it('adds and removes clicks', () => {
    expect(plays(after(base, setStep(base, ['f'], 9)))).toMatchObject({ e: 'm2:0-1000', f: 'm3:100-1100' });
    expect(plays(after(base, setStep(base, ['f'], { before: 1 })))).toMatchObject({ a: 'm0:0-1000', f: 'm1:100-1100', b: 'm2:0-1000', e: 'm3:0-1000' });
    expect(plays(after(base, setStep(base, ['e', 'f'], 1)))).toEqual({ a: 'm0:0-1000', b: 'm1:0-1000', c: 'm1:200-1200', d: 'm1:1200-2200', e: 'm1:0-1000', f: 'm1:100-1100' });
  });
  it('fills an automatic step that was empty', () => {
    const slide = slideOf([anim('a', { on: 'click' }), anim('b', { on: 'with' }), anim('c', { on: 'click' })]);
    const next = setStep(slide, ['b'], 0, new Map([['b', 250]]));
    expect(plays(after(slide, next))).toEqual({ b: 'm0:250-1250', a: 'm1:0-1000', c: 'm2:0-1000' });
    expect(order(next)).toBe('bac');
  });
  it('moves to and from the click on an object', () => {
    const next = after(base, setStep(base, ['d'], { object: 'e3', step: 0 }));
    expect(plays(next)).toMatchObject({ d: 'o:e3:0:1200-2200', c: 'm1:200-1200' });
    expect(next.animations.find(a => a.id === 'd')!.start).toEqual({ on: 'object', elementId: 'e3' });
    expect(plays(after(base, setStep(next, ['d'], 1)))).toEqual(plays(base));
  });
  it('keeps references to an animation that moves along', () => {
    const slide = slideOf([anim('a', { on: 'click' }), anim('b', { on: 'after', ref: 'a' }, { delay: 50 }), anim('c', { on: 'click' })]);
    const next = setStep(slide, ['a', 'b'], 2);
    expect(plays(after(slide, next))).toEqual({ c: 'm1:0-1000', a: 'm1:0-1000', b: 'm1:1050-2050' });
    expect(next.find(a => a.id === 'b')!.start).toEqual({ on: 'after', ref: 'a' });
  });
  it('swaps whole clicks', () => {
    const next = moveStep(base, 2, 1);
    expect(plays(after(base, next))).toEqual({ a: 'm0:0-1000', e: 'm1:0-1000', f: 'm1:100-1100', b: 'm2:0-1000', c: 'm2:200-1200', d: 'm2:1200-2200' });
  });

  it('never disturbs the others, whatever is moved where', () => {
    const random = seeded(21);
    for (let round = 0; round < 3000; round++) {
      const slide = randomSlide(random, round % 3 === 0), before = readTiming(slide);
      const ids = slide.animations.filter(() => random() < 0.3).map(a => a.id);
      if (!ids.length) continue;
      const steps = before.tl.steps.length, r = random();
      const to = r < 0.5 ? Math.floor(random() * (steps + 1)) : r < 0.8 ? { before: 1 + Math.floor(random() * steps) } : { object: 'e4', step: 9 };
      // Staying in the step is a change of time, and followers go along with that.
      if (ids.every(id => before.byId.get(id)!.track === `m${String(to)}`)) continue;
      const starts = new Map(ids.map(id => [id, Math.floor(random() * 30) * 100]));
      check(slide, setStep(slide, ids, to, starts), new Set(ids), starts);
    }
  });
});

describe('start types', () => {
  const base = slideOf([anim('a', { on: 'click' }), anim('b', { on: 'with' }, { delay: 300 }), anim('c', { on: 'with' }, { delay: -200 }), anim('d', { on: 'click' })]);
  it('takes what comes below along when a click is added or removed', () => {
    const split = after(base, setStartType(base, ['b'], { on: 'click' }));
    expect(plays(split)).toEqual({ a: 'm1:0-1000', b: 'm2:300-1300', c: 'm2:100-1100', d: 'm3:0-1000' });
    expect(plays(after(base, setStartType(split, ['b'], { on: 'with' })))).toEqual(plays(base));
  });
  it('waits for a chosen animation and leaves the neighbours where they were', () => {
    const next = after(base, setStartType(base, ['b'], { on: 'after', ref: 'd' }));
    expect(plays(next)).toEqual({ a: 'm1:0-1000', c: 'm1:100-1100', d: 'm2:0-1000', b: 'm2:1300-2300' });
    expect(next.animations.find(x => x.id === 'b')).toMatchObject({ start: { on: 'after', ref: 'd' }, delay: 300 });
  });
  it('starts by itself or by a click on an object', () => {
    expect(plays(after(base, setStartType(base, ['b'], { on: 'auto' })))).toMatchObject({ b: 'm0:300-1300', c: 'm1:100-1100', a: 'm1:0-1000' });
    expect(plays(after(base, setStartType(base, ['a', 'b'], { on: 'object', elementId: 'e2' })))).toMatchObject({ a: 'o:e2:0:0-1000', b: 'o:e2:1:300-1300', c: 'm1:100-1100' });
  });
});

describe('list order', () => {
  const base = slideOf([anim('a', { on: 'click' }), anim('b', { on: 'with' }, { delay: 300 }), anim('c', { on: 'after' }), anim('d', { on: 'click' }), anim('e', { on: 'with' }, { delay: 100 })]);
  it('puts an animation into another click', () => {
    const next = moveInList(base, ['b'], 'm2', 1);
    expect(order(next)).toBe('acdbe');
    expect(plays(after(base, next))).toEqual({ a: 'm1:0-1000', c: 'm1:1300-2300', d: 'm2:0-1000', b: 'm2:300-1300', e: 'm2:100-1100' });
    expect(kinds(next)).toEqual({ a: 'click', c: 'after', d: 'click', b: 'with', e: 'with' });
  });
  it('lets a new first animation take the click', () => {
    const next = moveInList(base, ['e'], 'm1', 0);
    expect(order(next)).toBe('eabcd');
    expect(kinds(next)).toEqual({ e: 'click', a: 'with', b: 'with', c: 'after', d: 'click' });
    expect(plays(after(base, next))).toEqual({ e: 'm1:100-1100', a: 'm1:0-1000', b: 'm1:300-1300', c: 'm1:1300-2300', d: 'm2:0-1000' });
  });
  it('follows the one above with "after"', () => {
    const next = after(base, moveInList(base, ['c'], 'm2', 1));
    expect(plays(next)).toMatchObject({ d: 'm2:0-1000', c: 'm2:1000-2000', e: 'm2:100-1100' });
  });
  it('makes a new click at the end', () => expect(plays(after(base, moveInList(base, ['b'], NEW_CLICK, 0)))).toMatchObject({ b: 'm3:300-1300', c: 'm1:1300-2300' }));
  it('never disturbs the others', () => {
    const random = seeded(5);
    for (let round = 0; round < 2000; round++) {
      const slide = randomSlide(random, false), t = readTiming(slide), ids = slide.animations.filter(() => random() < 0.25).map(a => a.id);
      if (!ids.length) continue;
      const track = random() < 0.15 ? NEW_CLICK : t.tracks[Math.floor(random() * t.tracks.length)];
      check(slide, moveInList(slide, ids, track, Math.floor(random() * 4)), new Set(ids));
    }
  });
});

describe('add, copy and remove', () => {
  const base = slideOf([anim('a', { on: 'click' }), anim('b', { on: 'with' }, { delay: 300 }), anim('c', { on: 'after' }), anim('d', { on: 'after', ref: 'c' }, { delay: 20 })]);
  it('closes up after a deleted animation and keeps the step', () => {
    expect(plays(after(base, removeAnims(base, ['c'])))).toEqual({ a: 'm1:0-1000', b: 'm1:300-1300', d: 'm1:1320-2320' });
    const next = removeAnims(base, ['a']);
    expect(kinds(next)).toEqual({ b: 'click', c: 'after', d: 'after' });
    expect(plays(after(base, next))).toEqual({ b: 'm1:300-1300', c: 'm1:1300-2300', d: 'm1:2320-3320' });
  });
  it('adds at a moment', () => {
    const next = after(base, insertAnims(base, [anim('x', { on: 'click' }), anim('y', { on: 'with' }, { delay: 100 })], { step: 1, ms: 700 }));
    expect(plays(next)).toMatchObject({ x: 'm1:700-1700', y: 'm1:800-1800', ...plays(base) });
  });
  it('starts new ones exactly there and never disturbs the others', () => {
    const random = seeded(23);
    for (let round = 0; round < 300; round++) {
      const slide = randomSlide(random, false), before = plays(slide), steps = readTiming(slide).tl.steps.length, step = Math.floor(random() * steps), ms = Math.round(random() * 40) * 100;
      const made = [anim('new1', { on: 'click' }), anim('new2', { on: 'with' })], now = plays(after(slide, insertAnims(slide, made, { step, ms })));
      expect(now).toMatchObject(before);
      expect([now.new1, now.new2]).toEqual([`m${step}:${ms}-${ms + 1000}`, `m${step}:${ms}-${ms + 1000}`]);
    }
  });
  it('puts copies behind the originals', () => {
    const { animations, ids } = duplicateAnims(base, ['a', 'b']);
    const all = plays(after(base, animations));
    expect(ids.map(id => all[id])).toEqual(['m1:1300-2300', 'm1:1600-2600']);
    expect(all).toMatchObject(plays(base));
  });
  it('pastes onto other elements at the same time', () => {
    const { animations, ids } = pasteAnims(base, base.animations.slice(0, 2), ['e2', 'e3']);
    const next = after(base, animations), all = plays(next);
    expect(ids.map(id => all[id])).toEqual(['m1:0-1000', 'm1:300-1300', 'm1:0-1000', 'm1:300-1300']);
    expect(ids.map(id => animations.find(a => a.id === id)!.target)).toEqual(['e2', 'e2', 'e3', 'e3']);
    expect(all).toMatchObject(plays(base));
  });
  it('pastes from another slide as new clicks', () => {
    const { animations, ids } = pasteAnims(slideOf([anim('z', { on: 'click' })]), base.animations.slice(0, 2), ['e2']);
    const all = plays(after(base, animations));
    expect(ids.map(id => all[id])).toEqual(['m2:0-1000', 'm2:300-1300']);
  });
});

describe('cascade', () => {
  const each = slideOf(['e1', 'e2', 'e3', 'e4'].map((target, i) => anim(`a${i + 1}`, i ? { on: 'with' } : { on: 'click' }, { target })));
  const centers = new Map([['e1', { x: 300, y: 0 }], ['e2', { x: 100, y: 10 }], ['e3', { x: 200, y: 20 }], ['e4', { x: 0, y: 30 }]]);
  const ids = ['e1', 'e2', 'e3', 'e4'];
  it('orders elements', () => {
    const run = (o: Parameters<typeof cascadeRanks>[2]) => [...cascadeRanks(ids, centers, o)].sort((a, b) => a[1] - b[1]).map(([id]) => id).join();
    expect(run('list')).toBe('e1,e2,e3,e4');
    expect(run('right')).toBe('e4,e2,e3,e1');
    expect(run('left')).toBe('e1,e3,e2,e4');
    expect(run('down')).toBe('e1,e2,e3,e4');
    expect(run('center')).toMatch(/^e[23],e[23],/);
    expect(run('random')).toBe(run('random'));
  });
  it('spreads starts and gathers animations from other steps', () => {
    const slide = after(each, setStartType(each, ['a3'], { on: 'click' }));
    const next = after(slide, cascade(slide, ['a1', 'a2', 'a3', 'a4'], 100, cascadeRanks(ids, centers, 'right')));
    expect(plays(next)).toEqual({ a4: 'm1:0-1000', a2: 'm1:100-1100', a3: 'm1:200-1200', a1: 'm1:300-1300' });
  });
});

/* ---------------------------------------------------------------- helpers */

function seeded(seed: number): () => number {
  let s = seed;
  return () => { s = (s * 16807) % 2147483647; return s / 2147483647; };
}

function randomSlide(random: () => number, circles: boolean): Slide {
  const n = 1 + Math.floor(random() * 9), ids = Array.from({ length: n }, (_, i) => String.fromCharCode(97 + i));
  return slideOf(ids.map((id, i) => {
    const r = random(), ref = random() < 0.5 ? undefined : ids[Math.floor(random() * (circles ? n : Math.max(1, i)))];
    const start: AnimStart = r < 0.25 ? { on: 'click' } : r < 0.32 ? { on: 'object', elementId: random() < 0.5 ? 'e2' : 'e3' }
      : { on: r < 0.7 ? 'with' : 'after', ...(ref && ref !== id ? { ref } : {}) };
    return anim(id, start, { delay: Math.floor(random() * 10) * 100, duration: 100 + Math.floor(random() * 10) * 100, target: random() < 0.5 ? 'e1' : 'e2' });
  }));
}

/** Everything that was not moved plays in the same step at the same time and keeps its start type. */
function check(slide: Slide, animations: Animation[], moved: Set<Id>, starts?: Map<Id, number>): void {
  const before = readTiming(slide), now = readTiming({ ...slide, animations });
  const story = JSON.stringify([slide.animations.map(a => [a.id, a.start, a.delay]), [...moved], animations.map(a => [a.id, a.start, a.delay])]);
  expect(now.slots.length, story).toBe(before.slots.length);
  const others = before.slots.filter(s => !moved.has(s.anim.id)), track = new Map<string, string>();
  for (const s of others) {
    const next = now.byId.get(s.anim.id)!;
    expect(next.start, `${s.anim.id} ${story}`).toBeCloseTo(s.start, 2);
    // Steps may be renumbered, but whoever played together still does, in the same sequence.
    expect(track.get(s.track) ?? next.track, story).toBe(next.track);
    track.set(s.track, next.track);
    const head = next.dep < 0, was = s.dep < 0;
    if (!head && !was) expect(next.anim.start.on, story).toBe(s.anim.start.on);
  }
  const mains = [...track].filter(([k]) => k[0] === 'm').sort((a, b) => Number(a[0].slice(1)) - Number(b[0].slice(1))).map(([, v]) => Number(v.slice(1)));
  expect(mains, story).toEqual([...mains].sort((a, b) => a - b));
  expect(new Set(mains).size, story).toBe(mains.length);
  if (starts) for (const [id, ms] of starts) expect(now.byId.get(id)!.start, `${id} ${story}`).toBeCloseTo(ms, 2);
  const at = new Set([...moved].map(id => now.byId.get(id)!.track));
  if (starts) expect(at.size, story).toBe(1);
  expect(buildTimeline({ ...slide, animations }).steps[0].trigger).toBe('auto');
}
