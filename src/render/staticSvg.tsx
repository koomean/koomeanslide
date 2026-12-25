import { renderToStaticMarkup } from 'react-dom/server';
import type { Deck, Id, Slide, SlideElement, Theme } from '../model/types';
import { isUnseen } from '../model/placeholder';
import { elementMatrix, IDENTITY, multiply, walk, type Mat } from '../model/transform';
import { resolveColor } from '../model/color';
import { AssetMetaProvider, AssetProvider } from './assets';
import { ElementArt, surfacePath } from './ElementArt';
import { hasGlass } from './ElementView';
import { BlurFilter, ShadowFilter } from './filters';
import { LiveContext, useSafeId } from './live';
import { matrixAttr } from './PaintDefs';
import { num } from './pathdata';
import { BackgroundArt, SlideNumberArt } from './SlideView';

export interface SlideSvgOptions {
  /** URL of a picture. Use data URLs when the SVG will be loaded as an image, which cannot fetch anything. */
  assetHref: (id: Id) => string | undefined;
  /** also draw hidden elements and untouched placeholders */
  hidden?: boolean;
  /** @font-face rules from embedFontCss, placed in the file */
  css?: string;
  /** Default true. False leaves the slide's background out. */
  background?: boolean;
  /** Draw only the top-level elements from (inclusive) to (exclusive), for exporters that blur behind glass. */
  range?: [from: number, to: number];
  /** Elements to draw without their text */
  mute?: ReadonlySet<Id>;
}

type Deckish = Pick<Deck, 'size' | 'theme' | 'assets' | 'settings' | 'slides'>;

function StaticElement({ el, theme, hidden, mute }: { el: SlideElement; theme: Theme; hidden: boolean; mute?: ReadonlySet<Id> }) {
  const uid = useSafeId();
  if (isUnseen(el) && !hidden) return null;
  const box = { x: 0, y: 0, w: el.w, h: el.h };
  let content = (
    <>
      <ElementArt el={el} theme={theme} uid={uid} hideText={mute?.has(el.id)} />
      {el.type === 'group' && el.children.map(c => <StaticElement key={c.id} el={c} theme={theme} hidden={hidden} mute={mute} />)}
    </>
  );
  if (el.type === 'group' && el.shadow) {
    const s = el.shadow;
    content = (
      <g filter={`url(#${uid}gs)`}>
        <ShadowFilter id={`${uid}gs`} region={{ x: -el.w, y: -el.h, w: el.w * 3, h: el.h * 3 }} dx={s.dx} dy={s.dy} std={Math.max(0, s.blur) / 2} spread={0} color={resolveColor(theme, s.color)} keep />
        {content}
      </g>
    );
  }
  if (el.blur) {
    // Bubble tails, shadows and text may reach past the box, so the blurred area is generous.
    const reach = Math.max(el.w, el.h) * 0.5 + 60;
    content = (
      <g filter={`url(#${uid}b)`}>
        <BlurFilter id={`${uid}b`} region={{ x: box.x - reach, y: box.y - reach, w: box.w + 2 * reach, h: box.h + 2 * reach }} x={el.blur} />
        {content}
      </g>
    );
  }
  return (
    <g data-id={el.id} transform={matrixAttr(elementMatrix(el))} opacity={el.opacity < 1 ? num(el.opacity) : undefined}
      style={el.blend && el.blend !== 'normal' ? { mixBlendMode: el.blend } : undefined}>
      {content}
    </g>
  );
}

let documents = 0;

/** One whole slide as a standalone SVG document. No HTML inside, so any SVG reader can draw it. */
export function renderSlideSvg(slide: Slide, deck: Deckish, opts: SlideSvgOptions): string {
  const { w, h } = deck.size, [from, to] = opts.range ?? [0, slide.elements.length];
  const clip = `ksc${++documents}`;
  const markup = renderToStaticMarkup(
    <LiveContext value={false}>
      <AssetProvider value={opts.assetHref}>
        <AssetMetaProvider value={deck.assets}>
          <svg xmlns="http://www.w3.org/2000/svg" width={w} height={h} viewBox={`0 0 ${w} ${h}`}>
            <clipPath id={clip}><rect width={w} height={h} /></clipPath>
            <g clipPath={`url(#${clip})`} style={{ isolation: 'isolate' }}>
              {opts.background !== false && <BackgroundArt paint={slide.background} w={w} h={h} theme={deck.theme} />}
              {slide.elements.slice(from, to).map(el => <StaticElement key={el.id} el={el} theme={deck.theme} hidden={!!opts.hidden} mute={opts.mute} />)}
              {to >= slide.elements.length && <SlideNumberArt slide={slide} deck={deck} />}
            </g>
          </svg>
        </AssetMetaProvider>
      </AssetProvider>
    </LiveContext>,
    // Two documents pasted into one page must not share gradient ids.
    { identifierPrefix: `d${documents}` },
  );
  if (!opts.css) return markup;
  const at = markup.indexOf('>') + 1;
  const css = opts.css.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;');
  return `${markup.slice(0, at)}<style>${css}</style>${markup.slice(at)}`;
}

/** Elements that blur what is behind them. In the SVG they appear as tint and edge only. */
export function glassLayers(slide: Slide): Id[] {
  return glassRegions(slide).map(g => g.id);
}

export interface GlassRegion {
  id: Id;
  /** index of the top-level element it belongs to: draw range [0, index) first, blur that, then go on from index */
  index: number;
  /** outline in its own box; `matrix` takes it to the slide */
  d: string;
  evenOdd: boolean;
  matrix: Mat;
  blur: number;
  saturation: number;
  /** its own opacity times that of the groups around it */
  opacity: number;
}

/** What an exporter needs to paint the frosted blur itself, back to front. */
export function glassRegions(slide: Slide): GlassRegion[] {
  const out: GlassRegion[] = [];
  slide.elements.forEach((top, index) => {
    const alpha = new Map<Id, number>();
    walk([top], (el, parent, matrix) => {
      const above = parent ? alpha.get(parent.id) ?? 0 : 1, opacity = isUnseen(el) ? 0 : above * el.opacity;
      alpha.set(el.id, opacity);
      const surface = hasGlass(el) && opacity > 0 ? surfacePath(el) : null;
      if (surface && el.glass) out.push({ id: el.id, index, ...surface, matrix: multiply(matrix, elementMatrix(el)), blur: el.glass.blur, saturation: el.glass.saturation, opacity });
    }, null, IDENTITY);
  });
  return out;
}
