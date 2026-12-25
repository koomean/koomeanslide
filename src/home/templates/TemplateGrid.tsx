import { useEffect, useRef, useState } from 'react';
import { ensureFonts } from '../../fonts';
import { SLIDE_H, SLIDE_W } from '../../model/factory';
import type { Deck } from '../../model/types';
import { StillSlide } from '../../player/StillSlide';
import { getLang, tl } from '../../ui/i18n';
import { Mount } from '../Mount';
import { BUILTIN_TEMPLATES, type BuiltinTemplate } from './builtin';
import './grid.css';

const WIDE = { w: SLIDE_W, h: SLIDE_H };

/** Covers are built once per language, one at a time and only while the page has nothing better to do. */
const covers = new Map<string, Promise<Deck>>();
let queue: Promise<unknown> = Promise.resolve();
const rest = (): Promise<void> => new Promise(resolve => { if ('requestIdleCallback' in window) requestIdleCallback(() => resolve(), { timeout: 400 }); else setTimeout(resolve, 30); });
function coverOf(template: BuiltinTemplate): Promise<Deck> {
  const key = `${template.id}:${getLang()}`;
  let cover = covers.get(key);
  if (!cover) {
    cover = queue.then(rest).then(async () => {
      const deck = template.build(), first: Deck = { ...deck, slides: deck.slides.slice(0, 1) };
      await ensureFonts(first).catch(() => undefined);
      return first;
    });
    queue = cover.catch(() => undefined);
    covers.set(key, cover);
  }
  return cover;
}

/** The built-in templates as slide mounts. Every pick gives a deck of its own, so nobody edits the original. */
export function TemplateGrid({ onPick }: { onPick(deck: Deck): void }) {
  return (
    <ul className="hm-templates">
      {BUILTIN_TEMPLATES.map(template => <li key={template.id}><TemplateCard template={template} onPick={onPick} /></li>)}
    </ul>
  );
}

function TemplateCard({ template, onPick }: { template: BuiltinTemplate; onPick(deck: Deck): void }) {
  const box = useRef<HTMLButtonElement>(null), [cover, setCover] = useState<Deck | null>(null);
  useEffect(() => {
    let here = true;
    const watch = new IntersectionObserver(entries => {
      if (!entries.some(e => e.isIntersecting)) return;
      watch.disconnect();
      coverOf(template).then(deck => { if (here) setCover(deck); }, () => undefined);
    }, { rootMargin: '300px' });
    watch.observe(box.current!);
    return () => { here = false; watch.disconnect(); };
  }, [template]);
  return (
    <button ref={box} type="button" className="hm-template hm-lift" aria-label={tl(template.label)} onClick={() => onPick(template.build())}>
      <Mount size={WIDE} title={<span className="hm-template-name">{tl(template.label)}</span>}>
        {cover && <div className="hm-template-cover" aria-hidden><StillSlide slide={cover.slides[0]} deck={cover} /></div>}
      </Mount>
    </button>
  );
}
