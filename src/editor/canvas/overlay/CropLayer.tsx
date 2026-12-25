/** The picture being cropped: all of it faintly, the part inside the frame as it will look. */
import { useEffect, useLayoutEffect } from 'react';
import { apply } from '../../../model/transform';
import { ElementArt } from '../../../render/ElementArt';
import { useAssetUrl } from '../../../render/assets';
import { setTool, useEditor } from '../../store';
import { GRIPS, isCorner } from '../boxMath';
import { useCanvas } from '../canvasStore';
import { matrixOf } from '../gestures/move';
import { takePress } from '../gestures/press';
import { nodeOf } from '../onScreen';
import { closeCrop, cropOf, openCrop, pressFrame, pressPicture, useCrop } from '../tools/crop';
import { cursorAlong } from './Handles';
import { polygon, useViewBox } from './useViewBox';

export function CropLayer() {
  const id = useEditor(s => (s.tool.id === 'crop' ? s.tool.elementId : null));
  return id ? <Crop key={id} id={id} /> : null;
}

function Crop({ id }: { id: string }) {
  const at = useCrop(s => s.at), draft = useCrop(s => s.draft), theme = useEditor(s => s.deck?.theme), view = useViewBox(), touch = useCanvas(s => s.touch);
  const url = useAssetUrl(at?.el.assetId ?? ''), zoom = view.zoom;
  useLayoutEffect(() => {
    if (!openCrop(id)) { setTool({ id: 'select' }); return; }
    return () => closeCrop(true);
  }, [id]);
  // The drawn picture steps aside while this layer shows the draft in its place.
  useEffect(() => {
    const node = at && nodeOf(id);
    if (!node) return;
    node.style.visibility = 'hidden';
    return () => { node.style.visibility = ''; };
  }, [at, id]);
  if (!at || !theme) return null;

  const m = matrixOf(at), { frame: f, picture: p } = draft, on = (x: number, y: number) => view.at(apply(m, { x, y }));
  const quad = (r: typeof f) => polygon([on(r.x, r.y), on(r.x + r.w, r.y), on(r.x + r.w, r.y + r.h), on(r.x, r.y + r.h)]);
  const css = `matrix(${m[0] * zoom} ${m[1] * zoom} ${m[2] * zoom} ${m[3] * zoom} ${view.o.x + m[4] * zoom} ${view.o.y + m[5] * zoom})`;
  const press = (e: React.PointerEvent, run: () => void) => { if (!takePress(e.nativeEvent)) return; e.stopPropagation(); run(); };
  const u = { x: m[0], y: m[1] }, v = { x: m[2], y: m[3] }, third = (k: number) => k / 3;
  return (
    <g className="cv-crop">
      <rect className="cv-shade" width={view.canvas.w} height={view.canvas.h} onPointerDown={e => press(e, () => pressPicture(e.nativeEvent, true))} />
      <g transform={css}>
        {url && <image href={url} x={p.x} y={p.y} width={p.w} height={p.h} preserveAspectRatio="none" opacity="0.38" />}
        <svg x={f.x} y={f.y} width={f.w} height={f.h} overflow="visible"><ElementArt el={{ ...at.el, x: 0, y: 0, w: f.w, h: f.h, crop: cropOf(draft), shadow: undefined }} theme={theme} uid="cv-crop" /></svg>
      </g>
      <path className="cv-picture-edge" d={quad(p)} />
      <path className="cv-crop-area" d={quad(p)} onPointerDown={e => press(e, () => pressPicture(e.nativeEvent, false))} />
      <path className="cv-thirds" d={[1, 2].map(k => {
        const a = on(f.x + f.w * third(k), f.y), b = on(f.x + f.w * third(k), f.y + f.h), c = on(f.x, f.y + f.h * third(k)), d = on(f.x + f.w, f.y + f.h * third(k));
        return `M${a.x} ${a.y}L${b.x} ${b.y}M${c.x} ${c.y}L${d.x} ${d.y}`;
      }).join('')} />
      <path className="cv-box" d={quad(f)} />
      {GRIPS.map(g => {
        const q = on(f.x + g.hx * f.w, f.y + g.hy * f.h), sx = (g.hx - 0.5) * 2, sy = (g.hy - 0.5) * 2, cursor = cursorAlong({ x: u.x * sx + v.x * sy, y: u.y * sx + v.y * sy });
        const turn = (Math.atan2(u.y, u.x) * 180) / Math.PI, mirror = u.x * v.y - u.y * v.x < 0 ? -1 : 1, len = 11;
        // Corner brackets and short bars, as on a camera frame, to tell this from resizing.
        const d = isCorner(g) ? `M${-sx * len} 0H0V${-sy * len}` : g.hx === 0.5 ? `M${-len * 0.8} 0H${len * 0.8}` : `M0 ${-len * 0.8}V${len * 0.8}`;
        return (
          <g key={`${g.hx}${g.hy}`} transform={`translate(${q.x} ${q.y})`}>
            <path className="cv-bracket" d={d} transform={`rotate(${turn}) scale(1 ${mirror})`} />
            <circle className="cv-hit" data-cv={`crop-${g.hx}-${g.hy}`} r={touch ? 22 : 12} style={{ cursor }} onPointerDown={e => press(e, () => pressFrame(e.nativeEvent, g, cursor))} />
          </g>
        );
      })}
    </g>
  );
}
