import { ChevronLeft, ChevronRight, Ellipsis, Maximize, Minimize, X } from 'lucide-react';
import type { Id } from '../model/types';
import { Menu, type MenuItem, t, useMedia } from '../ui';
import { canFullscreen, useFullscreen } from './fullscreen';
import type { InkOp, InkStore } from './ink';
import { setReduceMotion, useReduceMotion } from './preferences';
import { ToolPalette } from './ToolPalette';
import type { Brush } from './useInkTool';

export interface PlayControlsProps {
  visible: boolean;
  position: number; total: number;
  brush: Brush; onBrush(brush: Brush): void;
  ink: InkStore; slideId: Id; onInk(change: InkOp): void;
  onNext(): void; onPrevious(): void; onGrid(): void; onFullscreen(): void; onExit(): void;
  onScreen(screen: 'black' | 'white'): void;
}

/** A small bar at the bottom of the show. It comes with the pointer or a tap and leaves again. */
export function PlayControls({ visible, position, total, brush, onBrush, ink, slideId, onInk, onNext, onPrevious, onGrid, onFullscreen, onExit, onScreen }: PlayControlsProps) {
  const full = useFullscreen(), calm = useReduceMotion(), narrow = useMedia('(max-width: 620px)');
  const FullIcon = full ? Minimize : Maximize;
  const fullLabel = full ? t('Leave full screen', 'ออกจากเต็มจอ') : t('Full screen', 'เต็มจอ');
  const more: MenuItem[] = [
    { label: t('All slides', 'สไลด์ทั้งหมด'), shortcut: 'G', onSelect: onGrid },
    ...(narrow && canFullscreen() ? [{ label: fullLabel, onSelect: onFullscreen }] : []),
    { type: 'separator' },
    { label: t('Black screen', 'จอดำ'), shortcut: 'B', onSelect: () => onScreen('black') },
    { label: t('White screen', 'จอขาว'), shortcut: 'W', onSelect: () => onScreen('white') },
    { type: 'separator' },
    { label: t('Show without motion', 'แสดงโดยไม่เคลื่อนไหว'), checked: calm, onSelect: () => setReduceMotion(!calm) },
  ];
  return (
    <div className={`pl-controls${visible ? ' is-visible' : ''}`} role="toolbar" aria-label={t('Slide show controls', 'แถบควบคุมการนำเสนอ')} inert={!visible}>
      <button type="button" className="pl-btn" aria-label={t('Previous', 'ก่อนหน้า')} onClick={onPrevious}><ChevronLeft size={22} /></button>
      <button type="button" className="pl-btn pl-count" aria-label={t('Slide {n} of {m}. Show all slides', 'สไลด์ {n} จาก {m} แสดงทั้งหมด', { n: position, m: total })} onClick={onGrid}>{position} / {total}</button>
      <button type="button" className="pl-btn" aria-label={t('Next', 'ถัดไป')} onClick={onNext}><ChevronRight size={22} /></button>
      <i />
      <ToolPalette compact brush={brush} onBrush={onBrush} ink={ink} slideId={slideId} onInk={onInk} />
      <i />
      {!narrow && canFullscreen() && <button type="button" className="pl-btn" aria-label={fullLabel} title={`${fullLabel} (F)`} onClick={onFullscreen}><FullIcon size={19} /></button>}
      <Menu side="top" align="end" items={more} trigger={<button type="button" className="pl-btn" aria-label={t('More', 'เพิ่มเติม')}><Ellipsis size={21} /></button>} />
      <button type="button" className="pl-btn" aria-label={t('End the show', 'จบการนำเสนอ')} title={`${t('End the show', 'จบการนำเสนอ')} (Esc)`} onClick={onExit}><X size={21} /></button>
    </div>
  );
}
