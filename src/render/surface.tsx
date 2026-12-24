import type { Glass, Paint, Rect, Shadow, Stroke, Theme } from '../model/types';
import { resolveColor } from '../model/color';
import { PaintDefs, paintRef } from './PaintDefs';
import { usePaintHook } from './live';
import { BlurFilter } from './filters';
import { num, outlineLengthOf, pathBoundsOf } from './pathdata';
import type { ShapeDetail } from './shapes';

/** On and off lengths in stroke widths, measured for flat ends. */
const DASHES: Record<Stroke['dash'], number[]> = {
  solid: [], dash: [4, 2.5], dot: [1, 1.6], dashdot: [4, 2.2, 1, 2.2], longdash: [8, 3],
};

/**
 * Dash lengths follow the stroke width. The outline carries pathLength="1" for the drawing animation, so they are
 * written as fractions of its length. On a closed outline they are adjusted a little to meet without a cut dash.
 */
export function dashArray(stroke: Stroke, d: string): string | undefined {
  const base = DASHES[stroke.dash];
  if (!base?.length || stroke.width <= 0) return undefined;
  const { length, closed } = outlineLengthOf(d);
  if (length <= 0) return undefined;
  const round = stroke.cap !== 'butt';
  // Round and square caps add a stroke width to every dash, so it is taken off here and given to the gap.
  let list = base.map((v, i) => (i % 2 ? v + (round ? 1 : 0) : Math.max(0.01, v - (round ? 1 : 0))) * stroke.width);
  const period = list.reduce((a, b) => a + b, 0);
  if (closed && length > period) { const k = length / Math.round(length / period) / period; list = list.map(v => v * k); }
  return list.map(v => +(v / length).toFixed(6)).join(' ');
}

export function strokeAttrs(stroke: Stroke, d: string) {
  return { strokeWidth: num(stroke.width), strokeLinecap: stroke.cap, strokeLinejoin: stroke.join, strokeMiterlimit: 6, strokeDasharray: dashArray(stroke, d) } as const;
}

export const isVisible = (paint: Paint | undefined, theme: Theme): boolean => paintRef(paint, theme, 'x') !== 'none';
export const hasStroke = (s: Stroke | undefined, theme: Theme): s is Stroke => !!s && s.width > 0 && isVisible(s.paint, theme);

interface SurfaceProps {
  uid: string;
  d: string;
  /** box the paints are spread over */
  box: Rect;
  theme: Theme;
  fill?: Paint;
  stroke?: Stroke;
  shadow?: Shadow;
  glass?: Glass;
  evenOdd?: boolean;
  details?: ShapeDetail[];
}

/** One outline with everything that can be painted on it: shadow, frosted tint, fill, shading, stroke. */
export function Surface({ uid, d, box, theme, fill, stroke, shadow, glass, evenOdd, details }: SurfaceProps) {
  const hook = usePaintHook();
  const filled = isVisible(fill, theme), lined = hasStroke(stroke, theme), rule = evenOdd ? 'evenodd' : undefined;
  const fillValue = hook('fill', paintRef(fill, theme, `${uid}f`)), strokeValue = lined ? hook('stroke', paintRef(stroke.paint, theme, `${uid}s`)) : 'none';
  return (
    <>
      {filled && <PaintDefs id={`${uid}f`} paint={fill} box={box} theme={theme} />}
      {lined && <PaintDefs id={`${uid}s`} paint={stroke.paint} box={box} theme={theme} />}
      {shadow && (filled || lined || glass) && (
        <OutlineShadow uid={uid} d={d} theme={theme} shadow={shadow} solid={filled || !!glass} strokeWidth={lined ? stroke.width : 0} evenOdd={evenOdd} hollow={!!glass} />
      )}
      {glass && <GlassTint uid={uid} d={d} box={box} theme={theme} glass={glass} evenOdd={evenOdd} />}
      {(filled || lined) && (
        <path className={lined ? 'ks-draw' : undefined} pathLength={lined ? 1 : undefined} d={d} fill={fillValue} fillRule={rule} stroke={strokeValue} {...(lined ? strokeAttrs(stroke, d) : {})} />
      )}
      {details?.map((x, i) => (
        <g key={i}>
          {filled && !!x.shade && <path d={x.d} fill={x.shade > 0 ? '#ffffff' : '#000000'} fillOpacity={num(Math.abs(x.shade))} />}
          {lined && x.line && <path className="ks-draw" pathLength={1} d={x.d} fill="none" stroke={strokeValue} {...strokeAttrs(stroke, x.d)} />}
        </g>
      ))}
    </>
  );
}

/** Blurred copy of the outline. The shape itself is never filtered, so its edges stay sharp. */
function OutlineShadow({ uid, d, theme, shadow, solid, strokeWidth, evenOdd, hollow }: { uid: string; d: string; theme: Theme; shadow: Shadow; solid: boolean; strokeWidth: number; evenOdd?: boolean; hollow: boolean }) {
  const color = resolveColor(theme, shadow.color), std = Math.max(0, shadow.blur) / 2, width = Math.max(0, strokeWidth + 2 * shadow.spread);
  const b = pathBoundsOf(d), soft = std > 0.05, far = 4000;
  const copy = (
    <g transform={`translate(${num(shadow.dx)} ${num(shadow.dy)})`}>
      <path d={d} fill={solid ? color : 'none'} fillRule={evenOdd ? 'evenodd' : undefined} stroke={width > 0 ? color : undefined} strokeWidth={width > 0 ? num(width) : undefined} strokeLinejoin="round" filter={soft ? `url(#${uid}sh)` : undefined} />
    </g>
  );
  return (
    <>
      {soft && <BlurFilter id={`${uid}sh`} region={{ x: b.x - width, y: b.y - width, w: b.w + 2 * width, h: b.h + 2 * width }} x={std} />}
      {hollow
        // Under see-through glass the shadow only shows outside the panel.
        ? <><clipPath id={`${uid}out`}><path clipRule="evenodd" d={`M${num(b.x - far)} ${num(b.y - far)}H${num(b.x + b.w + far)}V${num(b.y + b.h + far)}H${num(b.x - far)}Z${d}`} /></clipPath><g clipPath={`url(#${uid}out)`}>{copy}</g></>
        : copy}
    </>
  );
}

/** Tint and bright edge of a frosted panel. The blur underneath is an HTML layer, see ElementView. */
function GlassTint({ uid, d, box, theme, glass, evenOdd }: { uid: string; d: string; box: Rect; theme: Theme; glass: Glass; evenOdd?: boolean }) {
  const tint = resolveColor(theme, glass.tint), edge = Math.min(1, Math.max(0, glass.edge)), rule = evenOdd ? 'evenodd' : undefined;
  const light = (id: string, stops: [number, number][], angle: number) => (
    <PaintDefs id={id} theme={theme} box={box} paint={{ type: 'linear', angle, stops: stops.map(([at, a]) => ({ at, color: `#ffffff${Math.round(a * edge * 255).toString(16).padStart(2, '0')}` })) }} />
  );
  return (
    <>
      <clipPath id={`${uid}in`}><path d={d} clipRule={rule} /></clipPath>
      {light(`${uid}gs`, [[0, 0.34], [0.38, 0.06], [0.7, 0], [1, 0.14]], 60)}
      {light(`${uid}ge`, [[0, 1], [0.3, 0.45], [0.62, 0.18], [1, 0.8]], 55)}
      <path d={d} fill={tint === 'transparent' ? 'none' : tint} fillRule={rule} />
      {edge > 0 && (
        <g clipPath={`url(#${uid}in)`} pointerEvents="none">
          <path d={d} fill={`url(#${uid}gs)`} fillRule={rule} />
          <path d={d} fill="none" stroke="#ffffff" strokeOpacity={num(0.16 * edge)} strokeWidth="9" />
          <path d={d} fill="none" stroke={`url(#${uid}ge)`} strokeWidth="3" />
        </g>
      )}
    </>
  );
}
