import { Copy, Download, EllipsisVertical, FolderInput, LayoutTemplate, Link2, MonitorPlay, Pencil, Play, SquarePen, Trash2 } from 'lucide-react';
import { memo, useEffect, useRef, useState, type KeyboardEvent, type MouseEvent } from 'react';
import type { DeckMeta } from '../model/types';
import { LIMITS } from '../model/validate';
import { present } from '../player/present';
import { ContextMenu, formatDate, IconButton, Menu, t, type MenuItem } from '../ui';
import { copy, edit, keepAsTemplate, rename, saveToFile, startFrom, toBin, untitled } from './deckActions';
import { Mount } from './Mount';

/** The stored cover. The address of the picture is given back when the card goes away. */
export function Cover({ blob }: { blob: Blob | undefined }) {
  const [url, setUrl] = useState<string>();
  useEffect(() => {
    if (!blob) { setUrl(undefined); return; }
    const next = URL.createObjectURL(blob);
    setUrl(next);
    return () => URL.revokeObjectURL(next);
  }, [blob]);
  return url ? <img src={url} alt="" decoding="async" draggable={false} /> : null;
}

export const slideCount = (n: number): string => (n === 1 ? t('1 slide', '1 สไลด์') : t('{n} slides', '{n} สไลด์', { n }));

/** Covers are compared by what they were made from, because every read of the list gives new Blob objects. */
const same = (a: { deck: DeckMeta }, b: { deck: DeckMeta }): boolean =>
  a.deck.id === b.deck.id && a.deck.title === b.deck.title && a.deck.updatedAt === b.deck.updatedAt && a.deck.slideCount === b.deck.slideCount
  && a.deck.share?.id === b.deck.share?.id && a.deck.thumb?.size === b.deck.thumb?.size;

/** One presentation, or one template of the person's own, lying on the table. */
export const DeckCard = memo(function DeckCard({ deck }: { deck: DeckMeta }) {
  const { id, title, kind, share } = deck, template = kind === 'template', name = title || untitled();
  const [naming, setNaming] = useState(false), link = useRef<HTMLAnchorElement>(null);
  const start = () => { if (template) void startFrom(id, title); else edit(id); };

  const items: MenuItem[] = [
    ...(template ? [
      { label: t('New presentation from this', 'สร้างงานใหม่จากเทมเพลตนี้'), icon: SquarePen, onSelect: start },
      { label: t('Edit the template', 'แก้ไขเทมเพลต'), icon: Pencil, onSelect: () => edit(id) },
    ] : [
      { label: t('Open', 'เปิด'), icon: FolderInput, onSelect: start },
      { label: t('Present', 'นำเสนอ'), icon: Play, onSelect: () => present({ deckId: id, slide: 0, console: false }) },
      { label: t('Present with notes', 'นำเสนอพร้อมบันทึกผู้พูด'), icon: MonitorPlay, onSelect: () => present({ deckId: id, slide: 0, console: true }) },
    ]),
    { type: 'separator' },
    { label: t('Rename', 'เปลี่ยนชื่อ'), icon: Pencil, shortcut: 'F2', onSelect: () => setNaming(true) },
    { label: t('Duplicate', 'ทำสำเนา'), icon: Copy, onSelect: () => { void copy(id, title); } },
    ...(template ? [] : [{ label: t('Save as a template', 'บันทึกเป็นเทมเพลต'), icon: LayoutTemplate, onSelect: () => { void keepAsTemplate(id, title); } }]),
    { label: t('Download as .kslide', 'ดาวน์โหลดเป็น .kslide'), icon: Download, onSelect: () => { void saveToFile(id, title); } },
    { type: 'separator' },
    { label: t('Move to bin', 'ย้ายไปถังขยะ'), icon: Trash2, danger: true, onSelect: () => { void toBin(id, title); } },
  ];
  const onKeyDown = (e: KeyboardEvent) => {
    if (naming || e.target !== link.current) return;
    if (e.key === 'F2') { e.preventDefault(); setNaming(true); }
    if (e.key === 'Delete' || (e.key === 'Backspace' && e.metaKey)) { e.preventDefault(); void toBin(id, title); }
  };
  const onClick = (e: MouseEvent) => {
    // A new tab or window still works the way links do.
    if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) { if (template) e.preventDefault(); return; }
    e.preventDefault();
    start();
  };
  return (
    <li className="hm-card">
      <ContextMenu items={items}>
        <article className="hm-lift" onKeyDown={onKeyDown}>
          <Mount size={deck.size} stamp={<time dateTime={new Date(deck.updatedAt).toISOString()}>{formatDate(deck.updatedAt)}</time>}
            title={naming ? <NameField value={title} onDone={next => { setNaming(false); if (next !== null && next !== title) void rename(id, next); requestAnimationFrame(() => link.current?.focus()); }} />
              : <><span className="hm-card-title">{name}</span><span className="hm-card-facts">{slideCount(deck.slideCount)}{share && <span className="hm-card-shared"><Link2 size={13} aria-hidden />{t('Shared', 'แชร์อยู่')}</span>}</span></>}>
            <Cover blob={deck.thumb} />
          </Mount>
          {!naming && <a ref={link} className="hm-card-link" href={`/edit/${id}`} onClick={onClick} draggable={false} aria-label={template ? t('New presentation from {name}', 'สร้างงานใหม่จาก {name}', { name }) : t('Open {name}', 'เปิด {name}', { name })} />}
          <span className="hm-card-menu"><Menu align="end" items={items} trigger={<IconButton icon={EllipsisVertical} label={t('Actions for {name}', 'ตัวเลือกของ {name}', { name })} />} /></span>
        </article>
      </ContextMenu>
    </li>
  );
}, same);

function NameField({ value, onDone }: { value: string; onDone(next: string | null): void }) {
  const [text, setText] = useState(value), done = useRef(false), box = useRef<HTMLInputElement>(null);
  // The menu that led here gives the focus back to its button first.
  useEffect(() => { const timer = setTimeout(() => { box.current?.focus(); box.current?.select(); }, 30); return () => clearTimeout(timer); }, []);
  const finish = (next: string | null) => { if (!done.current) { done.current = true; onDone(next); } };
  return (
    <input ref={box} className="ui-text hm-card-name" aria-label={t('Name', 'ชื่อ')} value={text} maxLength={LIMITS.title} onChange={e => setText(e.target.value)} onBlur={() => finish(text.trim())}
      onKeyDown={e => { e.stopPropagation(); if (e.nativeEvent.isComposing) return; if (e.key === 'Enter') finish(text.trim()); if (e.key === 'Escape') finish(null); }} />
  );
}
