import { useMemo } from 'react';
import type { Deck, Theme } from '../../../model/types';
import { THEME_COLOR_KEYS } from '../../../model/color';
import { DEFAULT_THEME, defaultSettings, makeSlide, makeText, makeTextElement, presetShape, solid, uid } from '../../../model/factory';
import { fontStack, registerFonts } from '../../../fonts';
import { ColorField, t, tl, usePhone } from '../../../ui';
import { setTheme } from '../../actions';
import { mutate, useEditor } from '../../store';
import { loadFamily } from '../../inspector/fontLoad';
import { SlidePicture } from '../rail/SlideThumb';
import { COLOR_NAMES, FONT_PAIRS, THEMES } from './themes';

registerFonts();

const SAMPLE_SIZE = { w: 640, h: 360 };
/** A small slide that shows what a theme does: both fonts, both text colours, panel and accents. */
function sample(theme: Theme): Pick<Deck, 'size' | 'theme' | 'assets' | 'settings' | 'slides'> {
  const slide = makeSlide({ id: uid(), elements: [
    presetShape('rect', 0, 252, 640, 108, { fill: solid('@bg2') }),
    makeTextElement(makeText(t('Heading', 'หัวเรื่อง'), { font: '@heading', size: 82, weight: 700 }), 34, 46, 580, 110),
    makeTextElement(makeText(t('Text looks like this', 'ข้อความเป็นแบบนี้'), { size: 38, color: '@text2' }), 34, 160, 580, 60),
    ...([1, 2, 3, 4, 5, 6] as const).map(n => presetShape('ellipse', 44 + (n - 1) * 76, 278, 56, 56, { fill: solid(`@accent${n}`) })),
  ] });
  return { size: SAMPLE_SIZE, theme, assets: {}, settings: defaultSettings(), slides: [slide] };
}

const sameTheme = (a: Theme, b: Theme): boolean => a.fonts.heading === b.fonts.heading && a.fonts.body === b.fonts.body && THEME_COLOR_KEYS.every(k => a.colors[k] === b.colors[k]);

/** Fonts are fetched first, so text boxes are measured with them when the theme changes. */
async function apply(theme: Theme): Promise<void> {
  await Promise.all([loadFamily(theme.fonts.heading), loadFamily(theme.fonts.body)]);
  setTheme(theme);
}

export function ThemePanel() {
  const theme = useEditor(s => s.deck?.theme) ?? DEFAULT_THEME;
  const width = usePhone() ? 108 : 126;
  const samples = useMemo(() => THEMES.map(x => ({ ...x, deck: sample(x.theme) })), []);
  return (
    <>
      <p className="ui-hint">{t('A theme changes the colours and fonts of every slide. Colours you picked yourself stay.', 'ธีมเปลี่ยนสีและฟอนต์ของทุกสไลด์ สีที่คุณเลือกเองจะคงเดิม')}</p>
      <div className="ip-themes" style={{ gridTemplateColumns: `repeat(auto-fill, ${width}px)` }}>
        {samples.map(x => (
          <button key={x.theme.name} type="button" aria-pressed={sameTheme(x.theme, theme)} onClick={() => { void apply(x.theme); }}>
            <SlidePicture slide={x.deck.slides[0]} deck={x.deck} width={width} /><span>{tl(x.label)}</span>
          </button>
        ))}
      </div>
      <section className="ip-group">
        <h3>{t('Colours', 'สี')}</h3>
        <div className="ip-colors">
          {THEME_COLOR_KEYS.map(k => (
            <div key={k}><ColorField label={tl(COLOR_NAMES[k])} value={theme.colors[k]}
              onChange={c => { if (c.startsWith('#')) mutate(deck => { deck.theme.colors[k] = c.slice(0, 7); }, { key: `theme-${k}` }); }} /><span>{tl(COLOR_NAMES[k])}</span></div>
          ))}
        </div>
      </section>
      <section className="ip-group">
        <h3>{t('Font pairs', 'คู่ฟอนต์')}</h3>
        <div className="ip-pairs">
          {FONT_PAIRS.map(p => (
            <button key={p.heading + p.body} type="button" aria-pressed={p.heading === theme.fonts.heading && p.body === theme.fonts.body}
              onClick={() => { void apply({ ...useEditor.getState().deck!.theme, fonts: { ...p } }); }}>
              <b style={{ fontFamily: fontStack(p.heading, theme) }}>{t('Heading', 'หัวเรื่อง')}</b>
              <span style={{ fontFamily: fontStack(p.body, theme) }}>{t('Body text', 'เนื้อความ')}</span>
              <small>{p.heading === p.body ? p.heading : `${p.heading}, ${p.body}`}</small>
            </button>
          ))}
        </div>
      </section>
    </>
  );
}
