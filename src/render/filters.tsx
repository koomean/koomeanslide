import type { ImageFilters, Rect } from '../model/types';
import { num } from './pathdata';

/**
 * SVG filters. They are used on screen as well as in files, because Safari ignores CSS filter functions on elements
 * inside an SVG. The primitives are the ones the CSS functions are defined by, so the result is the same.
 */

export const regionAttrs = (r: Rect, margin: number) => ({
  filterUnits: 'userSpaceOnUse', colorInterpolationFilters: 'sRGB',
  x: num(r.x - margin), y: num(r.y - margin), width: num(r.w + 2 * margin), height: num(r.h + 2 * margin),
} as const);

/** Plain blur of whatever it is put on. */
export function BlurFilter({ id, region, x, y = x }: { id: string; region: Rect; x: number; y?: number }) {
  return (
    <filter id={id} {...regionAttrs(region, 3 * Math.max(x, y) + 2)}>
      <feGaussianBlur stdDeviation={x === y ? num(x) : `${num(x)} ${num(y)}`} />
    </filter>
  );
}

/** Turns a drawing into its shadow alone; the drawing itself is painted separately, so it stays crisp. */
export function ShadowFilter({ id, region, dx, dy, std, spread, color, keep }: { id: string; region: Rect; dx: number; dy: number; std: number; spread: number; color: string; keep?: boolean }) {
  const reach = Math.max(Math.abs(dx), Math.abs(dy)) + 3 * std + Math.max(0, spread) + 2;
  return (
    <filter id={id} {...regionAttrs(region, reach)}>
      {spread !== 0 && <feMorphology in="SourceAlpha" operator={spread > 0 ? 'dilate' : 'erode'} radius={num(Math.abs(spread))} result="shape" />}
      <feOffset in={spread !== 0 ? 'shape' : 'SourceAlpha'} dx={num(dx)} dy={num(dy)} result="moved" />
      <feGaussianBlur in="moved" stdDeviation={num(std)} result="soft" />
      <feFlood floodColor={color.slice(0, 7)} floodOpacity={color.length === 9 ? num(parseInt(color.slice(7), 16) / 255) : 1} result="ink" />
      <feComposite in="ink" in2="soft" operator="in" result="shadow" />
      {keep && <feMerge><feMergeNode in="shadow" /><feMergeNode in="SourceGraphic" /></feMerge>}
    </filter>
  );
}

export function hasFilters(f: ImageFilters): boolean {
  return f.brightness !== 1 || f.contrast !== 1 || f.saturation !== 1 || f.hue !== 0 || f.blur > 0 || f.grayscale > 0 || f.sepia > 0;
}

const matrix = (rows: number[][]) => rows.map(r => r.map(v => num(v)).join(' ')).join(' ') + ' 0 0 0 1 0';

/** brightness, contrast, saturate, hue-rotate, grayscale, sepia and blur, in that order. */
export function PictureFilter({ id, region, f }: { id: string; region: Rect; f: ImageFilters }) {
  const g = 1 - Math.min(1, f.grayscale), s = 1 - Math.min(1, f.sepia);
  const linear = (slope: number, intercept: number) => (
    <feComponentTransfer>
      <feFuncR type="linear" slope={num(slope)} intercept={num(intercept)} />
      <feFuncG type="linear" slope={num(slope)} intercept={num(intercept)} />
      <feFuncB type="linear" slope={num(slope)} intercept={num(intercept)} />
    </feComponentTransfer>
  );
  return (
    <filter id={id} {...regionAttrs(region, 3 * f.blur)}>
      {f.brightness !== 1 && linear(f.brightness, 0)}
      {f.contrast !== 1 && linear(f.contrast, 0.5 - 0.5 * f.contrast)}
      {f.saturation !== 1 && <feColorMatrix type="saturate" values={num(f.saturation)} />}
      {f.hue !== 0 && <feColorMatrix type="hueRotate" values={num(f.hue)} />}
      {f.grayscale > 0 && (
        <feColorMatrix type="matrix" values={matrix([
          [0.2126 + 0.7874 * g, 0.7152 - 0.7152 * g, 0.0722 - 0.0722 * g, 0, 0],
          [0.2126 - 0.2126 * g, 0.7152 + 0.2848 * g, 0.0722 - 0.0722 * g, 0, 0],
          [0.2126 - 0.2126 * g, 0.7152 - 0.7152 * g, 0.0722 + 0.9278 * g, 0, 0],
        ])} />
      )}
      {f.sepia > 0 && (
        <feColorMatrix type="matrix" values={matrix([
          [0.393 + 0.607 * s, 0.769 - 0.769 * s, 0.189 - 0.189 * s, 0, 0],
          [0.349 - 0.349 * s, 0.686 + 0.314 * s, 0.168 - 0.168 * s, 0, 0],
          [0.272 - 0.272 * s, 0.534 - 0.534 * s, 0.131 + 0.869 * s, 0, 0],
        ])} />
      )}
      {f.blur > 0 && <feGaussianBlur stdDeviation={num(f.blur)} />}
    </filter>
  );
}
