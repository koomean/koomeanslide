import { ChevronDown, MonitorPlay, Play, Presentation, SkipBack } from 'lucide-react';
import { present } from '../../../player/present';
import { Button, Menu, t, type MenuItem } from '../../../ui';
import { editText, useEditor } from '../../store';
import { flushDeck } from './deckCommands';

/** Runs inside the click, because full screen and new windows are only allowed there. */
export function startPresenting(from: 'here' | 'start', console: boolean): void {
  editText(null);   // closing the text editor writes the last words into the deck
  const { deck, slideId } = useEditor.getState();
  if (!deck) return;
  void flushDeck();
  present({ deckId: deck.id, slide: from === 'here' ? Math.max(0, deck.slides.findIndex(s => s.id === slideId)) : 0, console });
}

export const presentItems = (): MenuItem[] => [
  { label: t('From this slide', 'จากสไลด์นี้'), icon: Play, onSelect: () => startPresenting('here', false) },
  { label: t('From the beginning', 'จากสไลด์แรก'), icon: SkipBack, onSelect: () => startPresenting('start', false) },
  { label: t('Presenter view, with notes', 'มุมมองผู้นำเสนอ พร้อมโน้ต'), icon: MonitorPlay, onSelect: () => startPresenting('here', true) },
];

export function PresentButton({ compact }: { compact: boolean }) {
  return (
    <div className="ed-present">
      <Button variant="primary" icon={Presentation} aria-label={t('Present', 'นำเสนอ')} onClick={() => startPresenting('here', false)}>{!compact && t('Present', 'นำเสนอ')}</Button>
      <Menu align="end" items={presentItems()} trigger={<Button variant="primary" aria-label={t('Ways to present', 'ตัวเลือกการนำเสนอ')}><ChevronDown size={15} aria-hidden /></Button>} />
    </div>
  );
}
