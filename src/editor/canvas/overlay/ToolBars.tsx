/** Small bars at the top of the canvas with the options of the tool in use. Phones show the hint and Done in their own bar. */
import { Check, CircleSlash2, Diamond, Pin, RotateCcw, Spline, Trash2, Undo2, X } from 'lucide-react';
import type { ReactNode } from 'react';
import { Button, ColorField, IconButton, Segmented, t, usePhone } from '../../../ui';
import { currentSlide, setTool, useEditor } from '../../store';
import { useCanvas } from '../canvasStore';
import { cancelCrop, MAX_CROP_ZOOM, resetCrop, useCrop, zoomOf, zoomPicture } from '../tools/crop';
import { setStay, staysDrawing, useDraw } from '../tools/draw';
import { canEditNodes, deletePicked, outlineOf, parseKey, smoothPicked, toggleClosed, useNodes } from '../tools/nodes';
import { dropLastPoint, finishPen, usePen } from '../tools/pen';
import { locate } from '../tree';

export function ToolBars() {
  const id = useEditor(s => s.tool.id);
  if (id === 'crop') return <CropBar />;
  if (id === 'nodes') return <NodesBar />;
  if (id === 'draw') return <DrawBar />;
  return id === 'pen' ? <PenBar /> : null;
}

const Bar = ({ label, children }: { label: string; children: ReactNode }) =>
  <div className="cv-bar ui-motion" role="toolbar" aria-label={label} onContextMenu={e => e.preventDefault()}>{children}</div>;
const done = () => setTool({ id: 'select' });
const Done = () => (usePhone() ? null : <Button variant="primary" size="s" icon={Check} onClick={done}>{t('Done', 'เสร็จ')}</Button>);

function CropBar() {
  const zoom = useCrop(s => (s.at ? zoomOf(s.draft) : 1));
  return (
    <Bar label={t('Crop picture', 'ครอบตัดรูป')}>
      <label className="cv-zoom">
        <span>{t('Zoom', 'ซูม')}</span>
        {/* The slider is logarithmic, so every step looks equally large. */}
        <input type="range" min="0" max="1" step="0.005" value={Math.log(Math.max(1, zoom)) / Math.log(MAX_CROP_ZOOM)} aria-valuetext={`${Math.round(zoom * 100)}%`}
          onKeyDown={e => { if (e.key !== 'Enter' && e.key !== 'Escape') e.stopPropagation(); }} onChange={e => { const { draft } = useCrop.getState(); useCrop.setState({ draft: zoomPicture(draft, MAX_CROP_ZOOM ** Number(e.target.value)) }); }} />
      </label>
      <IconButton icon={RotateCcw} label={t('Show the whole picture', 'แสดงทั้งรูป')} side="bottom" onClick={resetCrop} />
      <IconButton icon={X} label={t('Cancel', 'ยกเลิก')} shortcut="Esc" side="bottom" onClick={cancelCrop} />
      <Done />
    </Bar>
  );
}

function NodesBar() {
  const picked = useNodes(s => s.picked), touch = useCanvas(s => s.touch), id = useEditor(s => (s.tool.id === 'nodes' ? s.tool.elementId : '')), slide = useEditor(currentSlide), phone = usePhone();
  const el = slide && id ? locate(slide, id)?.el : null;
  if (!canEditNodes(el)) return null;
  const outline = outlineOf(el), nodes = picked.map(parseKey).map(([sub, i]) => outline[sub]?.nodes[i]).filter(n => !!n), [sub] = picked[0] ? parseKey(picked[0]) : [0];
  const closed = !!outline[sub]?.closed, smooth = nodes.length > 0 && nodes.every(n => n.smooth);
  if (phone && !nodes.length && closed) return null;
  return (
    <Bar label={t('Edit points', 'แก้ไขจุด')}>
      {nodes.length ? <>
        <Segmented label={t('Kind of point', 'ชนิดของจุด')} value={smooth ? 'smooth' : nodes.some(n => n.smooth) ? undefined : 'corner'} onChange={v => smoothPicked(v === 'smooth')}
          options={[{ value: 'corner', label: t('Corner', 'มุม'), icon: Diamond }, { value: 'smooth', label: t('Smooth', 'โค้งเรียบ'), icon: Spline }]} />
        <IconButton icon={Trash2} label={t('Delete points', 'ลบจุด')} shortcut="Delete" side="bottom" onClick={deletePicked} />
      </> : !phone && <p className="cv-hint">{touch ? t('Tap the outline twice to add a point', 'แตะที่เส้นสองครั้งเพื่อเพิ่มจุด') : t('Double-click the outline to add a point', 'ดับเบิลคลิกที่เส้นเพื่อเพิ่มจุด')}</p>}
      {el.type === 'shape' && (nodes.length > 0 || !closed) && (
        <Button size="s" variant="ghost" icon={closed ? CircleSlash2 : undefined} onClick={toggleClosed}>{closed ? t('Open here', 'เปิดเส้นตรงนี้') : t('Close path', 'ปิดเส้น')}</Button>
      )}
      <Done />
    </Bar>
  );
}

const WIDTHS = { 2: 'fine', 4: 'medium', 8: 'bold', 16: 'marker' } as const;
function DrawBar() {
  const color = useDraw(s => s.color), width = useDraw(s => s.width), touch = useCanvas(s => s.touch);
  useDraw(s => s.stay);
  const stay = staysDrawing(touch ? 'touch' : 'mouse');
  return (
    <Bar label={t('Drawing', 'วาดอิสระ')}>
      <ColorField label={t('Colour', 'สี')} value={color} onChange={c => useDraw.setState({ color: c })} />
      <div className="cv-widths" role="radiogroup" aria-label={t('Thickness', 'ความหนา')}>
        {Object.keys(WIDTHS).map(Number).map(w => (
          <button key={w} type="button" role="radio" aria-checked={width === w} aria-label={t('{n} px', '{n} พิกเซล', { n: w })} onClick={() => useDraw.setState({ width: w })}><i style={{ height: Math.max(2, w * 0.75) }} /></button>
        ))}
      </div>
      <IconButton icon={Pin} label={t('Keep drawing after each stroke', 'วาดต่อเนื่องหลายเส้น')} side="bottom" active={stay} onClick={() => setStay(!stay)} />
      <Done />
    </Bar>
  );
}

function PenBar() {
  const count = usePen(s => s.nodes.length), touch = useCanvas(s => s.touch), phone = usePhone();
  if (!count) return phone ? null : <Bar label={t('Pen', 'ปากกา')}><p className="cv-hint">{touch ? t('Tap for corners, drag for curves', 'แตะเพื่อทำมุม ลากเพื่อทำเส้นโค้ง') : t('Click for corners, drag for curves', 'คลิกเพื่อทำมุม ลากเพื่อทำเส้นโค้ง')}</p></Bar>;
  return (
    <Bar label={t('Pen', 'ปากกา')}>
      <IconButton icon={Undo2} label={t('Remove the last point', 'ลบจุดล่าสุด')} shortcut="Backspace" side="bottom" onClick={dropLastPoint} />
      {count > 2 && <Button size="s" variant="ghost" onClick={() => finishPen(true)}>{t('Close path', 'ปิดเส้น')}</Button>}
      <Button size="s" variant="primary" icon={Check} disabled={count < 2} onClick={() => finishPen()}>{t('Finish', 'จบเส้น')}</Button>
    </Bar>
  );
}
