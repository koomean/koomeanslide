import { Check, FileUp } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import type { Deck, Id } from '../../../model/types';
import { withPrompts } from '../../../model/placeholder';
import { AssetProvider } from '../../../render/assets';
import { useDeckAssets, useDeckFonts } from '../../../render/useDeck';
import { Button, Dialog, Spinner, Switch, t } from '../../../ui';
import { DECK_TYPES, fileProblem, pickFiles } from '../files';
import { SlidePicture, useNear } from '../rail/SlideThumb';
import { insertSlides } from './insertSlides';
import { readDeckFile } from './readDeck';
import './dialogs.css';

export default function ImportSlidesDialog({ onClose }: { onClose(): void }) {
  const [source, setSource] = useState<Deck | null>(null);
  const [part, setPart] = useState<number | null>(null);
  const [problem, setProblem] = useState('');
  const [chosen, setChosen] = useState<Id[]>([]);
  const [keepLook, setKeepLook] = useState(true);
  const live = useRef(true), reading = useRef<AbortController | null>(null);
  useEffect(() => { live.current = true; return () => { live.current = false; reading.current?.abort(); }; }, []);
  const read = async (file: File | undefined) => {
    if (!file) return;
    setProblem(''); setPart(0);
    try {
      const { signal } = reading.current = new AbortController(), deck = await readDeckFile(file, p => { if (live.current) setPart(p); }, signal);
      if (!live.current) return;
      setSource(deck);
      setChosen(deck.slides.map(s => s.id));
    } catch (e) { if (live.current) setProblem(fileProblem(e, file.name)); }
    if (live.current) setPart(null);
  };
  const toggle = (id: Id) => setChosen(chosen.includes(id) ? chosen.filter(x => x !== id) : [...chosen, id]);
  const all = source !== null && chosen.length === source.slides.length;
  return (
    <Dialog open onClose={onClose} title={t('Bring in slides from a file', 'นำสไลด์เข้าจากไฟล์')} width={source ? 760 : 460} footer={source && <>
      <Button onClick={() => { setSource(null); setChosen([]); }}>{t('Another file', 'เลือกไฟล์อื่น')}</Button>
      <Button variant="primary" disabled={!chosen.length} onClick={() => { if (insertSlides(source, chosen, { keepLook })) onClose(); }}>
        {chosen.length === 1 ? t('Add 1 slide', 'เพิ่ม 1 สไลด์') : t('Add {n} slides', 'เพิ่ม {n} สไลด์', { n: chosen.length })}
      </Button></>}>
      {part !== null ? <div className="ed-drop"><Spinner label={t('Reading the file, {n}%', 'กำลังอ่านไฟล์ {n}%', { n: Math.round(part * 100) })} /></div>
        : !source ? (
          <button type="button" className="ed-drop" onClick={() => { void pickFiles(DECK_TYPES).then(([f]) => read(f)); }}
            onDragOver={e => e.preventDefault()} onDrop={e => { e.preventDefault(); e.stopPropagation(); void read(e.dataTransfer.files[0]); }}>
            <FileUp size={26} strokeWidth={1.5} aria-hidden />
            <b>{t('Choose a file, or drop one here', 'เลือกไฟล์ หรือลากมาวางที่นี่')}</b>
            <small>{t('Koo Mean Slide, PowerPoint or PDF', 'Koo Mean Slide, PowerPoint หรือ PDF')}</small>
          </button>
        ) : <>
          <div className="ed-import-bar">
            <Button size="s" variant="ghost" onClick={() => setChosen(all ? [] : source.slides.map(s => s.id))}>{all ? t('Choose none', 'ไม่เลือกเลย') : t('Choose all', 'เลือกทั้งหมด')}</Button>
            <Switch checked={keepLook} onChange={setKeepLook} label={t('Keep the original colours and fonts', 'ใช้สีและฟอนต์เดิมของไฟล์')} />
          </div>
          <SourceSlides deck={source} chosen={chosen} onToggle={toggle} />
        </>}
      {problem && <p className="ed-problem" role="alert">{problem}</p>}
    </Dialog>
  );
}

function SourceSlides({ deck, chosen, onToggle }: { deck: Deck; chosen: Id[]; onToggle(id: Id): void }) {
  const url = useDeckAssets(deck), shown = useMemo(() => withPrompts(deck), [deck]);
  useDeckFonts(deck);
  return (
    <AssetProvider value={url}>
      <div className="ed-pick">{deck.slides.map((s, i) => <SourceSlide key={s.id} deck={shown} index={i} on={chosen.includes(s.id)} onToggle={() => onToggle(s.id)} />)}</div>
    </AssetProvider>
  );
}

function SourceSlide({ deck, index, on, onToggle }: { deck: Deck; index: number; on: boolean; onToggle(): void }) {
  const [ref, near] = useNear<HTMLButtonElement>();
  const width = 160, height = (width * deck.size.h) / deck.size.w;
  return (
    <button ref={ref} type="button" role="checkbox" aria-checked={on} aria-label={t('Slide {n}', 'สไลด์ {n}', { n: index + 1 })} onClick={onToggle}>
      <span className="ed-pick-pic" style={{ width, height }}>{near && <SlidePicture slide={deck.slides[index]} deck={deck} width={width} />}</span>
      {on && <i><Check size={13} strokeWidth={3} /></i>}
      <small>{index + 1}</small>
    </button>
  );
}
