import { ClipboardCopy, Images, PencilRuler } from 'lucide-react';
import { useSyncExternalStore } from 'react';
import { createRoot } from 'react-dom/client';
import { Button, Dialog, t, toast, useLang } from '../ui';
import type { PdfMode } from '../importers';
import { notesAsText, type NoteGroup, type Problem } from './openText';
import './open.css';

export type OpenView =
  /** fraction is null while there is nothing to measure */
  | { type: 'progress'; name: string; fraction: number | null; onCancel(): void }
  | { type: 'pdf'; name: string; onPick(mode: PdfMode | null): void }
  | { type: 'problem'; problem: Problem; onClose(): void }
  | { type: 'notes'; title: string; groups: NoteGroup[]; /** the slides were written by an assistant */ ai?: boolean; onClose(): void };

let view: OpenView | null = null;
const listeners = new Set<() => void>();
let mounted = false;

/** Opening a file can start on the home screen or in the editor and outlives both, so its dialogs have a root of their own. */
export function showOpenView(next: OpenView | null): void {
  view = next;
  if (!mounted && next) {
    mounted = true;
    createRoot(document.body.appendChild(document.createElement('div'))).render(<OpenHost />);
  }
  listeners.forEach(cb => cb());
}

function OpenHost() {
  useLang();
  const now = useSyncExternalStore(cb => { listeners.add(cb); return () => listeners.delete(cb); }, () => view);
  if (!now) return null;
  if (now.type === 'progress') {
    const percent = now.fraction === null ? null : Math.round(now.fraction * 100);
    return (
      <Dialog open onClose={now.onCancel} title={t('Opening the file', 'กำลังเปิดไฟล์')} width={400} footer={<Button onClick={now.onCancel}>{t('Cancel', 'ยกเลิก')}</Button>}>
        <p className="hm-open-name">{now.name}</p>
        <div className={`hm-open-bar${percent === null ? ' is-busy' : ''}`} role="progressbar" aria-label={t('Progress', 'ความคืบหน้า')} aria-valuemin={0} aria-valuemax={100} {...(percent !== null && { 'aria-valuenow': percent })}>
          <span style={percent === null ? undefined : { transform: `scaleX(${percent / 100})` }} />
        </div>
      </Dialog>
    );
  }
  if (now.type === 'pdf') {
    return (
      <Dialog open onClose={() => now.onPick(null)} title={t('How should the PDF be opened?', 'ต้องการเปิด PDF แบบไหน')} width={460}>
        <p className="hm-open-name">{now.name}</p>
        <div className="hm-open-choices">
          <button type="button" autoFocus onClick={() => now.onPick('editable')}>
            <PencilRuler size={22} aria-hidden /><strong>{t('Editable', 'แก้ไขได้')}</strong><span>{t('Text, shapes and pictures become objects you can change. Fonts and spacing may shift a little.', 'ข้อความ รูปทรง และรูปภาพกลายเป็นวัตถุที่แก้ได้ ฟอนต์และระยะห่างอาจเพี้ยนเล็กน้อย')}</span>
          </button>
          <button type="button" onClick={() => now.onPick('pictures')}>
            <Images size={22} aria-hidden /><strong>{t('As pictures', 'เป็นรูปภาพ')}</strong><span>{t('Every page looks exactly like the PDF, but its text cannot be edited.', 'ทุกหน้าเหมือน PDF ทุกอย่าง แต่แก้ข้อความไม่ได้')}</span>
          </button>
        </div>
      </Dialog>
    );
  }
  if (now.type === 'problem') {
    return <Dialog open onClose={now.onClose} title={now.problem.title} description={now.problem.body} width={440} footer={<Button variant="primary" autoFocus onClick={now.onClose}>{t('OK', 'ตกลง')}</Button>} />;
  }
  const copy = () => {
    navigator.clipboard.writeText(notesAsText(now.title, now.groups)).then(() => toast(t('List copied.', 'คัดลอกรายการแล้ว')), () => toast(t('The browser did not allow copying. Select the text instead.', 'เบราว์เซอร์ไม่อนุญาตให้คัดลอก เลือกข้อความเองแทน'), { tone: 'error' }));
  };
  return (
    <Dialog open onClose={now.onClose} title={now.ai ? t('Opened. Some things to look at', 'เปิดแล้ว มีเรื่องที่ควรดูต่อ') : t('Opened, with a few changes', 'เปิดแล้ว โดยมีบางอย่างเปลี่ยนไป')} description={now.ai ? t('An AI wrote “{title}”. To have it fixed by the AI or to choose other photos, open the same file on the page “Make slides with AI”.', '“{title}” เขียนโดย AI ถ้าอยากให้ AI แก้หรืออยากเปลี่ยนรูป ให้เอาไฟล์เดิมไปเปิดในหน้า “ให้ AI ทำสไลด์”', { title: now.title }) : t('Some things in “{title}” work differently here. The original file has not changed.', 'บางอย่างใน “{title}” ทำงานต่างออกไปที่นี่ ไฟล์ต้นฉบับไม่เปลี่ยนแปลง', { title: now.title })} width={560}
      footer={<><Button icon={ClipboardCopy} onClick={copy}>{t('Copy list', 'คัดลอกรายการ')}</Button><Button variant="primary" autoFocus onClick={now.onClose}>{t('Go to the slides', 'ไปที่สไลด์')}</Button></>}>
      <div className="hm-notes">
        {now.groups.map(group => (
          <section key={group.title}>
            <h3>{group.title}</h3>
            <ul>
              {group.lines.map(line => (
                <li key={line.code}>
                  <p>{line.text}</p>
                  {line.details.length > 0 && <Details items={line.details} />}
                  {line.where && <p className="hm-notes-where">{line.where}</p>}
                </li>
              ))}
            </ul>
          </section>
        ))}
      </div>
    </Dialog>
  );
}

function Details({ items }: { items: string[] }) {
  const some = <ul className="hm-notes-details">{items.slice(0, 5).map(d => <li key={d}>{d}</li>)}</ul>;
  if (items.length <= 5) return some;
  return <>{some}<details><summary>{t('{n} more', 'อีก {n} รายการ', { n: items.length - 5 })}</summary><ul className="hm-notes-details">{items.slice(5).map(d => <li key={d}>{d}</li>)}</ul></details></>;
}
