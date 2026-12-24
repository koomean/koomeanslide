// @vitest-environment happy-dom
import { describe, expect, it } from 'vitest';
import { EFFECTS } from '../src/engine/presets';
import { buildTimeline } from '../src/engine/schedule';
import { matchEffect } from '../src/importers/pptx/effects';
import { easingFor, readMotionPath } from '../src/importers/pptx/timing';
import type { AnimClass, Slide } from '../src/model/types';
import { fill, geom, one, para, sp, xfrm } from './import-fixtures';

let next = 100;
const ctn = (attrs: string, inner = '') => `<p:cTn id="${next++}" ${attrs}>${inner}</p:cTn>`;
const start = (delay: number | string) => `<p:stCondLst><p:cond delay="${delay}"/></p:stCondLst>`;
const target = (id: number, par?: number) => `<p:tgtEl><p:spTgt spid="${id}">${par === undefined ? '' : `<p:txEl><p:pRg st="${par}" end="${par}"/></p:txEl>`}</p:spTgt></p:tgtEl>`;
const show = (id: number, par?: number) => `<p:set><p:cBhvr>${ctn('dur="1" fill="hold"', start(0))}${target(id, par)}<p:attrNameLst><p:attrName>style.visibility</p:attrName></p:attrNameLst></p:cBhvr><p:to><p:strVal val="visible"/></p:to></p:set>`;

interface Fx { id: number; cls?: string; preset?: number; sub?: number; node?: string; delay?: number; dur?: number; attrs?: string; body?: string; par?: number; extra?: string }
const fx = ({ id, cls = 'entr', preset = 10, sub = 0, node = 'clickEffect', delay = 0, dur = 500, attrs = '', body, par, extra = '' }: Fx) =>
  `<p:par>${ctn(`presetID="${preset}" presetClass="${cls}" presetSubtype="${sub}" fill="hold" nodeType="${node}" ${attrs}`, `${start(delay)}${extra}<p:childTnLst>${cls === 'entr' ? show(id, par) : ''}${body ?? `<p:animEffect transition="${cls === 'exit' ? 'out' : 'in'}" filter="fade"><p:cBhvr>${ctn(`dur="${dur}"`)}${target(id, par)}</p:cBhvr></p:animEffect>`}</p:childTnLst>`)}</p:par>`;
/** One click: groups of effects that follow each other. */
const click = (...groups: string[]) => `<p:par>${ctn('fill="hold"', `${start('indefinite')}<p:childTnLst>${groups.map(g => `<p:par>${ctn('fill="hold"', `${start(0)}<p:childTnLst>${g}</p:childTnLst>`)}</p:par>`).join('')}</p:childTnLst>`)}</p:par>`;
const seq = (type: string, steps: string, cond = '') => `<p:seq concurrent="1" nextAc="seek">${ctn(`dur="indefinite" nodeType="${type}"`, `${cond}<p:childTnLst>${steps}</p:childTnLst>`)}</p:seq>`;
const timing = (inner: string) => `<p:timing><p:tnLst><p:par>${ctn('dur="indefinite" restart="never" nodeType="tmRoot"', `<p:childTnLst>${inner}</p:childTnLst>`)}</p:par></p:tnLst></p:timing>`;
const main = (...steps: string[]) => timing(seq('mainSeq', steps.join('')));

const shapes = [2, 3, 4].map(id => sp({ id, name: `S${id}`, props: `${xfrm(id * 100, 0, 50, 50)}${geom('rect')}${fill('FF0000')}`, body: para(`text ${id}`) })).join('');
const play = async (after: string, extra = shapes) => {
  const { slide, notes, codes } = await one(extra, { slide: { after } });
  const names = new Map(slide.elements.map(e => [e.id, e.name]));
  return { slide, notes, codes, anims: slide.animations, who: slide.animations.map(a => names.get(a.target)) };
};
/** Start and end of every animation, by step, as the player will run them. */
const schedule = (slide: Slide) => buildTimeline(slide).steps.map(s => s.items.map(i => [slide.elements.find(e => e.id === i.anim.target)!.name, i.start, i.end]));

describe('order and timing', () => {
  it('keeps clicks, with and after with their delays', async () => {
    const { slide, codes } = await play(main(
      click(fx({ id: 2, dur: 400 }) + fx({ id: 3, node: 'withEffect', delay: 250, dur: 1000 }), fx({ id: 4, node: 'afterEffect', delay: 100, dur: 300 })),
      click(fx({ id: 2, cls: 'exit', dur: 200 })),
    ));
    expect(codes).toEqual([]);
    expect(schedule(slide)).toEqual([[], [['S2', 0, 400], ['S3', 250, 1250], ['S4', 1350, 1650]], [['S2', 0, 200]]]);
    expect(slide.animations[3]).toMatchObject({ cls: 'exit', effect: 'fadeOut', start: { on: 'click' } });
  });

  it('starts by itself when the first effect does not wait for a click', async () => {
    const { slide } = await play(main(click(fx({ id: 2, node: 'afterEffect', delay: 700 }) + fx({ id: 3, node: 'withEffect', delay: 200 }))));
    expect(schedule(slide)).toEqual([[['S3', 200, 700], ['S2', 700, 1200]]]);
  });

  it('starts sequences by clicking an object', async () => {
    const cond = `<p:stCondLst><p:cond evt="onClick" delay="0">${target(4)}</p:cond></p:stCondLst>`;
    const { slide, anims } = await play(timing(seq('mainSeq', click(fx({ id: 2 }))) + seq('interactiveSeq', click(fx({ id: 3 })) + click(fx({ id: 3, cls: 'exit' })), cond)));
    const tl = buildTimeline(slide), trigger = slide.elements[2].id;
    expect(anims[1].start).toEqual({ on: 'object', elementId: trigger });
    expect(tl.sequences).toHaveLength(1);
    expect(tl.sequences[0]).toMatchObject({ elementId: trigger, steps: [{ items: [{ start: 0 }] }, { items: [{ start: 0 }] }] });
  });

  it('reads repeats, reverse and what comes after', async () => {
    const until = '<p:endCondLst><p:cond evt="onNext" delay="0"><p:tgtEl><p:sldTgt/></p:tgtEl></p:cond></p:endCondLst>';
    const { anims } = await play(main(
      click(fx({ id: 2, cls: 'emph', preset: 26, attrs: 'repeatCount="indefinite"', extra: until })), click(fx({ id: 2, cls: 'emph', preset: 26, attrs: 'repeatCount="indefinite"' })),
      click(fx({ id: 3, cls: 'emph', preset: 8, attrs: 'repeatCount="3000" autoRev="1"', body: `<p:animRot by="21600000"><p:cBhvr>${ctn('dur="2000" fill="hold"')}${target(3)}</p:cBhvr></p:animRot>` })),
    ));
    expect(anims.map(a => a.repeat)).toEqual([{ mode: 'until-next' }, { mode: 'until-slide-end' }, { mode: 'count', count: 3 }]);
    expect(anims[2]).toMatchObject({ effect: 'spin', options: { degrees: 360 }, autoReverse: true, duration: 2000 });
  });
});

describe('effects', () => {
  it('maps the common ones with their direction', async () => {
    const { anims, codes } = await play(main(...[[2, 8], [22, 1], [16, 21], [53, 0], [1, 0]].map(([preset, sub]) => click(fx({ id: 2, preset, sub })))));
    expect(anims.map(a => a.effect)).toEqual(['flyIn', 'wipe', 'split', 'zoomIn', 'appear']);
    expect(anims[0].options.direction).toBe('left');
    expect(anims[2].options.direction).toBe('verticalIn');
    expect(codes).toEqual([]);
  });

  it('uses only effects and options the engine knows, for every number', () => {
    for (const cls of ['entrance', 'exit', 'emphasis'] as Exclude<AnimClass, 'path' | 'keyframes'>[]) {
      for (let preset = 0; preset < 70; preset++) {
        for (const sub of [0, 1, 2, 3, 4, 5, 6, 8, 9, 10, 12, 16, 21, 26, 32, 37, 42, 272, 288]) {
          const m = matchEffect(cls, preset, sub), def = EFFECTS[m.effect], at = `${cls} ${preset}/${sub} ${m.effect}`;
          expect(def?.cls, at).toBe(cls);
          for (const [key, value] of Object.entries(m.options)) {
            const option = def.options.find(o => o.key === key);
            expect(option, `${at} ${key}`).toBeDefined();
            if (option!.choices) expect(option!.choices, `${at} ${key}=${value}`).toContain(value);
            if (typeof value === 'number') {
              expect(value, `${at} ${key}`).toBeGreaterThanOrEqual(option!.min ?? -Infinity);
              expect(value, `${at} ${key}`).toBeLessThanOrEqual(option!.max ?? Infinity);
            }
          }
        }
      }
    }
  });

  it('notes a neighbour that stands in for an effect', async () => {
    const { anims, notes } = await play(main(click(fx({ id: 2, preset: 15 })), click(fx({ id: 2, preset: 999, cls: 'emph' }))));
    expect(anims.map(a => a.effect)).toEqual(['spinIn', 'pulse']);
    expect(notes.map(n => n.code)).toEqual(['animation-replaced', 'animation-replaced']);
    expect(notes[0].detail).toMatch(/^Spiral → /);
  });

  it('reads colours, sizes and transparency from the effect itself', async () => {
    const color = `<p:animClr clrSpc="rgb"><p:cBhvr>${ctn('dur="2000"')}${target(2)}<p:attrNameLst><p:attrName>fillcolor</p:attrName></p:attrNameLst></p:cBhvr><p:to><a:schemeClr val="accent2"/></p:to></p:animClr>`;
    const scale = `<p:animScale><p:cBhvr>${ctn('dur="2000"')}${target(2)}</p:cBhvr><p:by x="150000" y="150000"/></p:animScale>`;
    const { anims } = await play(main(click(fx({ id: 2, cls: 'emph', preset: 1, sub: 2, body: color })), click(fx({ id: 2, cls: 'emph', preset: 6, body: scale }))));
    expect(anims[0]).toMatchObject({ effect: 'colorFill', options: { color: '@accent2' }, duration: 2000 });
    expect(anims[1]).toMatchObject({ effect: 'grow', options: { amount: 1.5, axis: 'both' } });
  });

  it('turns smooth start and end into easing', () => {
    expect(easingFor(0, 0)).toBe('linear');
    for (const [a, d] of [[0.5, 0.5], [1, 0], [0, 1], [0.2, 0.4]]) {
      const e = easingFor(a, d);
      expect(typeof e === 'object' ? e.type : e).toBeTruthy();
    }
    expect(easingFor(0.5, 0.5)).not.toEqual(easingFor(1, 0));
  });
});

describe('motion paths', () => {
  it('reads curves, relative commands and closed paths', () => {
    const size = { w: 1280, h: 720 };
    expect(readMotionPath('M 0 0 L 0.25 0 E', size)).toEqual({ nodes: [{ x: 0, y: 0 }, { x: 320, y: 0 }], closed: false, orient: false });
    expect(readMotionPath('M 0 0 c 0.1 0 0.1 0.5 0.2 0.5 E', size)!.nodes[1]).toEqual({ x: 256, y: 360, hin: { x: 128, y: 360 } });
    expect(readMotionPath('M 0 0 L 0.1 0 L 0.1 0.1 L 0 0 Z', size)).toMatchObject({ closed: true, nodes: { length: 3 } });
    for (const bad of ['', 'M', 'M 0 0', 'L x y', 'M 1e999 0 L 0 0']) expect(readMotionPath(bad, size)).toBeNull();
  });

  it('becomes a path animation', async () => {
    const body = `<p:animMotion origin="layout" path="M 0 0 L 0.5 0.5 E" pathEditMode="relative"><p:cBhvr>${ctn('dur="2000" fill="hold"')}${target(2)}</p:cBhvr></p:animMotion>`;
    const { anims } = await play(main(click(fx({ id: 2, cls: 'path', preset: 42, attrs: 'accel="50000" decel="50000"', body }))));
    expect(anims[0]).toMatchObject({ cls: 'path', effect: 'path', duration: 2000, path: { nodes: [{ x: 0, y: 0 }, { x: 640, y: 360 }] } });
    expect(anims[0].easing).not.toBe('linear');
  });
});

describe('text builds', () => {
  const list = sp({ id: 2, name: 'List', txBox: true, props: xfrm(0, 0, 400, 200), body: para('one') + para('two') + para('three') });

  it('gathers paragraphs into one animation with a stagger', async () => {
    const { anims, codes } = await play(main(click(...[0, 1, 2].map(i => fx({ id: 2, par: i, node: i ? 'afterEffect' : 'clickEffect', dur: 500 })))), list);
    expect(anims).toHaveLength(1);
    expect(anims[0].split).toEqual({ by: 'paragraph', stagger: 500, order: 'forward' });
    expect(codes).toEqual([]);
  });

  it('says when paragraphs lose their own clicks', async () => {
    const { anims, codes } = await play(main(...[0, 1, 2].map(i => click(fx({ id: 2, par: i })))), list);
    expect(anims).toHaveLength(1);
    expect(codes).toEqual(['paragraph-build']);
  });

  it('reads effects by letter', async () => {
    const { anims } = await play(main(click(fx({ id: 2, preset: 10, dur: 1000, extra: '<p:iterate type="lt"><p:tmPct val="10000"/></p:iterate>' }))), list);
    expect(anims[0].split).toEqual({ by: 'letter', stagger: 100, order: 'forward' });
  });
});

it('skips effects whose shape is gone, and media commands', async () => {
  const { anims, codes } = await play(main(click(fx({ id: 77 })), click(fx({ id: 2, cls: 'mediacall', body: `<p:cmd type="call" cmd="playFrom(0.0)"><p:cBhvr>${ctn('dur="1"')}${target(2)}</p:cBhvr></p:cmd>` })), click(fx({ id: 3 }))));
  expect(anims).toHaveLength(1);
  expect(codes).toEqual(['animation-skipped', 'media']);
});
