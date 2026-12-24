import { useState } from 'react';
import type { ImageElement, LineElement, Rect, SlideElement, TextElement, Theme } from '../model/types';
import { useAssetUrl } from './assets';
import { hasFilters, PictureFilter, ShadowFilter } from './filters';
import { usePaintHook } from './live';
import { PaintDefs, paintRef } from './PaintDefs';
import { num } from './pathdata';
import { geometryDetails, geometryInset, geometryPath, lineHeads, linePath, presetPath } from './shapes';
import { hasStroke, isVisible, strokeAttrs, Surface } from './surface';
import { resolveColor } from '../model/color';
import type { PartBy } from './text/segment';
import { TextView } from './text/TextView';

export interface ArtProps<T extends SlideElement = SlideElement> {
  el: T;
  theme: Theme;
  /** unique prefix for gradients and filters */
  uid: string;
  split?: PartBy;
  hideText?: boolean;
  /** adds a wide invisible stroke, so thin lines are easy to click */
  hit?: boolean;
}

const boxOf = (el: SlideElement): Rect => ({ x: 0, y: 0, w: el.w, h: el.h });

const textBoxPath = (el: TextElement): string => {
  const side = Math.min(el.w, el.h);
  return el.radius && side > 0 ? presetPath('roundRect', el.w, el.h, { r: Math.min(0.5, el.radius / side) }) : presetPath('rect', el.w, el.h, {});
};

/** Outline that glass is clipped to, in the element's own box. Lines have none. */
export function surfacePath(el: SlideElement): { d: string; evenOdd: boolean } | null {
  switch (el.type) {
    case 'shape': return { d: geometryPath(el.geom, el.w, el.h), evenOdd: el.geom.kind === 'path' && !!el.geom.evenOdd };
    case 'image': return { d: geometryPath(el.mask, el.w, el.h), evenOdd: el.mask.kind === 'path' && !!el.mask.evenOdd };
    case 'text': return { d: textBoxPath(el), evenOdd: false };
    case 'group': return { d: presetPath('rect', el.w, el.h, {}), evenOdd: false };
    case 'line': return null;
  }
}

/** Everything an element draws, as pure SVG in its own box. Groups draw only their glass; their children are placed by the caller. */
export function ElementArt({ el, ...rest }: ArtProps) {
  switch (el.type) {
    case 'shape': {
      const { theme, uid, split, hideText } = rest, surface = surfacePath(el)!;
      const inset = geometryInset(el.geom, el.w, el.h), bare = !el.glass && !isVisible(el.fill, theme) && !hasStroke(el.stroke, theme);
      return (
        <>
          <Surface uid={uid} d={surface.d} evenOdd={surface.evenOdd} box={boxOf(el)} theme={theme} fill={el.fill} stroke={el.stroke} shadow={el.shadow} glass={el.glass} details={geometryDetails(el.geom, el.w, el.h)} />
          {el.text && !hideText && (
            <g transform={inset.l || inset.t ? `translate(${num(inset.l)} ${num(inset.t)})` : undefined}>
              <TextView body={el.text} w={Math.max(1, el.w - inset.l - inset.r)} h={Math.max(1, el.h - inset.t - inset.b)} theme={theme} split={split} shadow={bare ? el.shadow : undefined} />
            </g>
          )}
        </>
      );
    }
    case 'text': {
      const { theme, uid, split, hideText } = rest, bare = !el.glass && !isVisible(el.fill, theme) && !hasStroke(el.stroke, theme);
      return (
        <>
          {!bare && <Surface uid={uid} d={textBoxPath(el)} box={boxOf(el)} theme={theme} fill={el.fill} stroke={el.stroke} shadow={el.shadow} glass={el.glass} />}
          {!hideText && <TextView body={el.text} w={el.w} h={el.h} theme={theme} split={split} shadow={bare ? el.shadow : undefined} />}
        </>
      );
    }
    case 'image': return <PictureArt el={el} {...rest} />;
    case 'line': return <LineArt el={el} {...rest} />;
    case 'group': return el.glass ? <Surface uid={rest.uid} d={surfacePath(el)!.d} box={boxOf(el)} theme={rest.theme} glass={el.glass} /> : null;
  }
}

function PictureArt({ el, theme, uid }: ArtProps<ImageElement>) {
  const href = useAssetUrl(el.assetId);
  const [broken, setBroken] = useState<string | null>(null);
  const { d, evenOdd } = surfacePath(el)!, { crop, filters: f } = el, box = boxOf(el);
  const missing = !href || broken === href;
  // The whole picture is laid out so that its cropped part exactly fills the box.
  const cw = Math.max(0.001, crop.w), ch = Math.max(0.001, crop.h);
  let full: Rect = { x: (-crop.x / cw) * el.w, y: (-crop.y / ch) * el.h, w: el.w / cw, h: el.h / ch };
  if (f.blur > 0) {
    // Blurring fades a picture's edges. A slightly larger picture keeps the frame filled to its rim.
    const kx = (4 * f.blur) / Math.max(1, el.w), ky = (4 * f.blur) / Math.max(1, el.h), k = 1 + Math.max(kx, ky);
    full = { x: el.w / 2 + (full.x - el.w / 2) * k, y: el.h / 2 + (full.y - el.h / 2) * k, w: full.w * k, h: full.h * k };
  }
  const filtered = !missing && hasFilters(f);
  const picture = (
    <g clipPath={`url(#${uid}m)`}>
      {missing ? <Placeholder w={el.w} h={el.h} /> : (
        <image href={href} x={num(full.x)} y={num(full.y)} width={num(Math.max(0.01, full.w))} height={num(Math.max(0.01, full.h))} preserveAspectRatio="none"
          filter={filtered ? `url(#${uid}p)` : undefined} onError={() => setBroken(href ?? null)} />
      )}
    </g>
  );
  return (
    <>
      <clipPath id={`${uid}m`}><path d={d} clipRule={evenOdd ? 'evenodd' : undefined} /></clipPath>
      {filtered && <PictureFilter id={`${uid}p`} region={box} f={f} />}
      {el.shadow && (
        // Made from the picture itself, so a cut-out casts its own outline and not a rectangle.
        <>
          <ShadowFilter id={`${uid}ps`} region={box} dx={el.shadow.dx} dy={el.shadow.dy} std={Math.max(0, el.shadow.blur) / 2} spread={el.shadow.spread} color={resolveColor(theme, el.shadow.color)} />
          <g filter={`url(#${uid}ps)`}>{picture}</g>
        </>
      )}
      {el.glass && <Surface uid={`${uid}g`} d={d} box={box} theme={theme} glass={el.glass} evenOdd={evenOdd} />}
      {picture}
      {hasStroke(el.stroke, theme) && <Surface uid={`${uid}o`} d={d} box={box} theme={theme} stroke={el.stroke} evenOdd={evenOdd} />}
    </>
  );
}

/** Quiet stand-in for a picture that has not loaded or is missing. */
function Placeholder({ w, h }: { w: number; h: number }) {
  const s = Math.min(w, h, 160) * 0.4, x = (w - s) / 2, y = (h - s * 0.8) / 2;
  return (
    <>
      <rect width={num(w)} height={num(h)} fill="#e6eaf0" />
      <g transform={`translate(${num(x)} ${num(y)}) scale(${num(s / 40)})`} fill="none" stroke="#aab5c5" strokeWidth="2.4" strokeLinejoin="round" strokeLinecap="round">
        <rect x="1.2" y="1.2" width="37.6" height="29.6" rx="4" />
        <circle cx="12" cy="11" r="3" />
        <path d="M2 26L13 17L20 23L28 14L38 23" />
      </g>
    </>
  );
}

function LineArt({ el, theme, uid, hit }: ArtProps<LineElement>) {
  const hook = usePaintHook();
  const d = linePath(el), heads = lineHeads(el), { stroke } = el;
  if (!hasStroke(stroke, theme)) return hit ? <path className="ks-hit" d={d} fill="none" stroke="transparent" strokeWidth="14" /> : null;
  const paint = hook('stroke', paintRef(stroke.paint, theme, `${uid}s`));
  const std = Math.max(0, el.shadow?.blur ?? 0) / 2, reach = stroke.width * 3 + 8;
  return (
    <>
      <PaintDefs id={`${uid}s`} paint={stroke.paint} box={boxOf(el)} theme={theme} />
      {hit && <path className="ks-hit" d={d} fill="none" stroke="transparent" strokeWidth={num(Math.max(14, stroke.width + 8))} />}
      {el.shadow && (
        <>
          <ShadowFilter id={`${uid}ls`} region={{ x: -reach, y: -reach, w: el.w + 2 * reach, h: el.h + 2 * reach }} dx={el.shadow.dx} dy={el.shadow.dy} std={std} spread={el.shadow.spread} color={resolveColor(theme, el.shadow.color)} />
          <g filter={`url(#${uid}ls)`}>
            <path d={d} fill="none" stroke="#000000" {...strokeAttrs(stroke, d)} pathLength={1} />
            {heads.map(x => <path key={x.at} d={x.d} fill="#000000" />)}
          </g>
        </>
      )}
      <path className="ks-draw" pathLength={1} d={d} fill="none" stroke={paint} {...strokeAttrs(stroke, d)} />
      {heads.map(x => <path key={x.at} className="ks-head" data-at={x.at} d={x.d} fill={paint} />)}
    </>
  );
}
