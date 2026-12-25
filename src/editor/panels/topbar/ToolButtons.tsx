import { ChevronDown, createLucideIcon, Image, Minus, MousePointer2, MoveUpRight, PenTool, Pencil, Shapes, Spline, Type, Waypoints } from 'lucide-react';
import { useState } from 'react';
import { presetPath } from '../../../render/shapes';
import { SHAPES } from '../../../render/shapes';
import { IconButton, Menu, Popover, t, tl } from '../../../ui';
import { insertPictures } from '../../canvas';
import { setTool, useEditor, type Tool } from '../../store';
import { IMAGE_TYPES, pickFiles } from '../files';
import { openInsert } from '../uiStore';

/** Shapes people reach for most. The Elements panel has the rest. */
const QUICK = ['rect', 'roundRect', 'ellipse', 'triangle', 'diamond', 'star', 'polygon', 'arrowRight', 'chevron', 'bubbleRound', 'heart', 'donut'];

export async function addPictures(): Promise<void> {
  const files = await pickFiles(IMAGE_TYPES, true);
  if (files.length) await insertPictures(files);
}

export function ShapeIcon({ preset, size = 26, ratio }: { preset: string; size?: number; ratio?: number }) {
  const aspect = Math.min(1.6, Math.max(0.62, ratio ?? SHAPES.find(s => s.id === preset)?.aspect ?? 1.25));
  const w = aspect >= 1 ? size : size * aspect, h = aspect >= 1 ? size / aspect : size;
  return (
    <svg width={size + 2} height={size + 2} viewBox={`${(w - size) / 2 - 1} ${(h - size) / 2 - 1} ${size + 2} ${size + 2}`} overflow="visible" aria-hidden>
      <path d={presetPath(preset, w, h, {})} fill="currentColor" fillOpacity="0.16" stroke="currentColor" strokeWidth="1.5" strokeLinejoin="round" />
    </svg>
  );
}

/** Drawing tools: pick one, then click or drag on the slide. */
export function ToolButtons() {
  const tool = useEditor(s => s.tool);
  return (
    <div className="ed-tools" role="group" aria-label={t('Insert', 'แทรก')}>
      <IconButton icon={MousePointer2} label={t('Select', 'เลือก')} shortcut="V" active={tool.id === 'select'} onClick={() => setTool({ id: 'select' })} />
      <IconButton icon={Type} label={t('Text', 'ข้อความ')} shortcut="T" active={tool.id === 'text'} onClick={() => setTool({ id: 'text' })} />
      <ShapeTool tool={tool} />
      <LineTool tool={tool} />
      <IconButton icon={PenTool} label={t('Pen: click for corners, drag for curves', 'ปากกา: คลิกเพื่อทำมุม ลากเพื่อทำเส้นโค้ง')} shortcut="P" active={tool.id === 'pen'} onClick={() => setTool({ id: 'pen' })} />
      <IconButton icon={Pencil} label={t('Draw freely', 'วาดอิสระ')} active={tool.id === 'draw'} onClick={() => setTool({ id: 'draw' })} />
      <IconButton icon={Image} label={t('Pictures', 'รูปภาพ')} onClick={() => { void addPictures(); }} />
    </div>
  );
}

function ShapeTool({ tool }: { tool: Tool }) {
  const [open, setOpen] = useState(false);
  return (
    <Popover open={open} onOpenChange={setOpen} align="center" className="ed-quick-pop" trigger={
      <button type="button" className={`ui-icon-btn ed-split-tool${tool.id === 'shape' ? ' is-active' : ''}`} aria-label={t('Shapes', 'รูปทรง')} title={t('Shapes', 'รูปทรง')}>
        <Shapes size={18} strokeWidth={1.8} aria-hidden /><ChevronDown size={12} aria-hidden />
      </button>}>
      <div className="ed-quick">
        {QUICK.map(id => {
          const label = tl(SHAPES.find(s => s.id === id)!.label);
          return <button key={id} type="button" title={label} aria-label={label} onClick={() => { setTool({ id: 'shape', preset: id }); setOpen(false); }}><ShapeIcon preset={id} /></button>;
        })}
      </div>
      <button type="button" className="ui-btn ui-btn-ghost ui-btn-m ui-btn-block" onClick={() => { setOpen(false); openInsert('elements'); }}>{t('All shapes', 'รูปทรงทั้งหมด')}</button>
    </Popover>
  );
}

const CurvedLine = createLucideIcon('curved-line', [['path', { d: 'M4 18C13 18 11 6 20 6', key: 'a' }]]);
const DashedLine = createLucideIcon('dashed-line', [['path', { d: 'M4 12h2.500M10.750 12h2.500M17.500 12h2.500', key: 'a' }]]);

function LineTool({ tool }: { tool: Tool }) {
  const on = tool.id === 'line' ? tool : null;
  const item = (label: string, icon: typeof Minus, kind: 'straight' | 'curve' | 'elbow', arrow: boolean, dash = false) =>
    ({ label, icon, checked: on?.kind === kind && !!on.arrow === arrow && !!on.dash === dash, onSelect: () => setTool({ id: 'line', kind, arrow, dash }) });
  return (
    <Menu align="center" trigger={
      <button type="button" className={`ui-icon-btn ed-split-tool${on ? ' is-active' : ''}`} aria-label={t('Lines and arrows', 'เส้นและลูกศร')} title={t('Lines and arrows', 'เส้นและลูกศร')}>
        <MoveUpRight size={18} strokeWidth={1.8} aria-hidden /><ChevronDown size={12} aria-hidden />
      </button>}
      items={[
        item(t('Line', 'เส้นตรง'), Minus, 'straight', false),
        item(t('Curved line', 'เส้นโค้ง'), CurvedLine, 'curve', false),
        item(t('Dashed line', 'เส้นประ'), DashedLine, 'straight', false, true),
        item(t('Arrow', 'ลูกศร'), MoveUpRight, 'straight', true),
        item(t('Curved arrow', 'ลูกศรโค้ง'), Spline, 'curve', true),
        item(t('Elbow connector', 'เส้นเชื่อมหักมุม'), Waypoints, 'elbow', true),
      ]} />
  );
}
