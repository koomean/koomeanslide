// @vitest-environment happy-dom
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { applyFrame, applySideFrame } from '../src/engine/apply';
import { type Frame, restFrame } from '../src/engine/frame';
import { transitionFrame } from '../src/engine/transition';
import { makeText, makeTextElement, presetShape } from '../src/model/factory';
import type { Transition } from '../src/model/types';

const el = { ...presetShape('rect', 10, 20, 200, 100), id: 'a' };
const frame = (over: Partial<Frame> = {}): Frame => ({ ...restFrame(), ...over });
let node: HTMLElement;
const q = (selector: string) => node.querySelector<SVGElement>(selector)!;

beforeEach(() => {
  document.body.innerHTML = `
    <div class="ks-el" data-id="a" style="left: 10px; top: 20px; width: 200px; height: 100px;">
      <div class="ks-anim"><div class="ks-body"><svg class="ks-svg">
        <path class="ks-draw" pathLength="1" stroke-dasharray="0.1 0.05"></path>
        <g class="ks-text"><g class="ks-part" data-i="0"></g><g class="ks-part" data-i="1"></g><g class="ks-part" data-i="2"></g></g>
      </svg></div></div>
    </div>`;
  node = document.querySelector('.ks-el')!;
});

describe('applyFrame', () => {
  it('writes the transform in a fixed order', () => {
    applyFrame(node, el, frame({ x: 12.34567, y: -5, rotateX: 10, rotateY: 20, rotate: 30, skewX: 4, scaleX: 2, scaleY: 0.5 }));
    expect(node.style.transform).toBe('translate3d(12.346px, -5px, 0) perspective(900px) rotateX(10deg) rotateY(20deg) rotate(30deg) skew(4deg, 0deg) scale(2, 0.5)');
  });
  it('writes nothing for an element at rest', () => {
    const before = node.getAttribute('style');
    applyFrame(node, el, frame());
    expect(node.getAttribute('style')).toBe(before);
  });
  it('hides, fades and filters, and drops neutral values', () => {
    applyFrame(node, el, frame({ visible: false }));
    expect(node.style.visibility).toBe('hidden');
    applyFrame(node, el, frame({ opacity: 0.4, blur: 3, brightness: 1.2, saturate: 0 }));
    expect(node.style.visibility).toBe('');
    expect(node.style.opacity).toBe('0.4');
    expect(node.style.filter).toBe('blur(3px) brightness(1.2) saturate(0)');
    applyFrame(node, el, frame({ opacity: 1.2, brightness: 1.2 }));
    expect(node.style.filter).toBe('brightness(1.2)');
    expect(node.style.opacity).toBe('');
    applyFrame(node, el, frame());
    expect(node.style.filter).toBe('');
  });
  it('clips the inner layer, not the element', () => {
    applyFrame(node, el, frame({ clip: 'inset(0% 40% 0% 0%)' }));
    expect(node.querySelector<HTMLElement>('.ks-anim')!.style.clipPath).toBe('inset(0% 40% 0% 0%)');
    expect(node.style.clipPath).toBe('');
    applyFrame(node, el, frame());
    expect(node.querySelector<HTMLElement>('.ks-anim')!.style.clipPath).toBe('');
  });
  it('sets colours as variables and removes them', () => {
    applyFrame(node, el, frame({ fill: '#ff0000', stroke: '#00ff00', textColor: '#0000ff' }));
    expect(['fill', 'stroke', 'text'].map(k => node.style.getPropertyValue(`--ks-${k}`))).toEqual(['#ff0000', '#00ff00', '#0000ff']);
    applyFrame(node, el, frame({ fill: '#ff0000' }));
    expect(['fill', 'stroke', 'text'].map(k => node.style.getPropertyValue(`--ks-${k}`))).toEqual(['#ff0000', '', '']);
  });
  it('touches only what changed', () => {
    applyFrame(node, el, frame({ x: 1, fill: '#ff0000' }));
    const set = vi.spyOn(node.style, 'setProperty');
    applyFrame(node, el, frame({ x: 2, fill: '#ff0000' }));
    expect(set.mock.calls.filter(c => c[0] === '--ks-fill')).toHaveLength(0);
    applyFrame(node, el, frame({ x: 2, fill: '#ff0001' }));
    expect(node.style.getPropertyValue('--ks-fill')).toBe('#ff0001');
  });
  it('draws the outline and gives the dashes back', () => {
    applyFrame(node, el, frame({ draw: 0 }));
    expect(q('.ks-draw').style.strokeOpacity).toBe('0');
    applyFrame(node, el, frame({ draw: 0.25 }));
    expect(q('.ks-draw').style.strokeDashoffset).toBe('0.75');
    expect(q('.ks-draw').style.strokeDasharray).toMatch(/^1,? 1$/);
    expect(q('.ks-draw').style.strokeOpacity).toBe('');
    applyFrame(node, el, frame({ draw: 1 }));
    expect(q('.ks-draw').style.strokeDasharray).toBe('');
    expect(q('.ks-draw').style.strokeDashoffset).toBe('');
    expect(q('.ks-draw').getAttribute('stroke-dasharray')).toBe('0.1 0.05');
  });
  it('shows an arrow head once the drawing gets there', () => {
    q('.ks-draw').insertAdjacentHTML('afterend', '<path class="ks-head" data-at="start"></path><path class="ks-head" data-at="end"></path>');
    const seen = () => ['start', 'end'].map(at => q(`[data-at="${at}"]`).style.visibility);
    applyFrame(node, el, frame({ draw: 0.5 }));
    expect(seen()).toEqual(['', 'hidden']);
    applyFrame(node, el, frame());
    expect(seen()).toEqual(['', '']);
  });
  it('moves text parts by their index and lets them rest again', () => {
    applyFrame(node, el, frame({ parts: { by: 'letter', frames: [frame({ y: 4 }), frame({ yPct: 50, y: 2 }), frame({ rotateY: 60, opacity: 0.5 })] } }));
    const style = (i: number) => q(`[data-i="${i}"]`).style;
    expect(style(0).transform).toBe('translate(0px, 4px)');
    expect(style(0).transformOrigin).toBe('50% 50%');
    expect(style(1).transform).toBe('translate(0px, calc(50% + 2px))');
    expect(style(2).transform).toBe('scale(0.5, 1)');
    applyFrame(node, el, frame());
    for (const i of [0, 1, 2]) expect([style(i).transform, style(i).transformOrigin, style(i).opacity]).toEqual(['', '', '']);
  });
  it('follows the text when it is drawn again', () => {
    const parts = { by: 'letter' as const, frames: [frame({ y: 1 }), frame({ y: 2 })] };
    applyFrame(node, el, frame({ parts }));
    q('.ks-text').innerHTML = '<g class="ks-part" data-i="0"></g><g class="ks-part" data-i="1"></g>';
    applyFrame(node, el, frame({ parts }));
    expect(q('[data-i="1"]').style.transform).toBe('translate(0px, 2px)');
  });
  it('asks for a layer only while something moves', () => {
    applyFrame(node, el, frame({ x: 1 }));
    expect(node.style.willChange).toBe('transform, opacity');
    applyFrame(node, el, frame({ x: 2 }));
    expect(node.style.willChange).toBe('transform, opacity');
    for (let i = 0; i < 4; i++) applyFrame(node, el, frame({ x: 2 }));
    expect(node.style.willChange).toBe('');
    applyFrame(node, el, frame({ x: 3 }));
    expect(node.style.willChange).toBe('transform, opacity');
    applyFrame(node, el, frame());
    expect(node.style.willChange).toBe('');
    applyFrame(node, { ...el, blend: 'multiply' }, frame({ x: 5 }));
    expect(node.style.willChange).toBe('');
    applyFrame(node, { ...el, glass: { blur: 8, tint: '#ffffff', saturation: 1, edge: 1 } }, frame({ x: 9 }));
    expect(node.style.willChange).toBe('transform');
  });
  it('removes every trace without a frame', () => {
    const before = document.body.innerHTML;
    applyFrame(node, el, undefined);
    expect(document.body.innerHTML).toBe(before);
    applyFrame(node, el, frame({
      x: 5, xPct: 10, rotateY: 40, origin: { x: 0, y: 0.5 }, opacity: 0.2, blur: 4, clip: 'inset(10%)', draw: 0.3, fill: '#ff0000', textColor: '#00ff00', visible: false,
      parts: { by: 'letter', frames: [frame({ y: 4, clip: 'inset(5%)', textColor: '#123456' })] },
    }));
    expect(node.style.transformOrigin).toBe('0% 50%');
    applyFrame(node, el, undefined);
    for (const n of [node, ...node.querySelectorAll<HTMLElement>('*')]) {
      const style = n.getAttribute('style') ?? '';
      expect(style.replace(/left: 10px; top: 20px; width: 200px; height: 100px;?/, '').trim(), n.outerHTML).toBe('');
    }
  });
});

describe('letter spacing', () => {
  const draw = (align: 'left' | 'center' | 'right') => {
    node.innerHTML = `<div class="ks-anim"><svg><defs><g><text x="0" y="30" font-size="20">ab</text></g></defs>
      <text x="0" y="30" font-size="20">ที่ab</text><text x="50" y="30" font-size="20" letter-spacing="2">cd</text><text x="0" y="60" font-size="20">ef</text></svg></div>`;
    const text = { ...makeTextElement(makeText('x', {}, { align }), 0, 0, 200, 100), id: 'a' };
    return { text, runs: [...node.querySelectorAll('text')] };
  };
  it('spreads each line around its alignment, counting Thai clusters', () => {
    const { text, runs } = draw('left');
    applyFrame(node, text, frame({ letterSpacing: 0.1 }));
    expect(runs.map(r => [r.style.letterSpacing, r.getAttribute('dx')])).toEqual([['2px', '0'], ['2px', '0'], ['4px', '6'], ['2px', '0']]);
    applyFrame(node, text, frame());
    expect(runs.map(r => [r.style.letterSpacing, r.getAttribute('dx')])).toEqual(runs.map(() => ['', null]));
  });
  it('grows both ways from the middle', () => {
    const { text, runs } = draw('center');
    applyFrame(node, text, frame({ letterSpacing: 0.1 }));
    expect(runs.map(r => r.getAttribute('dx'))).toEqual(['-1', '-4', '2', '-1']);
  });
});

describe('applySideFrame', () => {
  const size = { w: 1280, h: 720 };
  const tr = (type: Transition['type']): Transition => ({ type, duration: 500, direction: 'left', easing: 'linear', autoAdvance: null });
  it('places slides, with depth seen from the middle', () => {
    applySideFrame(node, transitionFrame(tr('push'), 0.5, size).to, size);
    expect(node.style.transform).toBe('translate3d(640px, 0px, 0)');
    expect(node.style.zIndex).toBe('1');
    applySideFrame(node, transitionFrame(tr('cube'), 0.5, size).to, size);
    expect(node.style.transform).toBe('translate3d(640px, 360px, 0) perspective(2048px) translate3d(0px, 0px, 0) rotateX(0deg) rotateY(45deg) translate3d(0px, -360px, 0)');
    expect(node.style.transformOrigin).toBe('0 0');
  });
  it('clears everything', () => {
    const before = node.getAttribute('style');
    applySideFrame(node, transitionFrame(tr('swing'), 0.5, size).from!, size);
    applySideFrame(node, transitionFrame(tr('iris'), 0.5, size).to, size);
    applySideFrame(node, undefined, size);
    expect(node.getAttribute('style')).toBe(before);
  });
});
