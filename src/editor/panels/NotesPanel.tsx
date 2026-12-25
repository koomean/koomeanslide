import { useEffect, useId, useRef } from 'react';
import { t } from '../../ui';
import { currentSlide, mutate, useEditor } from '../store';

const BURST = 1400;

/** Speaker notes of the open slide. A pause in typing starts a new undo step. */
export function NotesPanel({ autoFocus }: { autoFocus?: boolean }) {
  const notes = useEditor(s => currentSlide(s)?.notes ?? ''), slideId = useEditor(s => s.slideId), id = useId();
  const burst = useRef({ n: 0, at: 0, slide: '' });
  const field = useRef<HTMLTextAreaElement>(null);
  useEffect(() => { field.current?.scrollTo(0, 0); }, [slideId]);
  const type = (text: string) => {
    const b = burst.current, now = Date.now();
    if (now - b.at > BURST || b.slide !== slideId) b.n++;
    b.at = now; b.slide = slideId;
    mutate(deck => { const slide = deck.slides.find(s => s.id === slideId); if (slide) slide.notes = text; }, { key: `notes-${slideId}-${b.n}` });
  };
  return (
    <div className="ed-notes">
      <label className="visually-hidden" htmlFor={id}>{t('Speaker notes', 'โน้ตผู้พูด')}</label>
      <textarea ref={field} id={id} autoFocus={autoFocus} maxLength={50000} value={notes} placeholder={t('What do you want to say on this slide? Only you see these notes while presenting.', 'อยากพูดอะไรในสไลด์นี้ มีเพียงคุณที่เห็นโน้ตขณะนำเสนอ')}
        onChange={e => type(e.target.value)} onKeyDown={e => { if (e.key === 'Escape') e.currentTarget.blur(); const mod = e.metaKey || e.ctrlKey; if (!(mod && 'zys'.includes(e.key.toLowerCase()))) e.stopPropagation(); }} />
    </div>
  );
}
