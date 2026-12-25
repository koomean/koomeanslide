import { memo, useMemo } from 'react';
import type { TextElement } from '../../../model/types';
import { DEFAULT_THEME } from '../../../model/factory';
import { useFontsVersion } from '../../../render/live';
import { fontStack, registerFonts } from '../../../fonts';
import { textHeight, textWidth } from '../../../render/text/layout';
import { t, tl } from '../../../ui';
import { addElements, placeCentred } from '../../actions';
import { setHeightKeepingTop } from '../../textHeights';
import { useEditor } from '../../store';
import { MiniElement } from '../MiniElement';
import { loadFonts } from '../../inspector/fontLoad';
import { dropAt, useDragOut } from './dragInsert';
import { PLAIN, STYLED, type TextSample } from './textPresets';

registerFonts();

const words = (sample: TextSample): string => {
  if (sample.id === 'heading') return t('Heading', 'หัวเรื่อง');
  if (sample.id === 'subheading') return t('Subheading', 'หัวเรื่องรอง');
  if (sample.id === 'body') return t('Write your text here', 'พิมพ์ข้อความที่นี่');
  if (sample.id === 'list') return t('First point\nSecond point\nThird point', 'ข้อแรก\nข้อที่สอง\nข้อที่สาม');
  return t('Your text', 'ข้อความ');
};

/** Builds the box and gives it the right height before it lands, so it is centred by what is really seen. */
async function make(sample: TextSample): Promise<TextElement> {
  const el = sample.build(words(sample)), theme = useEditor.getState().deck?.theme ?? DEFAULT_THEME;
  await loadFonts(theme, el.text);
  if (el.text.fit === 'height') setHeightKeepingTop(el, textHeight(el.text, el.w, theme));
  return el;
}

export function TextPanel({ onDone }: { onDone(): void }) {
  const theme = useEditor(s => s.deck?.theme) ?? DEFAULT_THEME;
  return (
    <>
      <div className="ip-plain">{PLAIN.map(p => <PlainTile key={p.id} sample={p} onDone={onDone} family={fontStack(p.id === 'heading' || p.id === 'subheading' ? '@heading' : '@body', theme)} />)}</div>
      <section className="ip-group">
        <h3>{t('Styles', 'สไตล์สำเร็จรูป')}</h3>
        <div className="ip-styles">{STYLED.map(p => <StyleTile key={p.id} sample={p} onDone={onDone} />)}</div>
      </section>
    </>
  );
}

const add = (sample: TextSample, done: () => void) => { void make(sample).then(el => { addElements([placeCentred(el)]); done(); }); };

function PlainTile({ sample, family, onDone }: { sample: TextSample; family: string; onDone(): void }) {
  const drag = useDragOut(at => { void make(sample).then(el => dropAt(el, at)); });
  return <button type="button" className={`ip-plain-${sample.id}`} style={{ fontFamily: family }} {...drag} onClick={() => add(sample, onDone)}>{tl(sample.label)}</button>;
}

const StyleTile = memo(function StyleTile({ sample, onDone }: { sample: TextSample; onDone(): void }) {
  const theme = useEditor(s => s.deck?.theme) ?? DEFAULT_THEME, fonts = useFontsVersion();
  const shown = useMemo(() => {
    const el = sample.build(words(sample));
    // Trimmed to the words, so the tile is filled whatever the box around them is.
    if (!el.text.curve) { el.w = textWidth(el.text, theme) + 24; el.h = textHeight(el.text, el.w, theme); }
    return el;
  }, [sample, theme, fonts]);   // fonts: measured again when they arrive
  const drag = useDragOut(at => { void make(sample).then(el => dropAt(el, at)); });
  return (
    <button type="button" className={`ip-style${sample.dark ? ' is-dark' : ''}`} title={tl(sample.label)} aria-label={tl(sample.label)} {...drag} onClick={() => add(sample, onDone)}>
      <MiniElement el={shown} theme={theme} w={124} h={70} pad={10} />
    </button>
  );
});
