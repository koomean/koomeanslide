import { ChevronDown, ChevronRight, Diamond, Group, ImageIcon, Infinity as Endless, Plus, Shapes, Slash, Type } from 'lucide-react';
import { memo, useMemo } from 'react';
import { ease } from '../../engine';
import type { Easing, Id, SlideElement } from '../../model/types';
import { t, type IconType } from '../../ui';
import { linesEvery, useBoard } from './board';
import { placedOf } from './facts';
import { addKeyAt, insideAt } from './keyCommands';
import { KeyLane } from './KeyLane';
import { CLASS_ICONS, classColor, effectName, propInfo, seconds } from './labels';
import { barBox, type Row, type Section, tickSteps } from './layout';
import type { Slot } from './timing';
import { toggleClosed, toggleOpen, useAnimUi } from './ui';

const TYPE_ICONS: Record<SlideElement['type'], IconType> = { text: Type, shape: Shapes, image: ImageIcon, line: Slash, group: Group };

const curves = new Map<string, string>();
/** The area under a speed curve in a 100 x 100 box, as a quiet hint inside a bar. */
function curveArea(easing: Easing): string {
  const key = JSON.stringify(easing);
  let d = curves.get(key);
  if (!d) {
    const points: string[] = [];
    for (let i = 0; i <= 24; i++) points.push(`${((i / 24) * 100).toFixed(1)} ${(100 - Math.min(1.12, Math.max(0, ease(easing, i / 24))) * 82).toFixed(1)}`);
    curves.set(key, d = `M0 100L${points.join('L')}L100 100Z`);
  }
  return d;
}

/** One line of the time line: its name, which stays in view, and its bars. */
export const TimelineRow = memo(function TimelineRow({ row, top, picked, near, view }: { row: Row; top: number; picked: ReadonlySet<Id>; near: boolean; view: { left: number; right: number } }) {
  const { slide, names, side, rowH, sections, scale, place } = useBoard(), hover = useAnimUi(s => s.hover === row.target);
  const { major } = tickSteps(scale), [first] = row.slots;
  return (
    <div className={`an-row is-${row.kind}${near ? ' is-near' : ''}${hover ? ' is-hover' : ''}`} style={{ top, height: rowH }} data-row={row.key}>
      <div className="an-row-name" style={{ width: side }} data-name={row.key}><RowName row={row} name={names.get(row.target) ?? ''} el={placedOf(slide).get(row.target)?.el} /></div>
      <div className="an-row-lane" style={{ left: side }}>
        {sections.map(s => (s.x < view.right && s.x + s.w > view.left ? <div key={s.track} className="an-lane-bg" style={{ left: s.x, width: s.w, backgroundImage: linesEvery(major * scale, 'var(--an-grid)') }} /> : null))}
        {row.kind === 'prop' ? <KeyLane slot={first} prop={row.prop} section={place(first)} />
          : row.slots.map(slot => {
            const lanes = row.kind === 'element' ? row.laneCount : 1, lane = row.kind === 'element' ? row.lanes.get(slot.anim.id) ?? 0 : 0;
            return <Bar key={slot.anim.id} slot={slot} section={place(slot)} scale={scale} picked={picked.has(slot.anim.id)} lane={lane} lanes={lanes}
              quiet={row.kind === 'element' && row.open} name={names.get(slot.anim.target) ?? ''} />;
          })}
      </div>
    </div>
  );
});

function RowName({ row, name, el }: { row: Row; name: string; el: SlideElement | undefined }) {
  const open = useAnimUi(s => row.kind !== 'prop' && s.open.has(row.slots[0].anim.id)), [slot] = row.slots, { anim } = slot;
  const keys = (id: Id) => (
    <button type="button" className="an-fold" aria-expanded={open} aria-label={open ? t('Hide keyframes', 'ซ่อนคีย์เฟรม') : t('Show keyframes', 'แสดงคีย์เฟรม')} onClick={() => toggleOpen(id)}>
      <Diamond size={12} strokeWidth={2.2} fill={open ? 'currentColor' : 'none'} aria-hidden /></button>
  );
  if (row.kind === 'prop') {
    return (
      <span className="an-name is-prop"><span>{propInfo(row.prop).name}</span>
        <button type="button" className="an-fold" aria-label={t('Add a keyframe at the playhead', 'เพิ่มคีย์เฟรมที่หัวอ่าน')} onClick={() => addKeyAt(anim.id, row.prop, insideAt(slot).share)}><Plus size={13} aria-hidden /></button></span>
    );
  }
  if (row.kind === 'anim') {
    const Icon = CLASS_ICONS[anim.cls];
    return <span className="an-name is-anim" style={{ '--c': classColor(anim.cls) } as React.CSSProperties}><Icon size={13} strokeWidth={2.2} aria-hidden /><span>{effectName(anim)}</span>{anim.cls === 'keyframes' && keys(anim.id)}</span>;
  }
  const Icon = el ? TYPE_ICONS[el.type] : Shapes;
  return (
    <span className="an-name">
      {row.alone ? <i className="an-fold" /> : <button type="button" className="an-fold" aria-expanded={row.open} aria-label={row.open ? t('Fold {name}', 'พับ {name}', { name }) : t('Unfold {name}', 'กาง {name}', { name })} onClick={() => toggleClosed(row.target)}>
        {row.open ? <ChevronDown size={14} aria-hidden /> : <ChevronRight size={14} aria-hidden />}</button>}
      <Icon size={14} strokeWidth={1.9} aria-hidden /><span title={name}>{name}</span>{row.alone && anim.cls === 'keyframes' && keys(anim.id)}
    </span>
  );
}

const Bar = memo(function Bar({ slot, section, scale, picked, lane, lanes, quiet, name }: {
  slot: Slot; section: Section; scale: number; picked: boolean; lane: number; lanes: number; /** only a summary of the lines below */ quiet: boolean; name: string;
}) {
  const { anim } = slot, box = barBox(slot, anim, section, scale), left = section.x + box.left, curve = useMemo(() => curveArea(anim.easing), [anim.easing]);
  const wait = Math.max(0, Math.min(slot.start, slot.dep < 0 || slot.implicit ? anim.delay : 0)) * scale, slim = lanes > 1;
  const style = { '--c': classColor(anim.cls), '--lane': lane, '--lanes': lanes } as React.CSSProperties;
  if (quiet) return <div className="an-shadow-bar" style={{ ...style, left, width: Math.max(3, box.full) }} aria-hidden />;
  const label = t('{name}: {effect}. Starts at {start}, lasts {length}', '{name}: {effect} เริ่มที่ {start} นาน {length}', { name, effect: effectName(anim), start: seconds(slot.start), length: seconds(anim.duration) });
  return (
    <div className={`an-bar${picked ? ' is-picked' : ''}${slim ? ' is-slim' : ''}`} style={{ ...style, left, width: Math.max(4, box.width) }} data-bar={anim.id} role="button" aria-pressed={picked} aria-label={label} title={label}>
      {wait > 3 && <i className="an-wait" style={{ width: wait }} />}
      {box.ghosts.map((x, i) => <i key={i} className="an-again" style={{ left: x, width: Math.min(box.width, box.full - x) - 1, opacity: Math.max(0.12, 0.62 - i * 0.1) }} />)}
      {box.endless && <Endless className="an-endless" style={{ left: Math.max(box.width + 3, box.full - 18) }} size={14} strokeWidth={2.2} aria-hidden />}
      {box.width > 12 && !slim && <svg className="an-bar-curve" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden><path d={curve} /></svg>}
      {anim.autoReverse && box.width > 26 && <i className="an-turn" />}
      {box.width > 76 && !slim && <span>{effectName(anim)}</span>}
      <b className="an-edge is-start" data-edge="start" /><b className="an-edge is-end" data-edge="end" />
    </div>
  );
});
