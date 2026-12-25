import { useEffect, useRef, useState } from 'react';
import type { Deck } from '../model/types';
import { getAssetBlob } from '../storage/assets';
import { packDeck } from '../storage/file';
import { Button, Dialog, Segmented, Switch, t, toast } from '../ui';
import { useEditor } from '../editor/store';
import { formatRange, parseRange } from '../editor/panels/range';
import { download, exportImages, exportPdf, fileName, inTime, renderThumb } from '.';
import { EXPORT_QUALITIES, exportSize, type ExportQuality } from '../editor/panels/dialogs/exportSizes';
import '../editor/panels/dialogs/dialogs.css';

type Format = 'pdf' | 'jpg' | 'png' | 'kslide';
type Which = 'all' | 'one' | 'range';

export function ExportDialog({ open, onClose }: { open: boolean; onClose(): void }) {
  const deck = useEditor(s => s.deck);
  return open && deck ? <Body deck={deck} onClose={onClose} /> : null;
}

function Body({ deck, onClose }: { deck: Deck; onClose(): void }) {
  const at = Math.max(0, deck.slides.findIndex(s => s.id === useEditor.getState().slideId)), count = deck.slides.length;
  const [format, setFormat] = useState<Format>('pdf'), [which, setWhich] = useState<Which>('all'), [range, setRange] = useState(formatRange([...deck.slides.keys()]));
  const [quality, setQuality] = useState<ExportQuality>('large'), [withHidden, setWithHidden] = useState(false);
  const [progress, setProgress] = useState<{ done: number; total: number } | null>(null), [error, setError] = useState('');
  const abort = useRef<AbortController | null>(null);
  useEffect(() => () => abort.current?.abort(), []);

  const chosen = which === 'all' ? [...deck.slides.keys()] : which === 'one' ? [at] : parseRange(range, count);
  // Asking for one slide by itself is clear enough, even when it is hidden.
  const hidden = which === 'one' ? 0 : (chosen ?? []).filter(i => deck.slides[i].hidden).length;
  const indexes = (chosen ?? []).filter(i => which === 'one' || withHidden || !deck.slides[i].hidden);
  const size = exportSize(deck.size, quality), pictures = format === 'jpg' || format === 'png';

  const run = async () => {
    const control = abort.current = new AbortController(), title = deck.title || t('Untitled', 'ไม่มีชื่อ');
    setError('');
    setProgress({ done: 0, total: format === 'kslide' ? 1 : indexes.length });
    try {
      if (format === 'kslide') {
        let missing = 0;
        const file = await packDeck(deck, getAssetBlob, await inTime(renderThumb(deck, 0, 480)), () => { missing++; });
        control.signal.throwIfAborted();
        download(file, fileName(title, 'kslide'));
        if (missing) toast(t('Downloaded without {n} pictures or fonts that are missing on this device or can’t be read.', 'ดาวน์โหลดแล้ว แต่ขาดรูปหรือฟอนต์ {n} ไฟล์ที่ไม่มีในเครื่องนี้หรือเปิดอ่านไม่ได้', { n: missing }), { tone: 'error' });
      } else {
        const options = { scale: size.scale, format: format === 'png' ? 'png' as const : 'jpeg' as const, quality: 0.92, signal: control.signal, onProgress: (done: number, total: number) => setProgress({ done, total }) };
        const file = await (format === 'pdf' ? exportPdf : exportImages)(deck, indexes, options);
        control.signal.throwIfAborted();
        const one = indexes.length === 1 && count > 1 ? ` ${indexes[0] + 1}` : '';
        download(file, fileName(title + one, format === 'pdf' ? 'pdf' : indexes.length > 1 ? 'zip' : format));
      }
      onClose();
    } catch {
      setProgress(null);
      if (control.signal.aborted) return;
      setError(t('The file could not be made. Choose a smaller size or fewer slides, then try again.', 'สร้างไฟล์ไม่สำเร็จ เลือกขนาดที่เล็กลงหรือลดจำนวนสไลด์ แล้วลองอีกครั้ง'));
    }
  };

  const busy = progress !== null;
  const notes: Record<Format, string> = {
    pdf: t('Good for printing and sending. Text can be searched and copied, and links to web pages still work.', 'เหมาะสำหรับพิมพ์และส่งต่อ ค้นหาและคัดลอกข้อความได้ และลิงก์ไปเว็บยังกดได้'),
    jpg: t('Small picture files, good for chats and posts.', 'ไฟล์รูปขนาดเล็ก เหมาะกับแชตและโพสต์'),
    png: t('Sharp pictures without loss, but larger files.', 'รูปคมชัดไม่เสียคุณภาพ แต่ไฟล์ใหญ่กว่า'),
    kslide: t('The whole deck with animations, pictures and fonts. Open it here again on any device.', 'งานทั้งหมดพร้อมแอนิเมชัน รูป และฟอนต์ เปิดแก้ไขที่นี่ได้จากทุกเครื่อง'),
  };
  return (
    <Dialog open onClose={onClose} width={500} title={t('Export', 'ส่งออก')} footer={busy
      ? <Button onClick={() => { abort.current?.abort(); setProgress(null); }}>{t('Cancel', 'ยกเลิก')}</Button>
      : <Button variant="primary" disabled={format !== 'kslide' && !indexes.length} onClick={() => { void run(); }}>{t('Download', 'ดาวน์โหลด')}</Button>}>
      {busy ? <Progress {...progress} /> : (
        <div className="ex-form">
          <Segmented block label={t('Kind of file', 'ชนิดไฟล์')} value={format} onChange={v => setFormat(v)} options={[{ value: 'pdf', label: 'PDF' }, { value: 'jpg', label: 'JPG' }, { value: 'png', label: 'PNG' }, { value: 'kslide', label: t('Deck file', 'ไฟล์งาน') }]} />
          <p className="ui-hint">{notes[format]}</p>
          {format !== 'kslide' && <>
            <h3>{t('Slides', 'สไลด์')}</h3>
            <Segmented block label={t('Slides', 'สไลด์')} value={which} onChange={v => setWhich(v)} options={[{ value: 'all', label: t('All {n}', 'ทั้งหมด {n}', { n: count }) }, { value: 'one', label: t('Slide {n}', 'สไลด์ {n}', { n: at + 1 }) }, { value: 'range', label: t('Choose', 'เลือกเอง') }]} />
            {which === 'range' && <div>
              <input className="ui-text ex-range" autoFocus aria-label={t('Slide numbers', 'หมายเลขสไลด์')} aria-invalid={!chosen || undefined} placeholder="1-3, 5" value={range} onChange={e => setRange(e.target.value)} />
              {!chosen && <p className="ex-error" role="alert">{t('Use numbers from 1 to {n}, like 1-3, 5.', 'ใช้หมายเลข 1 ถึง {n} เช่น 1-3, 5', { n: count })}</p>}
            </div>}
            {hidden > 0 && <Switch label={t('Include hidden slides', 'รวมสไลด์ที่ซ่อนไว้')} hint={hidden === 1 ? t('1 hidden slide is left out unless you turn this on.', 'มี 1 สไลด์ที่ซ่อนไว้ จะไม่รวมหากไม่เปิดตัวเลือกนี้') : t('{n} hidden slides are left out unless you turn this on.', 'มี {n} สไลด์ที่ซ่อนไว้ จะไม่รวมหากไม่เปิดตัวเลือกนี้', { n: hidden })} checked={withHidden} onChange={setWithHidden} />}
            <h3>{t('Size', 'ขนาด')}</h3>
            <Segmented block label={t('Size', 'ขนาด')} value={quality} onChange={v => setQuality(v)} options={EXPORT_QUALITIES.map(q => ({ value: q, label: q === 'screen' ? t('Screen', 'หน้าจอ') : q === 'large' ? t('Large', 'ใหญ่') : t('Print', 'งานพิมพ์') }))} />
            <p className="ui-hint">{t('{w} × {h} pixels for each slide.', 'สไลด์ละ {w} × {h} พิกเซล', { w: size.w, h: size.h })} {pictures && indexes.length > 1 ? t('You get one ZIP file with {n} pictures.', 'ได้ไฟล์ ZIP หนึ่งไฟล์ มี {n} รูป', { n: indexes.length }) : ''} {t('An animated slide is shown as it looks at the end.', 'สไลด์ที่มีแอนิเมชันจะแสดงภาพตอนจบ')}</p>
          </>}
          {error && <p className="ex-error" role="alert">{error}</p>}
        </div>
      )}
    </Dialog>
  );
}

function Progress({ done, total }: { done: number; total: number }) {
  return (
    <div className="ex-form" role="status">
      <p>{total > 1 ? t('Slide {n} of {all}', 'สไลด์ {n} จาก {all}', { n: Math.min(done + 1, total), all: total }) : t('Making the file…', 'กำลังสร้างไฟล์…')}</p>
      <progress max={total} value={total > 1 ? done : undefined} aria-label={t('Export', 'ส่งออก')} />
    </div>
  );
}
