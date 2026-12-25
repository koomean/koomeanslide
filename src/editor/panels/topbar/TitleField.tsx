import { useEffect, useRef, useState } from 'react';
import { LIMITS } from '../../../model/validate';
import { t } from '../../../ui';
import { mutate, useEditor } from '../../store';

/** Deck title, edited in place. It grows with the words so the save state stays beside it. */
export function TitleField() {
  const title = useEditor(s => s.deck?.title ?? '');
  const [draft, setDraft] = useState(title);
  const skip = useRef(false);
  useEffect(() => setDraft(title), [title]);
  const blank = t('Untitled deck', 'งานไม่มีชื่อ');
  return (
    <span className="ed-title" data-text={draft || blank}>
      <input aria-label={t('Deck title', 'ชื่องาน')} value={draft} placeholder={blank} maxLength={LIMITS.title} spellCheck={false}
        onChange={e => setDraft(e.target.value)}
        onFocus={e => e.currentTarget.select()}
        onBlur={() => {
          const next = draft.trim();
          if (!skip.current && next !== title) mutate(deck => { deck.title = next; }); else setDraft(title);
          skip.current = false;
        }}
        onKeyDown={e => {
          e.stopPropagation();
          if (e.key === 'Enter' && !e.nativeEvent.isComposing) e.currentTarget.blur();
          if (e.key === 'Escape') { skip.current = true; e.currentTarget.blur(); }
        }} />
    </span>
  );
}
