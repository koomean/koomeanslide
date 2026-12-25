import { ChevronDown, Trash2 } from 'lucide-react';
import { useState } from 'react';
import type { DeckMeta } from '../model/types';
import { Button, formatDate, t } from '../ui';
import { deleteForever, restore, untitled } from './deckActions';
import { Cover } from './DeckCard';

const FIRST = 20;

/** Closed at first: what was thrown away should be easy to find and otherwise out of the way. */
export function Bin({ items }: { items: DeckMeta[] }) {
  const [open, setOpen] = useState(false), [all, setAll] = useState(false);
  const list = all ? items : items.slice(0, FIRST);
  return (
    <section className="hm-section hm-bin" aria-labelledby="hm-bin">
      <div className="hm-section-head">
        <h2 id="hm-bin"><button type="button" aria-expanded={open} onClick={() => setOpen(!open)}><Trash2 size={17} aria-hidden />{t('Bin', 'ถังขยะ')}<span className="hm-count">{items.length}</span><ChevronDown size={17} aria-hidden /></button></h2>
        {open && <Button variant="ghost" size="s" onClick={() => { void deleteForever(items); }}>{t('Empty the bin', 'ล้างถังขยะ')}</Button>}
      </div>
      {open && (
        <ul className="hm-bin-list">
          {list.map(d => (
            <li key={d.id}>
              <span className="hm-bin-cover" style={{ aspectRatio: `${d.size.w} / ${d.size.h}` }}><Cover blob={d.thumb} /></span>
              <span className="hm-bin-text"><strong>{d.title || untitled()}</strong><span>{d.kind === 'template' ? t('Template, moved here {date}', 'เทมเพลต ย้ายมาเมื่อ {date}', { date: formatDate(d.trashedAt ?? d.updatedAt) }) : t('Moved here {date}', 'ย้ายมาเมื่อ {date}', { date: formatDate(d.trashedAt ?? d.updatedAt) })}</span></span>
              <Button size="s" aria-label={t('Restore {title}', 'กู้คืน {title}', { title: d.title || untitled() })} onClick={() => { void restore(d.id, d.title); }}>{t('Restore', 'กู้คืน')}</Button>
              <Button size="s" variant="ghost" aria-label={t('Delete {title} for good', 'ลบ {title} ถาวร', { title: d.title || untitled() })} onClick={() => { void deleteForever([d]); }}>{t('Delete for good', 'ลบถาวร')}</Button>
            </li>
          ))}
          {items.length > list.length && <li><Button variant="ghost" size="s" onClick={() => setAll(true)}>{t('Show all {n}', 'แสดงทั้งหมด {n} รายการ', { n: items.length })}</Button></li>}
        </ul>
      )}
    </section>
  );
}
