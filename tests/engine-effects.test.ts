import { icons } from 'lucide-react';
import { describe, expect, it } from 'vitest';
import { combine, type Frame, restFrame } from '../src/engine/frame';
import {
  createEffect, describeAnimation, type EffectCtx, type EffectDef, effectOf, EFFECTS, effectsFor, EXIT_OF, OPTION_LABELS, PATH_PRESETS,
} from '../src/engine/presets';
import { TRANSITIONS } from '../src/engine/transition';
import { DEFAULT_THEME } from '../src/model/factory';
import { resolveColor } from '../src/model/color';

const slide = { w: 1280, h: 720 };
const ctx = (over: Partial<EffectCtx> = {}): EffectCtx => ({
  options: {}, box: { x: 400, y: 200, w: 300, h: 160 }, slide, color: c => resolveColor(DEFAULT_THEME, c), index: 0, count: 1,
  ink: 6, pad: { x: 12, y: 8 }, fill: '#245beb', stroke: '#16233a', text: '#ffffff', outline: true, plainFill: true, ...over,
});
const show = (def: EffectDef, p: number, c: EffectCtx): Frame => { const f = restFrame(); combine(f, def.frame(p, c)); return f; };

/** Every combination that matters: each choice of each option, whole elements and text parts, with and without an outline. */
function* cases(def: EffectDef): Generator<[string, EffectCtx]> {
  const settings: EffectCtx['options'][] = [{}];
  for (const o of def.options) {
    for (const c of o.choices ?? []) settings.push({ [o.key]: c });
    if (o.kind === 'number') settings.push({ [o.key]: o.min! }, { [o.key]: o.max! });
  }
  for (const options of settings) {
    yield [`${def.id} ${JSON.stringify(options)}`, ctx({ options })];
    yield [`${def.id} part ${JSON.stringify(options)}`, ctx({ options, index: 2, count: 5 })];
    yield [`${def.id} plain ${JSON.stringify(options)}`, ctx({ options, outline: false, plainFill: false, pad: undefined, ink: undefined, fill: undefined, text: undefined })];
  }
}

function expectRest(f: Frame, name: string): void {
  const rest = restFrame();
  for (const key of ['opacity', 'x', 'y', 'scaleX', 'scaleY', 'rotate', 'rotateX', 'rotateY', 'skewX', 'skewY', 'blur', 'brightness', 'saturate'] as const) {
    expect(f[key], `${name}: ${key}`).toBeCloseTo(rest[key], 6);
  }
  expect(f.visible, name).toBe(true);
  expect(f.xPct ?? 0, name).toBeCloseTo(0, 6);
  expect(f.yPct ?? 0, name).toBeCloseTo(0, 6);
  expect(f.letterSpacing ?? 0, name).toBeCloseTo(0, 6);
  expect(f.draw ?? 1, name).toBe(1);
  for (const key of ['clip', 'fill', 'stroke', 'textColor'] as const) expect(f[key], `${name}: ${key}`).toBeUndefined();
}

function isGone(f: Frame, c: EffectCtx): boolean {
  const { box } = c, ink = c.ink ?? 0;
  return !f.visible || f.opacity === 0 || f.scaleX === 0 || f.scaleY === 0 || f.clip === 'inset(50%)'
    || box.x + box.w + ink + f.x <= 0 || box.x - ink + f.x >= slide.w || box.y + box.h + ink + f.y <= 0 || box.y - ink + f.y >= slide.h;
}

describe('effect registry', () => {
  it('has the promised range of effects', () => {
    expect(effectsFor('entrance').length).toBeGreaterThanOrEqual(24);
    expect(effectsFor('emphasis').length).toBeGreaterThanOrEqual(20);
    expect(effectsFor('exit').length).toBeGreaterThanOrEqual(24);
    expect(effectsFor('path')).toEqual([]);
    for (const [id, def] of Object.entries(EFFECTS)) expect(def.id).toBe(id);
  });
  it('gives every entrance an exit', () => {
    for (const def of effectsFor('entrance')) expect(EFFECTS[EXIT_OF[def.id]]?.cls, def.id).toBe('exit');
  });
  it('has labels in both languages, real icons and sound defaults', () => {
    for (const def of [...Object.values(EFFECTS), ...TRANSITIONS]) {
      const id = 'id' in def ? def.id : def.type;
      expect(def.label.en, id).toMatch(/^[A-Z][A-Za-z -]+$/);
      expect(def.label.th, id).toMatch(/[\u0e00-\u0e7f]/);
      expect(def.icon in icons, `${id} icon ${def.icon}`).toBe(true);
    }
    for (const cls of ['entrance', 'emphasis', 'exit'] as const) {
      const names = effectsFor(cls).map(d => d.label);
      expect(new Set(names.map(l => l.en)).size).toBe(names.length);
      expect(new Set(names.map(l => l.th)).size).toBe(names.length);
    }
    for (const p of PATH_PRESETS) expect(p.label.th, p.id).toMatch(/[\u0e00-\u0e7f]/);
  });
  it('names every option and choice', () => {
    for (const def of Object.values(EFFECTS)) for (const o of def.options) {
      expect(OPTION_LABELS[o.key], `${def.id} ${o.key}`).toBeDefined();
      for (const c of o.choices ?? []) expect(OPTION_LABELS[c], `${def.id} ${c}`).toBeDefined();
      if (o.choices) expect(o.choices).toContain(o.default);
      if (o.kind === 'number') { expect(o.default).toBeGreaterThanOrEqual(o.min!); expect(o.default).toBeLessThanOrEqual(o.max!); }
    }
  });
});

describe('every effect rests where it should', () => {
  it.each(effectsFor('entrance'))('$id is gone at 0 and at rest at 1', def => {
    for (const [name, c] of cases(def)) {
      expect(isGone(show(def, 0, c), c), name).toBe(true);
      expectRest(show(def, 1, c), name);
    }
  });
  it.each(effectsFor('exit'))('$id is at rest at 0 and gone at 1', def => {
    for (const [name, c] of cases(def)) {
      expectRest(show(def, 0, c), name);
      expect(isGone(show(def, 1, c), c), name).toBe(true);
    }
  });
  it.each(effectsFor('emphasis'))('$id is at rest at 0', def => {
    for (const [name, c] of cases(def)) expectRest(show(def, 0, c), name);
  });
  it('stays finite when an easing overshoots', () => {
    for (const def of Object.values(EFFECTS)) for (const [name, c] of cases(def)) {
      for (const p of [-0.3, -0.05, 0.1, 0.33, 0.5, 0.77, 0.95, 1.05, 1.3]) {
        const f = show(def, p, c);
        for (const [key, v] of Object.entries(f)) if (typeof v === 'number') expect(Number.isFinite(v), `${name} ${key} at ${p}`).toBe(true);
        expect(f.clip ?? '', name).not.toMatch(/NaN|undefined|e-/);
        expect(f.scaleX * f.scaleY, name).toBeGreaterThanOrEqual(0);
      }
    }
  });
  it('does something visible in between', () => {
    for (const def of Object.values(EFFECTS)) {
      if (['appear', 'disappear'].includes(def.id)) continue;
      const c = ctx({ index: 1, count: 4 }), rest = JSON.stringify(restFrame());
      const moved = [0.1, 0.3, 0.4, 0.5, 0.6].some(p => JSON.stringify(show(def, p, c)) !== rest);
      expect(moved, def.id).toBe(true);
    }
  });
});

describe('fly in', () => {
  it('leaves the slide on the chosen side from where the element is', () => {
    const at = (direction: string, box = ctx().box) => EFFECTS.flyIn.frame(0, ctx({ options: { direction }, box, ink: 0 }));
    expect(at('left').x).toBeCloseTo(-702);
    expect(at('right').x).toBeCloseTo(882);
    expect(at('up').y).toBeCloseTo(-362);
    expect(at('down').y).toBeCloseTo(522);
    expect(at('upRight')).toMatchObject({ x: expect.closeTo(882), y: expect.closeTo(-362) });
    // Already outside on that side: it must not be pulled onto the slide.
    expect(Math.abs(at('left', { x: -500, y: 0, w: 100, h: 100 }).x!)).toBe(0);
  });
});

describe('createEffect', () => {
  it('fills in the effect\'s timing and options', () => {
    const a = createEffect('entrance', 'flyIn', 'el');
    expect(a).toMatchObject({ target: 'el', cls: 'entrance', effect: 'flyIn', options: { direction: 'left' }, start: { on: 'click' } });
    expect(createEffect('entrance', 'typewriter', 'el').split?.by).toBe('letter');
    expect(createEffect('emphasis', 'float', 'el').repeat.mode).toBe('until-slide-end');
  });
  it('never shares state between two animations', () => {
    const a = createEffect('entrance', 'rise', 'el'), b = createEffect('entrance', 'rise', 'el');
    a.split!.stagger = 999;
    expect(b.split!.stagger).not.toBe(999);
    const p = createEffect('path', 'circle', 'el');
    p.path!.nodes[0].x = 50;
    expect(createEffect('path', 'circle', 'el').path!.nodes[0].x).toBe(0);
  });
  it('makes paths and keyframes', () => {
    expect(createEffect('path', 'star', 'el')).toMatchObject({ cls: 'path', effect: 'path', path: { closed: true } });
    expect(createEffect('path', 'nonsense', 'el').path!.nodes).toHaveLength(2);
    expect(createEffect('keyframes', 'keyframes', 'el').tracks!.length).toBeGreaterThan(0);
  });
  it('finds the matching exit and falls back for unknown names', () => {
    expect(effectOf({ cls: 'exit', effect: 'flyIn' })!.id).toBe('flyOut');
    expect(effectOf({ cls: 'exit', effect: 'constructor' })!.id).toBe('fadeOut');
    expect(effectOf({ cls: 'entrance', effect: 'pulse' })!.id).toBe('fade');
    expect(effectOf({ cls: 'path', effect: 'path' })).toBeUndefined();
  });
  it('describes animations in both languages', () => {
    expect(describeAnimation(createEffect('entrance', 'flyIn', 'a'), 'en')).toBe('Fly in from left');
    expect(describeAnimation(createEffect('exit', 'flyOut', 'a'), 'en')).toBe('Fly out to left');
    expect(describeAnimation(createEffect('entrance', 'flyIn', 'a'), 'th')).toBe('บินเข้า จากซ้าย');
    expect(describeAnimation(createEffect('emphasis', 'pulse', 'a'), 'en')).toBe('Pulse');
    expect(describeAnimation(createEffect('path', 'circle', 'a'), 'th')).toBe('เคลื่อนที่ตามเส้นทาง');
  });
});
