import { Check, ChevronDown, Upload } from 'lucide-react';
import { useMemo, useState, type ReactNode } from 'react';
import { useShallow } from 'zustand/react/shallow';
import type { AssetMeta } from '../../model/types';
import { DEFAULT_THEME } from '../../model/factory';
import { FONTS, fontStack, registerFonts, type FontInfo } from '../../fonts';
import { familyOf } from '../../fonts/stack';
import { addFontAsset } from '../../storage/assets';
import { Button, Popover, t, tl, toast } from '../../ui';
import { collapseHistory, lastEntry } from '../canvas/text/session';
import { applyTextStyle } from '../canvas/textCommands';
import { FONT_TYPES, pickFiles, reportFile } from '../panels/files';
import { SearchField } from '../panels/insert/ElementsPanel';
import { registerAssets } from '../panels/pictures';
import { matches } from '../panels/shapeSearch';
import { gestureOver, useEditor } from '../store';
import { loadFamily } from './fontLoad';
import { CATEGORY_LABELS, recentFonts, rememberFont, uploadedFonts } from './fontList';

registerFonts();

/** The font arrives first and is applied second, so boxes are measured with it. */
async function use(font: string): Promise<void> {
  const theme = useEditor.getState().deck?.theme ?? DEFAULT_THEME;
  rememberFont(font);
  await loadFamily(familyOf(font, theme));
  applyTextStyle({ font });
}

/** Adds font files to the deck and uses the first one. Undo takes both back in one step. */
async function upload(done?: () => void): Promise<void> {
  const deckId = useEditor.getState().deck?.id, files = await pickFiles(FONT_TYPES, true), metas: AssetMeta[] = [];
  for (const file of files) {
    try { metas.push(await addFontAsset(file)); } catch (e) { reportFile(e, file.name, 'font'); }
  }
  await gestureOver();
  if (!metas.length || useEditor.getState().deck?.id !== deckId) return;
  const since = lastEntry(), family = metas[0].family;
  registerAssets(metas);
  const added = lastEntry();
  done?.();
  if (!family) return;
  toast(t('{name} is ready to use in this deck.', 'ใช้ {name} ในงานนี้ได้แล้ว', { name: family }));
  await use(family);
  const used = lastEntry();
  collapseHistory(since, e => e === added || e === used);
}

/** The list itself, used in a popover and in the phone's sheet. */
export function FontList({ value, onDone }: { value: string | undefined; onDone?(): void }) {
  const theme = useEditor(s => s.deck?.theme) ?? DEFAULT_THEME;
  const uploads = useEditor(useShallow(s => (s.deck ? Object.values(s.deck.assets).filter(a => a.kind === 'font') : [])));
  const own = useMemo(() => uploadedFonts(Object.fromEntries(uploads.map(a => [a.id, a]))), [uploads]);
  const [query, setQuery] = useState('');
  const [thai, setThai] = useState(false);
  const [recent] = useState(recentFonts);
  const pick = (font: string) => { void use(font); onDone?.(); };
  const row = (font: string, label: string, hasThai: boolean, note?: string) => (
    <button key={font + label} type="button" role="option" aria-selected={value === font} onClick={() => pick(font)}>
      <span className="fp-name" style={{ fontFamily: fontStack(font, theme) }}>{label}</span>
      {note && <small>{note}</small>}
      {hasThai && <small className="fp-thai" title={t('Has Thai letters', 'มีตัวอักษรไทย')}>กขค</small>}
      {value === font && <Check size={15} aria-hidden />}
    </button>
  );
  const group = (title: string, rows: ReactNode[]) => rows.length > 0 && <div key={title} className="fp-group" role="group" aria-label={title}><h4>{title}</h4>{rows}</div>;
  const show = (f: Pick<FontInfo, 'family' | 'thai'>, extra = '') => (!thai || f.thai) && matches(query, f.family, extra);
  const has = (family: string) => !!FONTS.find(f => f.family === family)?.thai;
  const categories = (['sans', 'serif', 'display', 'hand', 'mono'] as const).map(c => group(tl(CATEGORY_LABELS[c]), FONTS.filter(f => f.category === c && show(f, `${CATEGORY_LABELS[c].en} ${CATEGORY_LABELS[c].th}`)).map(f => row(f.family, f.family, f.thai))));
  const none = !FONTS.some(f => show(f, `${CATEGORY_LABELS[f.category].en} ${CATEGORY_LABELS[f.category].th}`)) && !own.some(f => matches(query, f.family));
  return (
    <div className="fp">
      <div className="fp-head">
        <SearchField value={query} onChange={setQuery} label={t('Search fonts', 'ค้นหาฟอนต์')} />
        <button type="button" className="fp-filter" aria-pressed={thai} onClick={() => setThai(!thai)}>{t('With Thai', 'มีภาษาไทย')}</button>
      </div>
      <div className="fp-list" role="listbox" aria-label={t('Fonts', 'ฟอนต์')}>
        {!query && group(t('This theme', 'ของธีมนี้'), [row('@heading', theme.fonts.heading, has(theme.fonts.heading), t('Headings', 'หัวเรื่อง')), row('@body', theme.fonts.body, has(theme.fonts.body), t('Body', 'เนื้อความ'))])}
        {!query && !thai && group(t('Recent', 'ใช้ล่าสุด'), recent.map(f => row(f, f, has(f))))}
        {!thai && group(t('Your fonts', 'ฟอนต์ของคุณ'), own.filter(f => matches(query, f.family)).map(f => row(f.family, f.family, false)))}
        {categories}
        {none && <p className="ui-hint">{t('No font by that name. You can upload one.', 'ไม่มีฟอนต์ชื่อนี้ อัปโหลดเพิ่มได้')}</p>}
      </div>
      <Button block icon={Upload} onClick={() => { void upload(onDone); }}>{t('Upload a font', 'อัปโหลดฟอนต์')}</Button>
    </div>
  );
}

export function FontPicker({ value }: { value: string | undefined }) {
  const [open, setOpen] = useState(false);
  const theme = useEditor(s => s.deck?.theme) ?? DEFAULT_THEME;
  return (
    <Popover open={open} onOpenChange={setOpen} align="end" className="fp-pop" trigger={
      <button type="button" className="ui-select" aria-label={t('Font', 'ฟอนต์')}>
        <span className="ui-select-value" style={value ? { fontFamily: fontStack(value, theme) } : undefined}>{value ? familyOf(value, theme) : t('Mixed fonts', 'หลายฟอนต์')}</span><ChevronDown size={15} aria-hidden />
      </button>}>
      <FontList value={value} onDone={() => setOpen(false)} />
    </Popover>
  );
}
