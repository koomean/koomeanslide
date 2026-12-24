import { memo, type ReactNode } from 'react';
import type { Shadow, TextBody, Theme } from '../../model/types';
import { resolveColor } from '../../model/color';
import { invert, type Mat } from '../../model/transform';
import { matrixAttr, PaintDefs, paintRef } from '../PaintDefs';
import { useFontsVersion, usePaintHook, useSafeId } from '../live';
import { num } from '../pathdata';
import { GlassDefs, glassShadow, glassShine, neonCore, outlineWidth, underLayers, type LayerInput } from './effects';
import { buildScene, hugPath, type Piece, type TextScene } from './scene';
import type { PartBy } from './segment';

export interface TextViewProps {
  body: TextBody;
  w: number;
  h: number;
  theme: Theme;
  /** wraps each paragraph, word or letter in its own <g class="ks-part"> */
  split?: PartBy;
  /** Prefix for ids inside, only to make the markup easier to read. Uniqueness does not depend on it. */
  id?: string;
  /** The element's own shadow, for text on a transparent box. */
  shadow?: Shadow;
}

/** Characters XML cannot hold would make an exported SVG unreadable. */
const printable = (text: string): string => text.toWellFormed().replace(/[\u0000-\u0008\u000b-\u001f\ufffe\uffff]/g, '').replace(/\t/g, ' ');

const decoration = (p: Piece) => [p.style.underline && 'underline', p.style.strike && 'line-through'].filter(Boolean).join(' ') || undefined;

function glyphs(p: Piece, key: number, paint?: { fill: string; fillOpacity?: string }): ReactNode {
  const s = p.style;
  if (!p.text.trim() && !s.underline && !s.strike) return null;
  return (
    <text key={key} x={num(p.x)} y={num(p.y)} transform={p.matrix && matrixAttr(p.matrix)} fontFamily={s.family} fontSize={num(s.size)} fontWeight={s.weight}
      fontStyle={s.italic ? 'italic' : undefined} letterSpacing={s.letterSpacing ? num(s.letterSpacing) : undefined} textDecoration={decoration(p)}
      xmlSpace="preserve" {...paint}>
      {printable(p.text)}
    </text>
  );
}

function highlights(pieces: Piece[]): ReactNode {
  return pieces.map((p, i) => p.style.highlight && p.style.highlight !== 'transparent'
    ? <rect key={`h${i}`} x={num(p.x)} y={num(p.y - p.style.ascent)} width={num(p.width)} height={num(p.style.ascent + p.style.descent)} transform={p.matrix && matrixAttr(p.matrix)} fill={p.style.highlight} />
    : null);
}

/** The rounded panel that hugs the lines, or a thick band under curved text. */
function backdrop(body: TextBody, scene: TextScene, theme: Theme, paragraph?: number): ReactNode {
  const b = body.effects.background;
  if (!b) return null;
  const color = resolveColor(theme, b.color), px = b.padding / scene.scaleX, py = (b.padding * 0.5) / scene.scaleY;
  const radius = b.radius / Math.sqrt(scene.scaleX * scene.scaleY);
  if (scene.bands.length) {
    return scene.bands.map((band, i) => <path key={i} d={band.d} fill="none" stroke={color} strokeWidth={num(band.thickness + py * 2)} strokeLinecap="round" strokeLinejoin="round" />);
  }
  const lines = paragraph === undefined ? scene.rects : scene.rects.filter(r => r.paragraph === paragraph);
  return <path className="ks-text-bg" d={hugPath(lines, px, py, radius)} fill={color} />;
}

/**
 * Draws a text body as pure SVG. Must sit inside an <svg>; the origin is the top-left corner of the text's box.
 * Every part keeps its own shadow, glow and outline, so they travel with it in a split animation.
 */
export const TextView = memo(function TextView({ body, w, h, theme, split, id = '', shadow }: TextViewProps) {
  useFontsVersion();
  const hook = usePaintHook();
  const uid = `${id.replace(/[^A-Za-z0-9_-]/g, '')}${useSafeId()}`;
  const scene = buildScene(body, w, h, theme, split);
  if (!scene.groups.length) return null;
  const { effects } = body, { outline, glass, neon } = effects;
  const paint = effects.fill && effects.fill.type !== 'none' ? effects.fill : null;
  const layered = !!(shadow || effects.shadow || effects.echo || effects.extrude || effects.glitch || neon || glass || outline);
  const curved = scene.groups.some(g => g.pieces.some(p => p.matrix));

  const fillOf = (p: Piece, key: string): { fill: string; fillOpacity?: string } => {
    if (outline?.hollow) return { fill: 'none' };
    if (paint) {
      const fill = hook('text', paintRef(paint, theme, p.matrix ? `${uid}f${key}` : `${uid}f`));
      return glass ? { fill, fillOpacity: num(Math.max(0.2, glass.opacity)) } : { fill };
    }
    if (glass) return { fill: hook('text', `url(#${uid}body)`) };
    return { fill: hook('text', neon ? neonCore(effects, theme) : p.style.color === 'transparent' ? 'none' : p.style.color) };
  };

  const groups = scene.groups.map(({ index, pieces, bounds }) => {
    const key = `p${index}`, input: LayerInput = { glyphs: `${uid}g${index}`, uid: `${uid}${key}`, bounds, effects, scene, theme, cast: shadow };
    const width = outlineWidth(effects, scene);
    const content = (
      <>
        {layered && <defs><g id={input.glyphs}>{pieces.map((p, i) => glyphs(p, i))}</g></defs>}
        {paint && curved && pieces.map((p, i) => p.matrix && <PaintDefs key={`d${i}`} id={`${uid}f${key}-${i}`} paint={paint} box={scene.block} theme={theme} undo={invert(p.matrix)} />)}
        {split === 'paragraph' && !curved && backdrop(body, scene, theme, scene.rects.find(r => r.line === pieces[0].line)?.paragraph)}
        {highlights(pieces)}
        {layered && underLayers(input)}
        {glass && glassShadow(input)}
        {outline && outline.width > 0 && (
          // On a layer below the fill, so half of the stroke hides behind the letters and they stay crisp.
          <use href={`#${input.glyphs}`} fill="none" stroke={hook('stroke', resolveColor(theme, outline.color))} strokeWidth={num(outline.hollow ? width : width * 2)} strokeLinejoin="round" />
        )}
        {pieces.map((p, i) => glyphs(p, i, fillOf(p, `${key}-${i}`)))}
        {glass && glassShine(input, `${uid}rim`)}
      </>
    );
    return split ? <g key={key} className="ks-part" data-i={index}>{content}</g> : <g key={key}>{content}</g>;
  });

  const scale = scene.scaleX !== 1 || scene.scaleY !== 1 ? `scale(${+scene.scaleX.toFixed(5)} ${+scene.scaleY.toFixed(5)})` : '';
  const transform = [scale, scene.shear && matrixAttr(scene.shear as Mat)].filter(Boolean).join(' ') || undefined;
  return (
    <g className="ks-text" transform={transform} textRendering="geometricPrecision">
      {paint && !curved && <PaintDefs id={`${uid}f`} paint={paint} box={scene.block} theme={theme} />}
      {glass && <GlassDefs uid={uid} glass={glass} theme={theme} />}
      {(split !== 'paragraph' || curved) && backdrop(body, scene, theme)}
      {groups}
    </g>
  );
});
