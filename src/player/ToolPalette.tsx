import { Eraser, Highlighter, MousePointer2, Pen, Undo2 } from 'lucide-react';
import { useSyncExternalStore, type ComponentType } from 'react';
import type { Id } from '../model/types';
import { t, tl, type Label } from '../ui';
import { HIGHLIGHT_COLORS, PEN_COLORS, type InkOp, type InkStore, type InkTool } from './ink';
import type { Brush } from './useInkTool';

/** A dot with rays, drawn here because the icon set has no laser pointer. */
const LaserIcon: ComponentType<{ size?: number | string }> = ({ size = 20 }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" aria-hidden>
    <circle cx="8" cy="16" r="2.4" fill="currentColor" /><path d="M11.5 12.5 20 4M8 9.5V8M14.5 16H16M12.6 20.6l-1-1M3.4 11.4l1 1M3.4 20.6l1-1" />
  </svg>
);

const COLOR_NAMES: Record<string, Label> = {
  '#e5352b': { en: 'Red', th: 'แดง' }, '#ffb300': { en: 'Amber', th: 'เหลืองอำพัน' }, '#1a8f6a': { en: 'Green', th: 'เขียว' }, '#245beb': { en: 'Blue', th: 'น้ำเงิน' },
  '#16233a': { en: 'Dark', th: 'เข้ม' }, '#ffffff': { en: 'White', th: 'ขาว' }, '#ffe14d': { en: 'Yellow', th: 'เหลือง' }, '#7de38d': { en: 'Light green', th: 'เขียวอ่อน' },
  '#7fd4ff': { en: 'Light blue', th: 'ฟ้า' }, '#ff9ecb': { en: 'Pink', th: 'ชมพู' },
};

export const defaultBrush = (tool: InkTool | null, last: Brush): Brush => {
  const list = tool === 'highlighter' ? HIGHLIGHT_COLORS : PEN_COLORS;
  return { tool, color: list.includes(last.color) ? last.color : list[0] };
};

/** Pointer, pen, highlighter and laser, with colours for the chosen one. The same in the show and in the console. */
export function ToolPalette({ brush, onBrush, ink, slideId, onInk, compact }: {
  brush: Brush; onBrush(brush: Brush): void; ink: InkStore; slideId: Id; onInk(change: InkOp): void; compact?: boolean;
}) {
  useSyncExternalStore(ink.subscribe, ink.getVersion);
  const drawn = ink.on(slideId).length > 0;
  const tool = (id: InkTool | null, label: string, Icon: ComponentType<{ size?: number | string }>, key?: string) => (
    <button type="button" className={`pl-btn${brush.tool === id ? ' is-on' : ''}`} aria-pressed={brush.tool === id} aria-label={label} title={key ? `${label} (${key})` : label}
      onClick={() => onBrush(defaultBrush(brush.tool === id ? null : id, brush))}><Icon size={20} /></button>
  );
  const colors = brush.tool === 'pen' ? PEN_COLORS : brush.tool === 'highlighter' ? HIGHLIGHT_COLORS : [];
  return (
    <>
      {!compact && tool(null, t('Pointer', 'ตัวชี้'), MousePointer2)}
      {tool('pen', t('Pen', 'ปากกา'), Pen, 'P')}
      {tool('highlighter', t('Highlighter', 'ปากกาเน้นข้อความ'), Highlighter, 'H')}
      {tool('laser', t('Laser pointer', 'เลเซอร์'), LaserIcon, 'L')}
      {drawn && (
        <>
          <button type="button" className="pl-btn" aria-label={t('Undo drawing', 'ย้อนเส้นล่าสุด')} title={t('Undo drawing', 'ย้อนเส้นล่าสุด')} onClick={() => onInk({ op: 'undo', slideId })}><Undo2 size={20} /></button>
          <button type="button" className="pl-btn" aria-label={t('Clear drawing', 'ลบเส้นทั้งหมด')} title={`${t('Clear drawing', 'ลบเส้นทั้งหมด')} (E)`} onClick={() => onInk({ op: 'clear', slideId })}><Eraser size={20} /></button>
        </>
      )}
      {colors.length > 0 && (
        <span className="pl-colors" role="group" aria-label={t('Color', 'สี')}>
          {colors.map(c => <button key={c} type="button" className={c === brush.color ? 'is-on' : ''} aria-label={tl(COLOR_NAMES[c])} aria-pressed={c === brush.color} style={{ '--c': c } as React.CSSProperties} onClick={() => onBrush({ ...brush, color: c })} />)}
        </span>
      )}
    </>
  );
}
