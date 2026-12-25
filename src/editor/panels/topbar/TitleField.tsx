import { useRef } from 'react';
import { LIMITS } from '../../../model/validate';
import { t } from '../../../ui';
import { mutate, useEditor } from '../../store';

const current = (): string => useEditor.getState().deck?.title ?? '';
const write = (title: string): void => mutate(deck => { deck.title = title; }, { key: 'title' });

/** Deck title, edited in place and saved while it is typed, like the slides. It grows with the words so the save state stays beside it. */
export function TitleField() {
  const title = useEditor(s => s.deck?.title ?? '');
  /** What Escape goes back to. */
  const before = useRef(title);
  const blank = t('Untitled deck', 'งานไม่มีชื่อ');
  return (
    <span className="ed-title" data-text={title || blank}>
      <input aria-label={t('Deck title', 'ชื่องาน')} value={title} placeholder={blank} maxLength={LIMITS.title} spellCheck={false}
        onChange={e => write(e.target.value)}
        onFocus={e => { before.current = title; e.currentTarget.select(); }}
        onBlur={() => { const now = current(); if (now.trim() !== now) write(now.trim()); }}
        onKeyDown={e => {
          e.stopPropagation();
          if (e.key === 'Enter' && !e.nativeEvent.isComposing) e.currentTarget.blur();
          if (e.key === 'Escape') { if (title !== before.current) write(before.current); e.currentTarget.blur(); }
        }} />
    </span>
  );
}
