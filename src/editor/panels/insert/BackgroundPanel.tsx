import { useContext } from 'react';
import type { Paint } from '../../../model/types';
import { Button, ColorPanel, DeckColors, PaintField, Row, t, toast } from '../../../ui';
import { paintCss } from '../../../ui';
import { setBackground } from '../../actions';
import { currentSlide, useEditor } from '../../store';
import { pictureFill, withPicture } from '../pictures';

const g = (angle: number, ...colors: string[]): Paint => ({ type: 'linear', angle, stops: colors.map((color, i) => ({ at: i / (colors.length - 1), color })) });
const r = (cx: number, cy: number, radius: number, ...colors: string[]): Paint => ({ type: 'radial', cx, cy, r: radius, stops: colors.map((color, i) => ({ at: i / (colors.length - 1), color })) });

/** The first row follows the theme; the rest are fixed colours. */
export const GRADIENTS: Paint[] = [
  g(45, '@bg', '@bg2'), g(45, '@accent1', '@accent5'), g(45, '@accent1', '@accent6'), g(45, '@accent4', '@accent3'),
  g(60, '#0b1b3d', '#245beb', '#7fd3ff'), g(60, '#2a1a52', '#b13a8f', '#ff9a5a'), g(60, '#063b3a', '#1a8f6a', '#d7f2a0'), g(60, '#fff3d6', '#ffc2a1', '#f78fb3'),
  r(0.3, 0.2, 1.1, '#ffffff', '#dce8ff', '#b7c8f5'), r(0.7, 0.8, 1.1, '#ffd7a8', '#f27a7a', '#5a2a6e'), r(0.5, 0, 1.2, '#3b4d7a', '#141a2e'), g(90, '#f7f7f5', '#dfe3e8'),
];

export function useBackgroundEdit(): { background: Paint | undefined; set(p: Paint): void; choose(): void } {
  const background = useEditor(s => currentSlide(s)?.background);
  return {
    background, set: p => setBackground(p),
    choose: () => { void withPicture(meta => setBackground(pictureFill(meta.id)), t('Choose a background picture', 'เลือกรูปพื้นหลัง')); },
  };
}

export function ApplyToAll() {
  const many = useEditor(s => (s.deck?.slides.length ?? 0) > 1);
  return (
    <Button block disabled={!many} onClick={() => {
      const background = currentSlide()?.background;
      if (!background) return;
      setBackground(background, true);
      toast(t('Every slide now has this background.', 'ทุกสไลด์ใช้พื้นหลังนี้แล้ว'));
    }}>{t('Use on all slides', 'ใช้กับทุกสไลด์')}</Button>
  );
}

export function BackgroundPanel() {
  const { theme } = useContext(DeckColors), { background, set, choose } = useBackgroundEdit();
  return (
    <>
      <Row label={t('This slide', 'สไลด์นี้')}>
        <PaintField label={t('Background', 'พื้นหลัง')} value={background} onChange={set} onPickImage={choose} allowNone={false} />
        <Button onClick={choose}>{t('Picture', 'รูปภาพ')}</Button>
      </Row>
      <ApplyToAll />
      <section className="ip-group">
        <h3>{t('Gradients', 'ไล่สี')}</h3>
        <div className="ip-gradients">{GRADIENTS.map((p, i) => <button key={i} type="button" aria-label={t('Gradient {n}', 'ไล่สี {n}', { n: i + 1 })} style={{ background: paintCss(theme, p) }} onClick={() => set(structuredClone(p))} />)}</div>
      </section>
      <section className="ip-group">
        <h3>{t('One colour', 'สีเดียว')}</h3>
        <ColorPanel value={background?.type === 'solid' ? background.color : undefined} onChange={color => set({ type: 'solid', color })} />
      </section>
    </>
  );
}
