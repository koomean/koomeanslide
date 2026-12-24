import type { Deck, Id, Paint, Slide, Theme } from '../model/types';
import { AssetMetaProvider } from './assets';
import { ElementView, type RenderMode } from './ElementView';
import { LiveContext, useFontsVersion, useSafeId } from './live';
import { PaintDefs, paintRef } from './PaintDefs';
import { num } from './pathdata';
import { fontStack } from '../fonts';
import { resolveColor } from '../model/color';
import type { PartBy } from './text/segment';
import './render.css';

export interface SlideViewProps {
  slide: Slide;
  deck: Pick<Deck, 'size' | 'theme' | 'assets' | 'settings' | 'slides'>;
  mode: RenderMode;
  /** element whose text is being edited in place */
  hideTextId?: Id;
  /** elements whose text is animated in parts */
  splits?: Map<Id, PartBy>;
  /** Receives every .ks-el node, group children included. Pass a stable function. */
  elementRef?: (id: Id, node: HTMLElement | null) => void;
}

/** Slide background as SVG content, shared with the exported file. */
export function BackgroundArt({ paint, w, h, theme }: { paint: Paint; w: number; h: number; theme: Theme }) {
  const id = useSafeId();
  return (
    <>
      <PaintDefs id={id} paint={paint} box={{ x: 0, y: 0, w, h }} theme={theme} />
      <rect width={num(w)} height={num(h)} fill={paintRef(paint, theme, id)} />
    </>
  );
}

/** The slide's place in the deck, bottom right. Slides made on the fly, such as a morph frame, have none. */
export function SlideNumberArt({ slide, deck }: Pick<SlideViewProps, 'slide' | 'deck'>) {
  useFontsVersion();
  const index = deck.settings.showSlideNumbers ? deck.slides.findIndex(s => s.id === slide.id) : -1;
  if (index < 0) return null;
  const { w, h } = deck.size, size = h * 0.025;
  return (
    <text x={num(w - h * 0.045)} y={num(h - h * 0.045)} textAnchor="end" fontFamily={fontStack('@body', deck.theme)} fontSize={num(size)} fill={resolveColor(deck.theme, '@text')} fillOpacity="0.6">
      {index + 1}
    </text>
  );
}

export function SlideView({ slide, deck, mode, hideTextId, splits, elementRef }: SlideViewProps) {
  const { theme, size: { w, h } } = deck, bg = slide.background;
  return (
    <LiveContext value={mode !== 'static'}>
      <AssetMetaProvider value={deck.assets}>
        <div className={`ks-slide ks-${mode}`} data-slide={slide.id} style={{ width: w, height: h }}>
          <div className="ks-bg" style={bg.type === 'solid' ? { backgroundColor: resolveColor(theme, bg.color) } : undefined}>
            {bg.type !== 'solid' && bg.type !== 'none' && <svg viewBox={`0 0 ${w} ${h}`} preserveAspectRatio="none"><BackgroundArt paint={bg} w={w} h={h} theme={theme} /></svg>}
          </div>
          {slide.elements.map(el => (
            <ElementView key={el.id} el={el} theme={theme} mode={mode} onRef={elementRef} split={splits?.get(el.id)} hideText={hideTextId === el.id || undefined}
              splits={el.type === 'group' ? splits : undefined} hideTextId={el.type === 'group' ? hideTextId : undefined} />
          ))}
          {deck.settings.showSlideNumbers && <svg className="ks-number" width={w} height={h}><SlideNumberArt slide={slide} deck={deck} /></svg>}
        </div>
      </AssetMetaProvider>
    </LiveContext>
  );
}
