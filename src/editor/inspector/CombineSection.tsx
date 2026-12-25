import { useState } from 'react';
import type { BooleanOp } from '../../geometry/boolean';
import type { Slide, SlideElement } from '../../model/types';
import { Section, t, toast, type IconType } from '../../ui';
import { findElement, refitGroup } from '../../model/transform';
import { pruneAnimations } from '../actions';
import { currentSlide, gestureOver, mutateSlide, selectedElements, useEditor } from '../store';

/** Pictures of the result: two overlapping squares where the kept part is filled. */
const A = 'M3 3h11v11H3z', B = 'M10 10h11v11H10z';
const icon = (op: BooleanOp): IconType => function CombineIcon({ size = 20 }) {
  const box = { fill: 'none', stroke: 'currentColor', strokeWidth: 1.3, opacity: 0.55 };
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" aria-hidden>
      {op === 'union' && <path d="M3 3h11v7h7v11H10v-7H3z" fill="currentColor" />}
      {op === 'subtract' && <><path d="M3 3h11v7h-4v4H3z" fill="currentColor" /><path d={B} {...box} strokeDasharray="2 2" /></>}
      {op === 'intersect' && <><path d={A} {...box} /><path d={B} {...box} /><path d="M10 10h4v4h-4z" fill="currentColor" /></>}
      {op === 'exclude' && <path d="M3 3h11v7h7v11H10v-7H3zM10 10v4h4v-4z" fillRule="evenodd" fill="currentColor" />}
      {op === 'fragment' && <><path d="M2 2h11v6.500H8.500V13H2z" fill="currentColor" /><path d="M10 10h4v4h-4z" fill="currentColor" /><path d="M15.500 11H22v11H11v-6.500h4.500z" fill="currentColor" /></>}
    </svg>
  );
};
const ICONS: Record<BooleanOp, IconType> = { union: icon('union'), subtract: icon('subtract'), intersect: icon('intersect'), exclude: icon('exclude'), fragment: icon('fragment') };

export const combineOps = (): { op: BooleanOp; label: string; hint: string; icon: IconType }[] => [
  { op: 'union', label: t('Union', 'รวมกัน'), hint: t('Joins everything into one shape', 'รวมทั้งหมดเป็นรูปเดียว'), icon: ICONS.union },
  { op: 'subtract', label: t('Subtract', 'ตัดออก'), hint: t('Cuts the shapes in front out of the one at the back', 'ใช้รูปด้านหน้าตัดรูปหลังสุด'), icon: ICONS.subtract },
  { op: 'intersect', label: t('Intersect', 'ส่วนซ้อน'), hint: t('Keeps only the part where all overlap', 'เก็บเฉพาะส่วนที่ซ้อนกัน'), icon: ICONS.intersect },
  { op: 'exclude', label: t('Exclude', 'เว้นส่วนซ้อน'), hint: t('Keeps everything but the overlap', 'เก็บทุกส่วนยกเว้นที่ซ้อนกัน'), icon: ICONS.exclude },
  { op: 'fragment', label: t('Fragment', 'แยกชิ้น'), hint: t('Splits at every edge into separate pieces', 'แยกเป็นชิ้นตามทุกขอบ'), icon: ICONS.fragment },
];

/** Text without a panel and open lines have no area, so there is nothing to cut or join. */
export function hasArea(el: SlideElement): boolean {
  switch (el.type) {
    case 'shape': case 'image': return true;
    case 'text': return el.fill.type !== 'none';
    case 'group': return el.children.length > 0 && el.children.every(hasArea);
    case 'line': return false;
  }
}

/**
 * Puts the result where the front-most of the old elements was. The result reuses ids of the old elements, so that their
 * animations stay.
 */
export function swapElements(list: SlideElement[], old: SlideElement[], next: SlideElement[]): SlideElement[] {
  const gone = new Set(old.map(e => e.id)), top = list.reduce((at, e, i) => (gone.has(e.id) ? i : at), -1), kept = (e: SlideElement) => !gone.has(e.id);
  return [...list.slice(0, top + 1).filter(kept), ...next, ...list.slice(top + 1).filter(kept)];
}
function putInPlace(old: SlideElement[], next: SlideElement[]): void {
  const { groupId } = useEditor.getState();
  mutateSlide(slide => {
    const found = groupId ? findElement(slide as Slide, groupId) : null;
    if (found?.el.type === 'group') { found.el.children = swapElements(found.el.children, old, next); refitGroup(found.el); } else slide.elements = swapElements(slide.elements as SlideElement[], old, next);
    pruneAnimations(slide as Slide);
  }, { select: next.map(e => e.id) });
}

export async function combineSelection(op: BooleanOp): Promise<void> {
  const elements = selectedElements(), before = currentSlide(), { deck } = useEditor.getState();
  if (!deck || elements.length < 2) return;
  try {
    const { combineElements } = await import('../../geometry/boolean');
    const next = await combineElements(op, elements, deck.theme);
    await gestureOver();
    // Something else changed while the shapes were being worked out: leave that alone.
    if (currentSlide() !== before) return;
    if (next === elements) { toast(t('These can’t be combined. Pick at least two shapes that have an area.', 'รวมสิ่งที่เลือกไม่ได้ เลือกรูปทรงที่มีพื้นที่อย่างน้อยสองรูป'), { tone: 'error' }); return; }
    if (!next.some(hasArea)) { toast(op === 'intersect' ? t('These shapes don’t overlap, so nothing would be left.', 'รูปทรงเหล่านี้ไม่ซ้อนกัน จึงไม่มีอะไรเหลือ') : t('Nothing would be left, so the shapes stay as they are.', 'จะไม่มีอะไรเหลือ จึงคงรูปทรงไว้ตามเดิม')); return; }
    putInPlace(elements, next);
  } catch {
    toast(t('The shapes couldn’t be combined. Try again, or move one of them a little.', 'รวมรูปทรงไม่สำเร็จ ลองอีกครั้ง หรือขยับรูปใดรูปหนึ่งเล็กน้อย'), { tone: 'error' });
  }
}

export function CombineSection({ elements }: { elements: SlideElement[] }) {
  if (elements.length < 2 || !elements.some(hasArea)) return null;
  return <Section title={t('Combine shapes', 'รวมรูปทรง')}><CombineRows elements={elements} /></Section>;
}

export function CombineRows({ elements }: { elements: SlideElement[] }) {
  const [busy, setBusy] = useState<BooleanOp | null>(null), [over, setOver] = useState<BooleanOp | null>(null);
  const usable = elements.filter(hasArea).length, locked = elements.some(e => e.locked), ops = combineOps();
  const why = locked ? t('Unlock the shapes first.', 'ปลดล็อกรูปทรงก่อน')
    : usable < 2 ? t('Text without a box colour and lines have no area. Pick at least two shapes, pictures or filled boxes.', 'ข้อความที่ไม่มีสีกล่องและเส้นไม่มีพื้นที่ เลือกรูปทรง รูปภาพ หรือกล่องที่มีสีอย่างน้อยสองชิ้น') : null;
  return (
    <>
      <div className="in-combine" onPointerLeave={() => setOver(null)}>
        {ops.map(o => (
          <button key={o.op} type="button" disabled={!!why || !!busy} aria-label={`${o.label}. ${o.hint}`} aria-busy={busy === o.op || undefined}
            onPointerEnter={() => setOver(o.op)} onFocus={() => setOver(o.op)} onClick={() => { setBusy(o.op); void combineSelection(o.op).finally(() => setBusy(null)); }}>
            <o.icon size={22} /><span>{o.label}</span>
          </button>
        ))}
      </div>
      <p className="ui-hint" aria-live="polite">{why ?? (over ? ops.find(o => o.op === over)!.hint : usable < elements.length ? t('Lines and plain text in the selection are left as they are.', 'เส้นและข้อความธรรมดาที่เลือกไว้จะคงเดิม') : t('The new shape takes the look of the one at the back.', 'รูปใหม่ใช้ลักษณะของรูปที่อยู่หลังสุด'))}</p>
    </>
  );
}
