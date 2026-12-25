import { EyeOff, X } from 'lucide-react';
import { useEffect, useRef } from 'react';
import type { Deck, Id, Slide } from '../model/types';
import { AssetProvider } from '../render/assets';
import { t } from '../ui';
import { LazySlide } from './StillSlide';

/** Keeps the place of a hidden slide in a shared deck, see share/forViewers.ts. */
const isBlank = (s: Slide): boolean => s.hidden && !s.elements.length;

/** All slides at a glance, to jump to one during a show. Only the person presenting sees it. */
export function JumpGrid({ deck, assets, current, onPick, onClose }: {
  deck: Deck; assets: (id: Id) => string | undefined; current: number; onPick(index: number): void; onClose(): void;
}) {
  const list = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const back = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const here = list.current?.querySelector<HTMLElement>('[aria-current]');
    here?.focus({ preventScroll: true });
    here?.scrollIntoView({ block: 'center' });
    return () => back?.focus({ preventScroll: true });
  }, [current]);
  const latest = useRef({ current, onClose });
  latest.current = { current, onClose };
  // On the window, because a click beside the slides leaves the focus on nothing. The show behind leaves its keys alone meanwhile.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      if (e.key === 'Escape' || e.code === 'KeyG') { e.preventDefault(); e.stopImmediatePropagation(); latest.current.onClose(); return; }
      const items = [...(list.current?.children ?? [])] as HTMLElement[], focused = items.indexOf(document.activeElement as HTMLElement);
      const at = focused < 0 ? Math.max(0, items.findIndex(i => i.ariaCurrent)) : focused, columns = items.filter(i => i.offsetTop === items[0].offsetTop).length;
      const step = { ArrowRight: 1, ArrowLeft: -1, ArrowDown: columns, ArrowUp: -columns, Home: -at, End: items.length - 1 - at }[e.key];
      if (step === undefined) return;
      e.preventDefault();
      items[Math.min(items.length - 1, Math.max(0, at + step))].focus();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);
  return (
    <div className="pl-grid" role="dialog" aria-modal="true" aria-label={t('Go to a slide', 'ไปที่สไลด์')}>
      <header>
        <h2>{t('Go to a slide', 'ไปที่สไลด์')}</h2>
        <button type="button" className="pl-btn" aria-label={t('Close', 'ปิด')} onClick={onClose}><X size={20} /></button>
      </header>
      <AssetProvider value={assets}>
        <div ref={list} className="pl-grid-list">
          {deck.slides.map((slide, i) => isBlank(slide) ? null : (
            <button key={slide.id} type="button" className={`pl-grid-item${i === current ? ' is-current' : ''}${slide.hidden ? ' is-hidden' : ''}`} aria-current={i === current || undefined}
              aria-label={t('Slide {n}', 'สไลด์ {n}', { n: i + 1 })} onClick={() => onPick(i)}>
              <LazySlide slide={slide} deck={deck} />
              <span>{i + 1}{slide.hidden && <EyeOff size={14} aria-label={t('Hidden', 'ซ่อนอยู่')} />}</span>
            </button>
          ))}
        </div>
      </AssetProvider>
    </div>
  );
}
