import type { GradientStop, Paint, Rect, Theme } from '../model/types';
import { parseHex, resolveColor, toHex } from '../model/color';
import type { Mat } from '../model/transform';
import { useAssetMeta, useAssetUrl } from './assets';
import { num } from './pathdata';

export const matrixAttr = (m: Mat): string => `matrix(${m.map(v => +v.toFixed(5)).join(' ')})`;

/** What goes into a fill or stroke attribute: 'none', a colour, or a reference to the definition with this id. */
export function paintRef(paint: Paint | undefined, theme: Theme, id: string): string {
  if (!paint || paint.type === 'none') return 'none';
  if (paint.type === 'solid') { const c = resolveColor(theme, paint.color); return c === 'transparent' ? 'none' : c; }
  if (paint.type === 'image') return `url(#${id})`;
  return paint.stops.length ? `url(#${id})` : 'none';
}

function Stops({ stops, theme }: { stops: GradientStop[]; theme: Theme }) {
  return [...stops].sort((a, b) => a.at - b.at).map((s, i) => {
    const { a, ...rgb } = parseHex(resolveColor(theme, s.color));
    return <stop key={i} offset={num(Math.min(1, Math.max(0, s.at)))} stopColor={toHex({ ...rgb, a: 1 })} stopOpacity={a < 1 ? num(a) : undefined} />;
  });
}

interface PaintDefsProps {
  id: string;
  paint: Paint | undefined;
  /** Area the paint is spread over, in the user space of the shape that uses it. */
  box: Rect;
  theme: Theme;
  /** Undoes the transform of a glyph, so one gradient runs across a whole curved text. */
  undo?: Mat;
}

/** The gradient or pattern behind paintRef. Renders nothing for plain colours. */
export function PaintDefs({ id, paint, box, theme, undo }: PaintDefsProps) {
  if (!paint || paint.type === 'none' || paint.type === 'solid') return null;
  if (paint.type === 'image') return <ImagePattern id={id} paint={paint} box={box} undo={undo} />;
  if (!paint.stops.length) return null;
  const base = undo ? `${matrixAttr(undo)} ` : '';
  const { x, y, w, h } = box;
  if (paint.type === 'linear') {
    const a = (paint.angle * Math.PI) / 180, cos = Math.cos(a), sin = Math.sin(a), cx = x + w / 2, cy = y + h / 2;
    // The same length CSS uses: the first and last colours land exactly on the corners.
    const half = Math.max(Math.abs(w * cos) + Math.abs(h * sin), 0.001 * Math.max(w, h, 1)) / 2;
    return (
      <linearGradient id={id} gradientUnits="userSpaceOnUse" gradientTransform={base.trim() || undefined}
        x1={num(cx - cos * half)} y1={num(cy - sin * half)} x2={num(cx + cos * half)} y2={num(cy + sin * half)}>
        <Stops stops={paint.stops} theme={theme} />
      </linearGradient>
    );
  }
  const rx = Math.max(0.01, paint.r * Math.max(w, 1)), ry = Math.max(0.01, paint.r * Math.max(h, 1));
  return (
    <radialGradient id={id} gradientUnits="userSpaceOnUse" cx="0" cy="0" r="1"
      gradientTransform={`${base}translate(${num(x + paint.cx * w)} ${num(y + paint.cy * h)}) scale(${num(rx)} ${num(ry)})`}>
      <Stops stops={paint.stops} theme={theme} />
    </radialGradient>
  );
}

const FIT = { cover: 'xMidYMid slice', contain: 'xMidYMid meet', stretch: 'none', tile: 'none' } as const;

function ImagePattern({ id, paint, box, undo }: { id: string; paint: Extract<Paint, { type: 'image' }>; box: Rect; undo?: Mat }) {
  const href = useAssetUrl(paint.assetId), meta = useAssetMeta(paint.assetId);
  const w = Math.max(1, box.w), h = Math.max(1, box.h);
  let tw = w, th = h;
  if (paint.fit === 'tile') {
    // Natural size, but a photo larger than half the box is reduced so the repeat can be seen.
    const mw = meta?.w || 160, mh = meta?.h || 160, k = Math.min(1, w / 2 / mw, h / 2 / mh);
    tw = Math.max(2, mw * k); th = Math.max(2, mh * k);
  }
  const place = { id, patternUnits: 'userSpaceOnUse', x: num(box.x), y: num(box.y), patternTransform: undo ? matrixAttr(undo) : undefined } as const;
  if (!href) {
    return (
      <pattern {...place} width="12" height="12">
        <rect width="12" height="12" fill="#e6eaf0" />
        <path d="M-3 3L3 -3M0 12L12 0M9 15L15 9" stroke="#d3dae4" strokeWidth="1.5" fill="none" />
      </pattern>
    );
  }
  return (
    <pattern {...place} width={num(tw)} height={num(th)}>
      <image href={href} width={num(tw)} height={num(th)} preserveAspectRatio={FIT[paint.fit]} opacity={paint.opacity < 1 ? num(paint.opacity) : undefined} />
    </pattern>
  );
}
