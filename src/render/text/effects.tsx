import type { ReactNode } from 'react';
import type { Rect, Shadow, TextEffects, Theme } from '../../model/types';
import { mixColor, resolveColor } from '../../model/color';
import { num } from '../pathdata';
import { BlurFilter, regionAttrs } from '../filters';
import type { TextScene } from './scene';

/**
 * Layers painted under or over the glyphs of one part. Each is a <use> of the part's bare glyphs, so the text itself is
 * written once however many copies an effect needs. Lengths given in px are divided by the stretch factor, so a
 * stretched text keeps the outline width and shadow distance the user set.
 */
export interface LayerInput {
  /** id of the <g> with unpainted glyphs */
  glyphs: string;
  /** unique prefix for this part's filters */
  uid: string;
  bounds: Rect;
  effects: TextEffects;
  scene: Pick<TextScene, 'scaleX' | 'scaleY' | 'em'>;
  theme: Theme;
  /** shadow of the element, cast by the text when the element has no surface of its own */
  cast?: Shadow;
}

/** Outline width in the space of the glyphs. */
export const outlineWidth = (e: TextEffects, s: LayerInput['scene']): number => (e.outline ? e.outline.width / Math.sqrt(s.scaleX * s.scaleY) : 0);

/** Paints the whole silhouette, outline included, in one colour. */
function silhouette({ effects, scene }: LayerInput, color: string, grow = 0) {
  const w = outlineWidth(effects, scene), hollow = !!effects.outline?.hollow;
  const width = hollow ? w + grow : 2 * w + grow;
  return { fill: hollow ? 'none' : color, ...(width > 0 ? { stroke: color, strokeWidth: num(width), strokeLinejoin: 'round' as const } : {}) };
}

const move = (dx: number, dy: number) => (dx || dy ? `translate(${num(dx)} ${num(dy)})` : undefined);

export function underLayers(input: LayerInput): ReactNode[] {
  const { glyphs, uid, bounds, effects: e, scene: { scaleX: sx, scaleY: sy, em }, theme } = input;
  const out: ReactNode[] = [], href = `#${glyphs}`, color = (c: string) => resolveColor(theme, c);
  const reach = outlineWidth(e, input.scene) + em * 0.25;

  const shadow = (key: string, s: { dx: number; dy: number; blur: number; color: string }) => {
    const x = s.blur / 2 / sx, y = s.blur / 2 / sy, soft = x > 0.05 || y > 0.05;
    out.push(
      <g key={key} transform={move(s.dx / sx, s.dy / sy)} filter={soft ? `url(#${uid}${key})` : undefined}>
        {soft && <BlurFilter id={`${uid}${key}`} region={{ x: bounds.x - reach, y: bounds.y - reach, w: bounds.w + 2 * reach, h: bounds.h + 2 * reach }} x={x} y={y} />}
        <use href={href} {...silhouette(input, color(s.color))} />
      </g>,
    );
  };
  if (input.cast) shadow('cast', input.cast);
  if (e.shadow) shadow('sh', e.shadow);

  if (e.echo) {
    const count = Math.round(Math.min(12, Math.max(1, e.echo.count))), paint = silhouette(input, color(e.echo.color));
    for (let i = count; i >= 1; i--) {
      out.push(<use key={`echo${i}`} href={href} transform={move((e.echo.dx * i) / sx, (e.echo.dy * i) / sy)} opacity={num(0.72 * (1 - (i - 1) / (count + 0.6)))} {...paint} />);
    }
  }

  if (e.extrude && e.extrude.depth > 0) {
    const { depth, angle } = e.extrude, a = (angle * Math.PI) / 180, steps = Math.min(64, Math.ceil(depth / Math.max(0.8, em * 0.018)));
    // A hairline of the same colour closes the gaps that would show between the copies on slanted edges.
    const paint = silhouette(input, color(e.extrude.color), (depth / steps) * 0.5);
    for (let i = steps; i >= 1; i--) {
      const d = (depth * i) / steps;
      out.push(<use key={`ex${i}`} href={href} transform={move((Math.cos(a) * d) / sx, (Math.sin(a) * d) / sy)} {...paint} />);
    }
  }

  if (e.glitch) {
    const o = e.glitch.offset;
    out.push(
      <use key="ga" href={href} transform={move(-o / sx, (-o * 0.35) / sy)} {...silhouette(input, color(e.glitch.colorA))} />,
      <use key="gb" href={href} transform={move(o / sx, (o * 0.35) / sy)} {...silhouette(input, color(e.glitch.colorB))} />,
    );
  }

  if (e.neon) {
    const k = Math.min(1, Math.max(0, e.neon.intensity)), c = color(e.neon.color), wide = em * (0.16 + 0.26 * k), id = `${uid}neon`;
    const fade = (from: string, slope: number, result: string) => (
      <feComponentTransfer in={from} result={result}><feFuncA type="linear" slope={num(slope)} /></feComponentTransfer>
    );
    out.push(
      <g key="neon" filter={`url(#${id})`}>
        <filter id={id} {...regionAttrs(bounds, reach + 3 * wide)}>
          <feGaussianBlur in="SourceGraphic" stdDeviation={num(em * 0.022)} result="n1" />
          <feGaussianBlur in="SourceGraphic" stdDeviation={num(em * (0.05 + 0.05 * k))} result="n2" />
          <feGaussianBlur in="SourceGraphic" stdDeviation={num(wide)} result="n3" />
          {fade('n2', 0.7 + 0.5 * k, 'm2')}
          {fade('n3', 0.6 + 1.1 * k, 'm3')}
          <feMerge><feMergeNode in="m3" /><feMergeNode in="m2" /><feMergeNode in="n1" /></feMerge>
        </filter>
        <use href={href} {...silhouette(input, c, em * 0.05)} />
      </g>,
      // The tube: a rim in the full colour around the bright core.
      <use key="tube" href={href} {...silhouette(input, c, em * 0.035)} />,
    );
  }
  return out;
}

/** Colour of a neon letter's core: nearly white with a hint of the glow. */
export const neonCore = (e: TextEffects, theme: Theme): string => mixColor(resolveColor(theme, e.neon!.color), '#ffffff', 0.84);

/* ------------------------------------------------------------------ glass */

/** Body and rim gradients. They follow each piece's own box, so they also work letter by letter on a curve. */
export function GlassDefs({ uid, glass, theme }: { uid: string; glass: NonNullable<TextEffects['glass']>; theme: Theme }) {
  const tint = resolveColor(theme, glass.tint).slice(0, 7), deep = mixColor(tint, '#0a1a3a', 0.25), o = Math.min(1, Math.max(0, glass.opacity));
  const stop = (offset: number, color: string, opacity: number) => <stop offset={offset} stopColor={color} stopOpacity={num(Math.min(1, opacity))} />;
  return (
    <>
      <linearGradient id={`${uid}body`} x1="0" y1="0.12" x2="0.12" y2="0.92">
        {stop(0, mixColor(tint, '#ffffff', 0.45), o * 1.05)}
        {stop(0.42, tint, o * 0.6)}
        {stop(0.6, tint, o * 0.5)}
        {stop(1, deep, o * 1.15)}
      </linearGradient>
      <linearGradient id={`${uid}rim`} x1="0" y1="0.15" x2="0.25" y2="0.9">
        {stop(0, '#ffffff', 0.98)}
        {stop(0.35, '#ffffff', 0.55)}
        {stop(0.62, mixColor(tint, '#ffffff', 0.6), 0.4)}
        {stop(1, '#ffffff', 0.9)}
      </linearGradient>
    </>
  );
}

/** Soft shadow around the letters only, so the see-through body stays clear. */
export function glassShadow(input: LayerInput): ReactNode {
  const { em } = input.scene, id = `${input.uid}gsh`;
  return (
    <g key="gsh" filter={`url(#${id})`}>
      <filter id={id} {...regionAttrs(input.bounds, em * 0.4)}>
        <feOffset in="SourceAlpha" dy={num(em * 0.045)} result="o" />
        <feGaussianBlur in="o" stdDeviation={num(em * 0.045)} result="b" />
        <feFlood floodColor="#0a1a3a" floodOpacity="0.42" />
        <feComposite in2="b" operator="in" result="s" />
        <feComposite in="s" in2="SourceAlpha" operator="out" />
      </filter>
      <use href={`#${input.glyphs}`} {...silhouette(input, '#000000')} />
    </g>
  );
}

/** Light caught inside the edges, a sheen over the top half and the bright rim. */
export function glassShine(input: LayerInput, rim: string): ReactNode {
  const { em } = input.scene, id = `${input.uid}gin`, shine = Math.min(1, Math.max(0, input.effects.glass!.shine));
  const edge = (dx: number, dy: number, std: number, color: string, opacity: number, n: string) => (
    <>
      <feOffset in="SourceAlpha" dx={num(em * dx)} dy={num(em * dy)} result={`${n}o`} />
      <feGaussianBlur in={`${n}o`} stdDeviation={num(em * std)} result={`${n}b`} />
      <feComposite in="SourceAlpha" in2={`${n}b`} operator="out" result={`${n}c`} />
      <feFlood floodColor={color} floodOpacity={num(opacity)} />
      <feComposite in2={`${n}c`} operator="in" result={n} />
    </>
  );
  return [
    <g key="gin" filter={`url(#${id})`}>
      <filter id={id} {...regionAttrs(input.bounds, em * 0.1)}>
        {edge(-0.014, -0.03, 0.022, '#0a1a3a', 0.12 + 0.2 * shine, 'low')}
        {edge(0.018, 0.034, 0.016, '#ffffff', 0.25 + 0.75 * shine, 'high')}
        <feMerge><feMergeNode in="low" /><feMergeNode in="high" /></feMerge>
      </filter>
      <use href={`#${input.glyphs}`} fill={input.effects.outline?.hollow ? 'none' : '#000000'} />
    </g>,
    <use key="rim" href={`#${input.glyphs}`} fill="none" stroke={`url(#${rim})`} strokeWidth={num(em * 0.03)} strokeLinejoin="round" />,
  ];
}
