import { ChevronDown, Download, ExternalLink, FolderOpen, Plus, Settings, Sparkles } from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'wouter';
import { SIZE_PRESETS } from '../editor/panels/dialogs/sizes';
import { setReduceMotion, useReduceMotion } from '../player/preferences';
import { present } from '../player/present';
import { StillSlide } from '../player/StillSlide';
import { saveDeck } from '../storage/db';
import { Button, EmptyState, IconButton, Menu, settingsItems, t, tl, useAppearance, useCoarse, usePhone, type MenuItem } from '../ui';
import { Bin } from './Bin';
import { DeckCard } from './DeckCard';
import { keepAndEdit, newDeck, openAndEdit } from './deckActions';
import { DropTarget } from './DropTarget';
import { useInstall } from './install';
import { Mount } from './Mount';
import { OPEN_TYPES } from './open';
import { problemOf } from './openText';
import { DeckShelf, Row } from './Shelf';
import { BUILTIN_TEMPLATES, TemplateGrid } from './templates';
import { useDecks } from './useDecks';
import './home.css';

const SITE = 'https://koomean.com';

export default function HomePage() {
  const { shelf, error, retry } = useDecks();
  useEffect(() => { document.title = 'Koo Mean Slide'; }, []);
  const open = useCallback((file: File) => { void openAndEdit(file); }, []);
  return (
    <div className="hm-page">
      <DropTarget onFile={open} />
      <TopBar />
      <main>
        <Start onFile={open} />
        <Row id="hm-templates" title={t('Start from a template', 'เริ่มจากเทมเพลต')}><TemplateGrid onPick={deck => { void keepAndEdit(deck); }} /></Row>
        {error !== null && !shelf && <EmptyState title={problemOf(error, '').title} action={<Button onClick={retry}>{t('Try again', 'ลองอีกครั้ง')}</Button>}>{t('Your presentations are stored in this browser, and it does not let this page read them. Leave private browsing or allow this site to store data.', 'งานของคุณเก็บอยู่ในเบราว์เซอร์นี้ แต่เบราว์เซอร์ไม่ให้หน้านี้อ่าน ออกจากโหมดไม่ระบุตัวตนหรืออนุญาตให้เว็บนี้เก็บข้อมูล')}</EmptyState>}
        {shelf && <DeckShelf decks={shelf.decks}>{shelf.decks.length === 0 && <Example />}</DeckShelf>}
        {shelf && shelf.templates.length > 0 && (
          <section className="hm-section" aria-labelledby="hm-own">
            <div className="hm-section-head"><h2 id="hm-own">{t('Your templates', 'เทมเพลตของคุณ')}</h2></div>
            <ul className="hm-cards">{shelf.templates.map(d => <DeckCard key={d.id} deck={d} />)}</ul>
          </section>
        )}
        {shelf && shelf.bin.length > 0 && <Bin items={shelf.bin} />}
      </main>
    </div>
  );
}

function TopBar() {
  const appearance = useAppearance(), calm = useReduceMotion(), install = useInstall(), phone = usePhone();
  const items: MenuItem[] = [
    ...settingsItems(appearance),
    { label: t('Present without animation', 'นำเสนอโดยไม่มีแอนิเมชัน'), checked: calm, onSelect: () => setReduceMotion(!calm) },
    ...(install || phone ? [{ type: 'separator' } as const] : []),
    ...(install ? [{ label: t('Install the app', 'ติดตั้งแอป'), icon: Download, onSelect: install }] : []),
    ...(phone ? [{ label: 'koomean.com', icon: ExternalLink, onSelect: () => { location.href = SITE; } }] : []),
  ];
  return (
    <header className="hm-top">
      <h1><img src="/icon.svg" alt="" width={26} height={26} />Koo Mean Slide</h1>
      <div className="hm-top-end">
        {!phone && <a className="ui-btn ui-btn-ghost" href={SITE}>koomean.com</a>}
        {!phone && install && <Button icon={Download} onClick={install}>{t('Install', 'ติดตั้ง')}</Button>}
        <Menu align="end" items={items} trigger={<IconButton icon={Settings} label={t('Settings', 'การตั้งค่า')} />} />
      </div>
    </header>
  );
}

function Start({ onFile }: { onFile(file: File): void }) {
  const picker = useRef<HTMLInputElement>(null), coarse = useCoarse();
  const sizes: MenuItem[] = [
    { type: 'label', label: t('Slide size', 'ขนาดสไลด์') },
    ...SIZE_PRESETS.map(({ label, w, h }): MenuItem => ({ label: `${tl(label)} (${w} × ${h})`, onSelect: () => { void newDeck({ w, h }); } })),
  ];
  return (
    <section className="hm-start" aria-label={t('Start', 'เริ่ม')}>
      <div className="hm-new">
        <Button variant="primary" size="l" icon={Plus} onClick={() => { void newDeck({ w: SIZE_PRESETS[0].w, h: SIZE_PRESETS[0].h }); }}>{t('New presentation', 'สร้างงานใหม่')}</Button>
        <Menu align="end" items={sizes} trigger={<Button variant="primary" size="l" aria-label={t('New presentation in another size', 'สร้างงานใหม่ในขนาดอื่น')}><ChevronDown size={18} /></Button>} />
      </div>
      <Link className="ui-btn ui-btn-secondary ui-btn-l" href="/ai"><Sparkles size={17} strokeWidth={1.9} aria-hidden />{t('Make with AI', 'ให้ AI ทำสไลด์')}</Link>
      <Button size="l" icon={FolderOpen} onClick={() => picker.current?.click()}>{t('Open a file', 'เปิดไฟล์')}</Button>
      <input ref={picker} type="file" hidden accept={OPEN_TYPES} onChange={e => { const file = e.target.files?.[0]; e.target.value = ''; if (file) onFile(file); }} />
      <p>{coarse ? t('PowerPoint, PDF or .kslide', 'PowerPoint, PDF หรือ .kslide') : t('PowerPoint, PDF or .kslide. You can also drop a file anywhere on this page.', 'PowerPoint, PDF หรือ .kslide จะลากไฟล์มาวางตรงไหนของหน้านี้ก็ได้')}</p>
    </section>
  );
}

/** The first thing on an empty table: something worth watching. */
function Example() {
  const example = BUILTIN_TEMPLATES[0], [busy, setBusy] = useState(false);
  const cover = useMemo(() => { const deck = example.build(); return { ...deck, slides: deck.slides.slice(0, 1) }; }, [example]);
  const play = async () => {
    setBusy(true);
    const deck = example.build();
    try { await saveDeck(deck); present({ deckId: deck.id, slide: 0, console: false }); } catch { setBusy(false); }
  };
  return (
    <div className="hm-example">
      <Mount size={cover.size} stamp={t('Example', 'ตัวอย่าง')} title={<span className="hm-card-title">{cover.title}</span>}><div aria-hidden><StillSlide slide={cover.slides[0]} deck={cover} /></div></Mount>
      <div>
        <h3>{t('Nothing here yet', 'ยังไม่มีงานที่นี่')}</h3>
        <p>{t('What you make is kept in this browser, on this device. To see what a slide can do, play the example: a battle map with more than sixty units that move as you click.', 'งานที่คุณสร้างจะเก็บไว้ในเบราว์เซอร์ของเครื่องนี้ ถ้าอยากเห็นว่าสไลด์ทำอะไรได้บ้าง ลองเล่นตัวอย่าง แผนที่การรบที่มีกำลังพลกว่าหกสิบหน่วยเคลื่อนที่ตามการคลิก')}</p>
        <div className="hm-example-do">
          <Button variant="primary" disabled={busy} onClick={() => { void play(); }}>{t('Play the example', 'เล่นตัวอย่าง')}</Button>
          <Button disabled={busy} onClick={() => { setBusy(true); void keepAndEdit(example.build()).finally(() => setBusy(false)); }}>{t('Open it in the editor', 'เปิดในหน้าแก้ไข')}</Button>
        </div>
      </div>
    </div>
  );
}
