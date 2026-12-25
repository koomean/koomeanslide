import { Palette, Scaling, Trash2 } from 'lucide-react';
import type { DeckSettings } from '../../model/types';
import { DEFAULT_THEME } from '../../model/factory';
import { Button, NumberField, PaintField, Row, Section, Switch, t, tl } from '../../ui';
import { fontStack } from '../../fonts';
import { ApplyToAll, useBackgroundEdit } from '../panels/insert/BackgroundPanel';
import { THEMES } from '../panels/insert/themes';
import { presetOf } from '../panels/dialogs/sizes';
import { openDialog, openInsert } from '../panels/uiStore';
import { mutate, mutateSlide, useEditor } from '../store';

const setting = (key: string, recipe: (s: DeckSettings) => void) => mutate(d => recipe(d.settings), { key: `settings-${key}` });
const GRID = 24;

/** Shown while nothing is selected: what belongs to the slide and to the whole deck. */
export function SlideSection() {
  const { background, set, choose } = useBackgroundEdit();
  const theme = useEditor(s => s.deck?.theme) ?? DEFAULT_THEME, size = useEditor(s => s.deck?.size), settings = useEditor(s => s.deck?.settings);
  const hidden = useEditor(s => !!s.deck?.slides.find(x => x.id === s.slideId)?.hidden);
  if (!size || !settings) return null;
  const preset = presetOf(size), known = THEMES.find(x => x.theme.name === theme.name);
  const names = theme.fonts.heading === theme.fonts.body ? theme.fonts.heading : `${theme.fonts.heading}, ${theme.fonts.body}`;
  return (
    <>
      <Section title={t('This slide', 'สไลด์นี้')}>
        <Row label={t('Background', 'พื้นหลัง')}><PaintField label={t('Background', 'พื้นหลัง')} allowNone={false} value={background} onChange={set} onPickImage={choose} /></Row>
        <ApplyToAll />
        <Switch label={t('Skip when presenting', 'ข้ามเมื่อนำเสนอ')} checked={hidden} onChange={v => mutateSlide(s => { s.hidden = v; })} />
      </Section>
      <Section title={t('All slides', 'ทุกสไลด์')}>
        <button type="button" className="in-theme" onClick={() => openInsert('theme')}>
          <span className="in-theme-colors">{(['bg', 'text', 'accent1', 'accent2', 'accent3', 'accent4'] as const).map(k => <i key={k} style={{ background: theme.colors[k] }} />)}</span>
          <span style={{ fontFamily: fontStack('@heading', theme) }}>{known ? tl(known.label) : theme.name || t('Own theme', 'ธีมของคุณ')}</span><small>{names}</small><Palette size={16} aria-hidden />
        </button>
        <Row label={t('Size', 'ขนาด')}><Button icon={Scaling} onClick={() => openDialog('size')}>{preset ? tl(preset.label) : `${size.w} × ${size.h}`}</Button></Row>
        <Switch label={t('Slide numbers', 'เลขสไลด์')} checked={settings.showSlideNumbers} onChange={v => setting('numbers', s => { s.showSlideNumbers = v; })} />
      </Section>
      <Section title={t('Grid and guides', 'เส้นตารางและเส้นไกด์')} collapsible defaultOpen={settings.grid > 0 || settings.guides.length > 0}>
        <Switch label={t('Grid', 'เส้นตาราง')} hint={t('Only you see it, and things snap to it', 'เห็นเฉพาะตอนแก้ไข และช่วยดูดตำแหน่ง')} checked={settings.grid > 0} onChange={v => setting('grid', s => { s.grid = v ? GRID : 0; })} />
        {settings.grid > 0 && <Row label={t('Spacing', 'ระยะห่าง')}><NumberField label={t('Grid spacing', 'ระยะห่างเส้นตาราง')} min={4} max={400} unit="px" value={settings.grid} onChange={v => setting('grid', s => { s.grid = v; })} /></Row>}
        <GuideRows size={size} />
      </Section>
      <Section title={t('While presenting', 'ขณะนำเสนอ')} collapsible defaultOpen={false}>
        <Switch label={t('Start again after the last slide', 'วนกลับหลังสไลด์สุดท้าย')} checked={settings.loop} onChange={v => setting('loop', s => { s.loop = v; })} />
        <Switch label={t('Let effects overlap', 'ให้เอฟเฟกต์ซ้อนกันได้')} hint={t('A click starts the next step while the last one still plays', 'คลิกแล้วเริ่มขั้นถัดไปทันที แม้ขั้นก่อนยังเล่นอยู่')} checked={settings.overlapClicks} onChange={v => setting('overlap', s => { s.overlapClicks = v; })} />
      </Section>
    </>
  );
}

const NONE: DeckSettings['guides'] = [];
function GuideRows({ size }: { size: { w: number; h: number } }) {
  const guides = useEditor(s => s.deck?.settings.guides) ?? NONE;
  const add = (axis: 'x' | 'y') => setting('guide-add', s => { s.guides.push({ axis, at: Math.round((axis === 'x' ? size.w : size.h) / 2) }); });
  return (
    <>
      {guides.map((g, i) => (
        <Row key={i} label={g.axis === 'x' ? t('Upright guide', 'ไกด์แนวตั้ง') : t('Level guide', 'ไกด์แนวนอน')}>
          <NumberField label={t('Position', 'ตำแหน่ง')} min={0} max={g.axis === 'x' ? size.w : size.h} unit="px" value={g.at} onChange={v => setting(`guide-${i}`, s => { if (s.guides[i]) s.guides[i].at = v; })} />
          <Button size="s" variant="ghost" icon={Trash2} aria-label={t('Remove this guide', 'ลบไกด์นี้')} onClick={() => setting('guide-remove', s => { s.guides.splice(i, 1); })} />
        </Row>
      ))}
      <div className="in-buttons">
        <Button size="s" onClick={() => add('x')}>{t('Add upright guide', 'เพิ่มไกด์แนวตั้ง')}</Button><Button size="s" onClick={() => add('y')}>{t('Add level guide', 'เพิ่มไกด์แนวนอน')}</Button>
      </div>
    </>
  );
}
