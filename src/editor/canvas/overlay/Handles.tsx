/** Resize and rotate handles of a box that may be turned, skewed or mirrored. */
import type { Pt } from '../../../model/types';
import { apply, type Mat } from '../../../model/transform';
import { GRIPS, isCorner, type Grip } from '../boxMath';
import { grab } from '../gestures/press';
import type { Session } from '../gestures/session';
import { toSlide } from '../onScreen';
import type { ViewBox } from './useViewBox';

const RESIZE = ['ew-resize', 'nwse-resize', 'ns-resize', 'nesw-resize'];
/** Cursor for pulling along a direction on the screen. */
export const cursorAlong = (d: Pt): string => RESIZE[((Math.round((Math.atan2(d.y, d.x) * 180) / Math.PI / 45) % 4) + 4) % 4];

/** A turning arrow, drawn dark with a light edge so it shows on any slide. */
const TURN = 'M12 5a7 7 0 1 0 6.6 4.7M12 5l3.2-3M12 5l3.2 3';
export const ROTATE_CURSOR = `url("data:image/svg+xml,${encodeURIComponent(`<svg xmlns='http://www.w3.org/2000/svg' width='24' height='24' fill='none' stroke-linecap='round' stroke-linejoin='round'><path d='${TURN}' stroke='white' stroke-width='4.5'/><path d='${TURN}' stroke='#16233a' stroke-width='1.9'/></svg>`)}") 12 12, grab`;

const unit = (p: Pt): Pt => { const l = Math.hypot(p.x, p.y) || 1; return { x: p.x / l, y: p.y / l }; };
const plus = (a: Pt, d: Pt, k: number): Pt => ({ x: a.x + d.x * k, y: a.y + d.y * k });

export interface HandlesProps {
  view: ViewBox;
  /** the box's space to slide coordinates */
  m: Mat;
  w: number; h: number;
  touch: boolean;
  /** which side handles matter most: they stay, further out, when the box gets small */
  sides?: 'all' | 'wide';
  rotate?: boolean;
  /** the box is mirrored top to bottom, so its lower side shows above */
  upsideDown?: boolean;
  onResize(grip: Grip, from: Pt, cursor: string): Session;
  onRotate?(from: Pt, cursor: string): Session;
}

export function Handles({ view, m, w, h, touch, sides = 'all', rotate, upsideDown, onResize, onRotate }: HandlesProps) {
  const at = (hx: number, hy: number) => view.at(apply(m, { x: hx * w, y: hy * h }));
  const u = unit({ x: m[0], y: m[1] }), v = unit({ x: m[2], y: m[3] }), a = at(0, 0), b = at(1, 0), d = at(0, 1);
  const across = Math.hypot(b.x - a.x, b.y - a.y), down = Math.hypot(d.x - a.x, d.y - a.y);
  // On a small box the handles move outward, so its middle can still be grabbed.
  const room = touch ? 44 : 22, out = { x: Math.max(0, Math.min(touch ? 16 : 8, (room - across) / 2)), y: Math.max(0, Math.min(touch ? 16 : 8, (room - down) / 2)) };
  const need = touch ? 92 : 44, hit = touch ? 20 : 9;

  const shown = GRIPS.filter(g => isCorner(g) || (g.hx === 0.5 ? across >= need : down >= need || sides === 'wide')).sort((p, q) => Number(isCorner(p)) - Number(isCorner(q)));
  const top = upsideDown ? 1 : 0, spot = (hy: number, gap: number) => plus(at(0.5, hy), v, (hy ? 1 : -1) * (gap + out.y));
  const gap = touch ? 38 : 27, high = spot(top, gap), low = spot(1 - top, gap), fits = (p: Pt) => p.y > 14 && p.y < view.canvas.h - 14;
  // Fingers cover what is above them, so on touch the handle hangs below. It changes sides near the edge of the canvas.
  const turn = touch ? (fits(low) ? low : high) : fits(high) || !fits(low) ? high : low, stem = turn === high ? at(0.5, top) : at(0.5, 1 - top);

  return (
    <g className="cv-handles">
      {rotate && onRotate && <>
        <path className="cv-stem" d={`M${stem.x} ${stem.y}L${turn.x} ${turn.y}`} />
        <circle className="cv-turn" cx={turn.x} cy={turn.y} r={touch ? 9 : 6} />
        <circle className="cv-hit" data-cv="rotate" cx={turn.x} cy={turn.y} r={touch ? 22 : 12} style={{ cursor: ROTATE_CURSOR }} onPointerDown={e => grab(e, () => onRotate(toSlide(e), ROTATE_CURSOR))} />
      </>}
      {shown.map(g => {
        const sx = (g.hx - 0.5) * 2, sy = (g.hy - 0.5) * 2, corner = isCorner(g), dir = { x: u.x * sx + v.x * sy, y: u.y * sx + v.y * sy }, cursor = cursorAlong(dir);
        // Short text boxes keep their width handles, moved clear of the corners.
        const aside = !corner && g.hy === 0.5 && down < need ? Math.min(touch ? 24 : 9, (need - down) / 3) : 0;
        const p = plus(plus(at(g.hx, g.hy), u, sx * (out.x + aside)), v, sy * out.y), size = touch ? 7 : 5;
        const angle = (Math.atan2(g.hx === 0.5 ? u.y : v.y, g.hx === 0.5 ? u.x : v.x) * 180) / Math.PI, long = touch ? 22 : 14, thin = touch ? 8 : 6;
        return (
          <g key={`${g.hx}${g.hy}`}>
            {corner ? <circle className="cv-knob" cx={p.x} cy={p.y} r={size} />
              : <rect className="cv-knob" x={-long / 2} y={-thin / 2} width={long} height={thin} rx={thin / 2} transform={`translate(${p.x} ${p.y}) rotate(${angle})`} />}
            <circle className="cv-hit" data-cv={`size-${g.hx}-${g.hy}`} cx={p.x + dir.x * (touch ? 4 : 1)} cy={p.y + dir.y * (touch ? 4 : 1)} r={hit} style={{ cursor }}
              onPointerDown={e => grab(e, () => onResize(g, toSlide(e), cursor))} />
          </g>
        );
      })}
    </g>
  );
}
