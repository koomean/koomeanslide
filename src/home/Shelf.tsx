import { ChevronLeft, ChevronRight, Search, X } from 'lucide-react';
import { useDeferredValue, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import type { DeckMeta } from '../model/types';
import { getLang, IconButton, Segmented, t } from '../ui';
import { DeckCard } from './DeckCard';

type Sort = 'recent' | 'name';
const SORT_KEY = 'ks-home-sort';
/** With fewer, everything is in view anyway. */
const SEARCH_FROM = 7;

/** The person's presentations with search and order. */
export function DeckShelf({ decks, children }: { decks: DeckMeta[]; children?: ReactNode }) {
  const [query, setQuery] = useState(''), wanted = useDeferredValue(query.trim());
  const [sort, setSort] = useState<Sort>(() => (localStorage.getItem(SORT_KEY) === 'name' ? 'name' : 'recent'));
  const box = useRef<HTMLInputElement>(null);
  const shown = useMemo(() => {
    const fold = (s: string) => s.normalize('NFC').toLocaleLowerCase(), words = fold(wanted).split(/\s+/).filter(Boolean);
    const found = words.length ? decks.filter(d => { const title = fold(d.title); return words.every(w => title.includes(w)); }) : decks;
    if (sort === 'recent') return found;
    const order = new Intl.Collator(getLang(), { numeric: true, sensitivity: 'base' });
    return [...found].sort((a, b) => order.compare(a.title, b.title));
  }, [decks, wanted, sort]);
  const many = decks.length >= SEARCH_FROM;
  useEffect(() => {
    if (!many) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== '/' || e.metaKey || e.ctrlKey || e.altKey || (e.target as Element).closest('input, textarea, [role="menu"], [role="dialog"]')) return;
      e.preventDefault();
      box.current?.focus();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [many]);
  return (
    <section className="hm-section" aria-labelledby="hm-decks">
      <div className="hm-section-head">
        <h2 id="hm-decks">{t('Your presentations', 'งานของคุณ')}{many && <span className="hm-count">{decks.length}</span>}</h2>
        {many && (
          <div className="hm-tools">
            <div className="hm-search">
              <Search size={16} aria-hidden />
              <input ref={box} type="text" role="searchbox" enterKeyHint="search" className="ui-text" value={query} placeholder={t('Search by name', 'ค้นหาตามชื่อ')} aria-label={t('Search your presentations', 'ค้นหางานของคุณ')}
                onChange={e => setQuery(e.target.value)} onKeyDown={e => { if (e.key === 'Escape') { if (query) setQuery(''); else e.currentTarget.blur(); } }} />
              {query && <button type="button" aria-label={t('Clear search', 'ล้างคำค้น')} onClick={() => { setQuery(''); box.current?.focus(); }}><X size={15} /></button>}
            </div>
            <Segmented value={sort} label={t('Order', 'เรียงตาม')} options={[{ value: 'recent', label: t('Recent', 'ล่าสุด') }, { value: 'name', label: t('Name', 'ชื่อ') }]} onChange={v => { setSort(v); localStorage.setItem(SORT_KEY, v); }} />
          </div>
        )}
      </div>
      {children}
      {shown.length > 0 && <ul className="hm-cards">{shown.map(d => <DeckCard key={d.id} deck={d} />)}</ul>}
      {decks.length > 0 && shown.length === 0 && <p className="hm-none" role="status">{t('No presentation is called “{query}”.', 'ไม่มีงานที่ชื่อ “{query}”', { query: wanted })}</p>}
    </section>
  );
}

/** A single row that slides sideways, with arrows for people without a touch pad. */
export function Row({ id, title, children }: { id: string; title: string; children: ReactNode }) {
  const track = useRef<HTMLDivElement>(null), [ends, setEnds] = useState({ start: true, end: true });
  useEffect(() => {
    const node = track.current!;
    const look = () => {
      const next = { start: node.scrollLeft < 8, end: node.scrollLeft + node.clientWidth > node.scrollWidth - 8 };
      setEnds(old => (old.start === next.start && old.end === next.end ? old : next));
    };
    look();
    node.addEventListener('scroll', look, { passive: true });
    const watch = new ResizeObserver(look);
    watch.observe(node);
    if (node.firstElementChild) watch.observe(node.firstElementChild);
    return () => { node.removeEventListener('scroll', look); watch.disconnect(); };
  }, []);
  const go = (way: 1 | -1) => track.current?.scrollBy({ left: way * track.current.clientWidth * 0.8, behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
  return (
    <section className="hm-section" aria-labelledby={id}>
      <div className="hm-section-head">
        <h2 id={id}>{title}</h2>
        {!(ends.start && ends.end) && <div className="hm-tools hm-arrows"><IconButton icon={ChevronLeft} label={t('Earlier templates', 'เทมเพลตก่อนหน้า')} disabled={ends.start} onClick={() => go(-1)} /><IconButton icon={ChevronRight} label={t('More templates', 'เทมเพลตถัดไป')} disabled={ends.end} onClick={() => go(1)} /></div>}
      </div>
      <div ref={track} className="hm-row">{children}</div>
    </section>
  );
}
