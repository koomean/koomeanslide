import { memo, useLayoutEffect, useMemo, useRef } from 'react';
import {
  applyFrame, applySideFrame, buildTimeline, createEffect, createTransition, ease, effectOf, evaluate, headAt, pointAt, type PathPreset, transitionDef, transitionFrame,
} from '../../engine';
import { DEFAULT_THEME, defaultSettings, presetShape, solid } from '../../model/factory';
import { toPathData } from '../../render/pathdata';
import type { AnimClass, Slide, Transition, TransitionType } from '../../model/types';
import { t } from '../../ui';
import { useDemoLoop, useFit } from './demoLoop';
import { showTime } from './preview';

const W = 320, H = 200, SIZE = 104;
const HEX: Record<AnimClass, string> = { entrance: '#1a8f6a', emphasis: '#d08a00', exit: '#d0453c', path: '#245beb', keyframes: '#7a4fd6' };
const box = { x: (W - SIZE) / 2, y: (H - SIZE) / 2, w: SIZE, h: SIZE };
const deck = { size: { w: W, h: H }, theme: DEFAULT_THEME, settings: defaultSettings() };

/** Moments that tell an effect apart from the others when it stands still, as eased progress. The rest use the middle. */
const POSE: Record<string, number> = {
  spin: 0.1, shake: 0.06, teeter: 0.12, bounce: 0.3, jelly: 0.08, swing: 0.1, tada: 0.36, heartbeat: 0.14, flash: 0.14, wave: 0.5, float: 0.4, appear: 1, blink: 1,
  transparency: 1, colorFill: 1, colorText: 1, colorStroke: 1, brighten: 1, desaturate: 1, tracking: 1, turn: 0.13, grow: 0.9, swivel: 0.86, disappear: 0,
  flyIn: 0.62, dropIn: 0.6, whip: 0.66, flyOut: 0.38, dropOut: 0.4, whipOut: 0.34, typewriter: 0.5,
};

/** One effect on a small square, or on three letters when the effect is made for text. Drawn by the same engine as the slide. */
export const EffectDemo = memo(function EffectDemo({ cls, effect, active }: { cls: AnimClass; effect: string; active: boolean }) {
  const frame = useRef<HTMLSpanElement>(null), inner = useRef<HTMLSpanElement>(null), node = useRef<HTMLSpanElement>(null);
  const demo = useMemo(() => {
    const el = presetShape('roundRect', box.x, box.y, box.w, box.h, { id: 'demo', fill: solid(HEX[cls]), stroke: { paint: solid(HEX[cls]), width: 7, dash: 'solid', cap: 'round', join: 'round' } });
    const anim = { ...createEffect(cls, effect, 'demo'), start: { on: 'with' as const }, delay: 180 };
    if (anim.repeat.mode !== 'count') anim.repeat = { mode: 'count', count: 1 };
    const text = !!anim.split || effect === 'colorText' || effect === 'tracking';
    if (anim.split) { anim.split.by = 'letter'; anim.split.stagger = Math.max(anim.split.stagger, 110); anim.duration = Math.max(anim.duration, 90); el.text = undefined; }
    // The square has no text of its own, so the engine is told about the letters.
    const slide: Slide = { id: 'd', name: '', background: { type: 'none' }, elements: [anim.split ? { ...el, text: LETTERS } : el], animations: [anim], transition: createTransition('none'), notes: '', hidden: false };
    const tl = buildTimeline(slide, () => 3), length = showTime(tl.steps[0]) + 180;
    const p = POSE[effectOf(anim)?.id ?? ''] ?? 0.5;
    let still = 180 + anim.duration;
    if (anim.split) still = 180 + (tl.steps[0].duration - 180) * 0.5;
    else for (let i = 1; i <= 60; i++) if (ease(anim.easing, i / 60) >= p) { still = 180 + (anim.duration * i) / 60; break; }
    if (p === 0) still = 0;
    return { el: slide.elements[0], slide, tl, length, still, text, letters: !!anim.split };
  }, [cls, effect]);

  useFit(frame, inner, W);
  const draw = (ms: number | null) => {
    if (node.current) applyFrame(node.current, demo.el, evaluate(demo.tl, demo.slide, deck, headAt(demo.tl, 0, ms ?? demo.still)).get('demo'));
  };
  useLayoutEffect(() => { draw(null); });
  useDemoLoop(active, demo.length, draw);
  const letters = t('Abc', 'กขค');
  return (
    <span className="an-demo" ref={frame} aria-hidden>
      <span className="an-demo-area" ref={inner} style={{ width: W, height: H }}>
        <span className="an-demo-ghost" style={{ left: box.x, top: box.y, width: SIZE, height: SIZE }} />
        <span className="ks-el an-demo-el" ref={node} style={{ left: box.x, top: box.y, width: SIZE, height: SIZE }}>
          <span className="ks-anim an-demo-fill">
            <svg className="ks-svg" width={SIZE} height={SIZE} overflow="visible">
              {demo.letters || demo.text
                ? [...letters].map((c, i) => <g key={i} className="ks-part" data-i={i}><text x={SIZE / 2 + (i - 1) * 62} y={SIZE / 2 + 32} textAnchor="middle" className="an-demo-letter" style={{ fill: 'var(--ks-text, var(--c))' }}>{c}</text></g>)
                : <rect className="ks-draw" pathLength={1} x={3} y={3} width={SIZE - 6} height={SIZE - 6} rx={18} style={{ fill: 'var(--ks-fill, var(--c))', stroke: 'var(--ks-stroke, var(--c))', strokeWidth: 7 }} />}
            </svg>
          </span>
        </span>
      </span>
    </span>
  );
});
const LETTERS = {
  paragraphs: [{ runs: [{ text: 'abc' }], align: 'left' as const, lineHeight: 1.3, spaceBefore: 0, spaceAfter: 0, level: 0, bullet: { type: 'none' as const } }],
  style: { font: '@body', size: 40, weight: 400, italic: false, underline: false, strike: false, color: '@text', letterSpacing: 0, baseline: 'normal' as const },
  vAlign: 'top' as const, padding: [0, 0, 0, 0] as [number, number, number, number], wrap: true, fit: 'none' as const, effects: {},
};

/** A ready-made path, drawn to fit, with a dot that follows it. */
export const PathDemo = memo(function PathDemo({ preset, active }: { preset: PathPreset; active: boolean }) {
  const dot = useRef<SVGCircleElement>(null);
  const { path, view, r } = useMemo(() => {
    const path = { nodes: preset.nodes, closed: preset.closed, orient: false };
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    for (let i = 0; i <= 80; i++) { const p = pointAt(path, i / 80); x0 = Math.min(x0, p.x); y0 = Math.min(y0, p.y); x1 = Math.max(x1, p.x); y1 = Math.max(y1, p.y); }
    const w = Math.max((x1 - x0) * 1.35, (y1 - y0) * 1.35 * 1.6, 200), h = w / 1.6;
    return { path, r: w / 26, view: `${(x0 + x1 - w) / 2} ${(y0 + y1 - h) / 2} ${w} ${h}` };
  }, [preset]);
  useDemoLoop(active, preset.closed ? 1900 : 1200, ms => {
    const p = pointAt(path, ms === null ? 0 : ease('sineInOut', ms / (preset.closed ? 1900 : 1200)));
    dot.current?.setAttribute('transform', `translate(${p.x} ${p.y})`);
  });
  const end = pointAt(path, 1);
  return (
    <span className="an-demo" aria-hidden>
      <svg className="an-demo-path" viewBox={view}>
        <path d={toPathData([{ closed: preset.closed, nodes: preset.nodes }])} strokeWidth={r * 0.55} />
        {!preset.closed && <circle cx={end.x} cy={end.y} r={r * 0.75} className="an-demo-end" />}
        <circle ref={dot} r={r * 1.25} className="an-demo-dot" />
      </svg>
    </span>
  );
});

const SLIDE = { w: 320, h: 180 };
/** Two small slides changing from one to the other, by the same engine that plays the real transition. */
export const TransitionDemo = memo(function TransitionDemo({ type, direction, easing, active }: { type: TransitionType; direction?: Transition['direction']; easing?: Transition['easing']; active: boolean }) {
  const frame = useRef<HTMLSpanElement>(null), inner = useRef<HTMLSpanElement>(null);
  const from = useRef<HTMLSpanElement>(null), to = useRef<HTMLSpanElement>(null), cover = useRef<HTMLSpanElement>(null), ball = useRef<HTMLSpanElement>(null);
  const tr = useMemo(() => {
    const made = createTransition(type), { directions } = transitionDef(type);
    return { ...made, easing: easing ?? made.easing, direction: direction && directions.includes(direction) ? direction : made.direction, duration: Math.max(500, made.duration) };
  }, [type, direction, easing]);
  useFit(frame, inner, SLIDE.w);
  const draw = (ms: number | null) => {
    if (!from.current || !to.current || !cover.current || !ball.current) return;
    const p = ms === null ? (type === 'none' ? 1 : 0.46) : Math.min(1, Math.max(0, (ms - 450) / tr.duration));
    if (type === 'morph') {
      const e = ease(tr.easing, p);
      ball.current.style.transform = `translate(${40 + 130 * e}px, ${96 - 60 * e}px) rotate(${90 * e}deg) scale(${0.55 + 0.5 * e})`;
      ball.current.style.borderRadius = `${50 - 34 * e}%`;
      return;
    }
    const f = type === 'none' && ms !== null ? { from: ms < 450 ? { frame: {}, z: 1 } : null, to: { frame: {}, z: 0 }, cover: undefined } : transitionFrame(tr, p, SLIDE);
    from.current.style.visibility = f.from ? '' : 'hidden';
    applySideFrame(from.current, f.from ?? { frame: {}, z: 0 }, SLIDE);
    applySideFrame(to.current, f.to, SLIDE);
    cover.current.style.background = f.cover ?? 'transparent';
  };
  useLayoutEffect(() => { draw(null); });
  useDemoLoop(active, tr.duration + 900, draw);
  const morph = type === 'morph';
  return (
    <span className="an-demo an-demo-tr" ref={frame} aria-hidden>
      <span className="an-demo-area" ref={inner} style={{ width: SLIDE.w, height: SLIDE.h }}>
        <span className="an-demo-side is-from" ref={from}>{!morph && <><i /><i /><i /></>}</span>
        <span className="an-demo-side is-to" ref={to} hidden={morph}><i /><i /></span>
        <span className="an-demo-ball" ref={ball} hidden={!morph} />
        <span className="an-demo-cover" ref={cover} />
      </span>
    </span>
  );
});
