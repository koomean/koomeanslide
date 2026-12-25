import {
  AlignCenter, AlignJustify, AlignLeft, AlignRight, ArrowDownToLine, ArrowUpToLine, Ban, Bold, FoldVertical, Italic, List, ListIndentDecrease, ListIndentIncrease, ListOrdered, Minus, Plus, Strikethrough,
  Subscript, Superscript, Type, Underline,
} from 'lucide-react';
import { useMemo } from 'react';
import { useShallow } from 'zustand/react/shallow';
import type { SlideElement, TextBody } from '../../model/types';
import { DEFAULT_THEME, ptToPx, pxToPt } from '../../model/factory';
import { Button, ColorField, IconButton, NumberField, Row, Section, Segmented, Select, SliderField, Switch, t, tl, useCoarse } from '../../ui';
import { isMac } from '../canvas/shortcutList';
import { applyParagraph, applyTextStyle, setTextFit, setTextStretch, useTextFormat } from '../canvas/textCommands';
import { editText, useEditor } from '../store';
import { common, hasWords, ofType, withText, type WithText } from './common';
import { FontPicker } from './FontPicker';
import { stepSize, toggleBold, uploadedFonts, WEIGHT_LABELS, weightsOf } from './fontList';
import { edit } from './useSelected';

export function useWeights(font: string | undefined): number[] {
  const theme = useEditor(s => s.deck?.theme) ?? DEFAULT_THEME;
  const fonts = useEditor(useShallow(s => (s.deck ? Object.values(s.deck.assets).filter(a => a.kind === 'font') : [])));
  return useMemo(() => weightsOf(font, theme, uploadedFonts(Object.fromEntries(fonts.map(a => [a.id, a])))), [font, theme, fonts]);
}

export function TextSection({ elements }: { elements: SlideElement[] }) {
  const format = useTextFormat(), bodies = withText(elements), editing = useEditor(s => s.editingId !== null);
  if (!format) return null;
  if (!editing && !elements.some(hasWords)) {
    // Shapes can hold text, but formatting for words that are not there would only be in the way.
    const shape = ofType(elements, 'shape')[0];
    return elements.length === 1 && shape ? <Section title={t('Text', 'ข้อความ')}><Button block icon={Type} disabled={shape.locked} onClick={() => editText(shape.id)}>{t('Add text to the shape', 'เพิ่มข้อความในรูปทรง')}</Button></Section> : null;
  }
  return (
    <>
      <Section title={t('Text', 'ข้อความ')}>
        <FontPicker value={format.style.font} />
        <SizeWeightRow />
        <StyleButtons />
        <AlignRow bodies={bodies} />
        <StretchRow bodies={bodies} />
        <ListRow />
      </Section>
      <Section title={t('Spacing and box', 'ระยะห่างและกล่องข้อความ')} collapsible defaultOpen={false}>
        <SpacingRows bodies={bodies} />
      </Section>
    </>
  );
}

export function SizeWeightRow() {
  const style = useTextFormat()?.style ?? {}, weights = useWeights(style.font);
  const pt = style.size === undefined ? undefined : pxToPt(style.size);
  const setPt = (v: number) => applyTextStyle({ size: ptToPx(v) });
  return (
    <div className="in-line">
      <div className="in-size">
        <IconButton icon={Minus} size="s" label={t('Smaller', 'เล็กลง')} disabled={pt === undefined} onClick={() => setPt(stepSize(pt!, -1))} />
        <NumberField label={t('Size in points', 'ขนาดเป็นพอยต์')} min={1} max={2000} step={0.5} value={pt} onChange={setPt} />
        <IconButton icon={Plus} size="s" label={t('Larger', 'ใหญ่ขึ้น')} disabled={pt === undefined} onClick={() => setPt(stepSize(pt!, 1))} />
      </div>
      <Select label={t('Weight', 'น้ำหนักตัวอักษร')} disabled={weights.length < 2} value={style.weight === undefined ? undefined : String(nearest(weights, style.weight))}
        options={weights.map(w => ({ value: String(w), label: tl(WEIGHT_LABELS[w] ?? { en: String(w), th: String(w) }), style: { fontWeight: w } }))} onChange={v => applyTextStyle({ weight: Number(v) })} />
    </div>
  );
}
const nearest = (weights: number[], w: number): number => weights.reduce((a, b) => (Math.abs(b - w) < Math.abs(a - w) ? b : a), weights[0]);

export function StyleButtons() {
  const style = useTextFormat()?.style ?? {}, weights = useWeights(style.font);
  return (
    <div className="in-icons is-text">
      <ColorField label={t('Text colour', 'สีข้อความ')} value={style.color} onChange={color => applyTextStyle({ color })} />
      <IconButton icon={Bold} label={t('Bold', 'ตัวหนา')} active={(style.weight ?? 0) >= 600} onClick={() => applyTextStyle({ weight: toggleBold(style.weight, weights) })} />
      <IconButton icon={Italic} label={t('Italic', 'ตัวเอียง')} active={!!style.italic} onClick={() => applyTextStyle({ italic: !style.italic })} />
      <IconButton icon={Underline} label={t('Underline', 'ขีดเส้นใต้')} active={!!style.underline} onClick={() => applyTextStyle({ underline: !style.underline })} />
      <IconButton icon={Strikethrough} label={t('Strikethrough', 'ขีดทับ')} active={!!style.strike} onClick={() => applyTextStyle({ strike: !style.strike })} />
    </div>
  );
}

export function AlignRow({ bodies }: { bodies: WithText[] }) {
  const para = useTextFormat()?.para ?? {};
  return (
    <div className="in-line">
      <Segmented label={t('Alignment', 'การจัดแนว')} value={para.align} onChange={align => applyParagraph({ align })} options={[
        { value: 'left', label: t('Left', 'ชิดซ้าย'), icon: AlignLeft }, { value: 'center', label: t('Centre', 'กึ่งกลาง'), icon: AlignCenter }, { value: 'right', label: t('Right', 'ชิดขวา'), icon: AlignRight }, { value: 'justify', label: t('Justify', 'เต็มแนว'), icon: AlignJustify }]} />
      <Segmented label={t('Position in the box', 'ตำแหน่งในกล่อง')} value={common(bodies, e => e.text.vAlign)} onChange={v => edit(bodies, 'valign', el => { el.text.vAlign = v; })} options={[
        { value: 'top', label: t('Top', 'ชิดบน'), icon: ArrowUpToLine }, { value: 'middle', label: t('Middle', 'กึ่งกลาง'), icon: FoldVertical }, { value: 'bottom', label: t('Bottom', 'ชิดล่าง'), icon: ArrowDownToLine }]} />
    </div>
  );
}

/** The same choice as "Stretch to fill" in the list below, kept in plain view: letters that go wherever the box is pulled. */
export function StretchRow({ bodies }: { bodies: WithText[] }) {
  const on = bodies.length > 0 && bodies.every(e => e.text.fit === 'stretch'), keys = !useCoarse() && bodies.every(e => e.type === 'text');
  return (
    <Switch label={t('Stretch to fill the box', 'ยืดตัวอักษรให้เต็มกล่อง')} checked={on} disabled={!bodies.length} onChange={setTextStretch}
      hint={on || !keys ? t('The letters follow every handle.', 'ลากจุดดึงจุดใดก็ยืดตัวอักษรได้') : t('Or hold {key} and pull any handle.', 'หรือกด {key} ค้างไว้แล้วลากจุดดึงจุดใดก็ได้', { key: isMac ? '⌘' : 'Ctrl' })} />
  );
}

export function ListRow() {
  const para = useTextFormat()?.para ?? {}, { bullet, level = 0 } = para;
  const chars = ['•', '◦', '▪', '–', '✓', '→', '★'], formats = ['1.', '1)', 'a.', 'A.', 'i.', 'I.'] as const;
  return (
    <>
      <div className="in-line">
        <Segmented label={t('List', 'รายการ')} value={bullet?.type} onChange={v => applyParagraph({ bullet: v === 'char' ? { type: 'char', char: '•' } : v === 'number' ? { type: 'number', format: '1.' } : { type: 'none' } })} options={[
          { value: 'none', label: t('No list', 'ไม่เป็นรายการ'), icon: Ban }, { value: 'char', label: t('Bullets', 'สัญลักษณ์หัวข้อย่อย'), icon: List }, { value: 'number', label: t('Numbers', 'ลำดับเลข'), icon: ListOrdered }]} />
        <div className="in-icons">
          <IconButton icon={ListIndentDecrease} label={t('Move out one level', 'ลดระดับ')} disabled={level < 1} onClick={() => applyParagraph({ level: Math.max(0, level - 1) })} />
          <IconButton icon={ListIndentIncrease} label={t('Move in one level', 'เพิ่มระดับ')} disabled={level > 7} onClick={() => applyParagraph({ level: Math.min(8, level + 1) })} />
        </div>
      </div>
      {bullet?.type === 'char' && <Segmented block label={t('Bullet', 'สัญลักษณ์')} value={bullet.char} onChange={char => applyParagraph({ bullet: { type: 'char', char } })} options={chars.map(c => ({ value: c, label: c }))} />}
      {bullet?.type === 'number' && <Segmented block label={t('Number style', 'แบบลำดับเลข')} value={bullet.format} onChange={format => applyParagraph({ bullet: { type: 'number', format } })} options={formats.map(f => ({ value: f, label: f }))} />}
    </>
  );
}

type Fit = TextBody['fit'];
export function SpacingRows({ bodies }: { bodies: WithText[] }) {
  const format = useTextFormat(), style = format?.style ?? {}, para = format?.para ?? {};
  const fit = common(bodies, e => e.text.fit), boxed = bodies.some(e => e.type === 'shape');
  const fits: { value: Fit; label: string; hint: string }[] = [
    { value: 'height', label: t('Grow with the text', 'สูงขึ้นตามข้อความ'), hint: t('The width stays. The box becomes taller as you type.', 'ความกว้างคงเดิม กล่องสูงขึ้นเมื่อพิมพ์เพิ่ม') },
    { value: 'none', label: t('Fixed size', 'ขนาดคงที่'), hint: t('The box keeps its size. Long text runs past its edge.', 'กล่องคงขนาดเดิม ข้อความยาวจะเลยขอบออกไป') },
    { value: 'shrink', label: t('Shrink to fit', 'ย่อให้พอดี'), hint: t('Letters become smaller when the text no longer fits.', 'ตัวอักษรเล็กลงเมื่อข้อความเกินกล่อง') },
    { value: 'stretch', label: t('Stretch to fill', 'ยืดให้เต็ม'), hint: t('Letters are stretched to fill the whole box, like WordArt.', 'ตัวอักษรยืดเต็มกล่องแบบ WordArt') },
  ];
  return (
    <>
      <SliderField label={t('Line spacing', 'ระยะบรรทัด')} min={0.7} max={3} step={0.05} value={para.lineHeight} onChange={lineHeight => applyParagraph({ lineHeight })} />
      <SliderField label={t('Letter spacing', 'ระยะตัวอักษร')} min={-0.1} max={0.6} step={0.005} format={{ scale: 100, unit: '%' }} value={style.letterSpacing} onChange={letterSpacing => applyTextStyle({ letterSpacing })} />
      <Row label={t('Paragraphs', 'ย่อหน้า')}>
        <NumberField label={t('Space before, in points', 'ระยะก่อนย่อหน้า')} prefix={t('Before', 'ก่อน')} min={0} max={400} step={0.5} value={para.spaceBefore === undefined ? undefined : pxToPt(para.spaceBefore)} onChange={v => applyParagraph({ spaceBefore: ptToPx(v) })} />
        <NumberField label={t('Space after, in points', 'ระยะหลังย่อหน้า')} prefix={t('After', 'หลัง')} min={0} max={400} step={0.5} value={para.spaceAfter === undefined ? undefined : pxToPt(para.spaceAfter)} onChange={v => applyParagraph({ spaceAfter: ptToPx(v) })} />
      </Row>
      <Row label={t('Highlight', 'สีเน้น')}><ColorField allowNone label={t('Highlight', 'สีเน้นข้อความ')} value={style.highlight ?? 'transparent'} onChange={c => applyTextStyle({ highlight: c === 'transparent' ? undefined : c })} /></Row>
      <Row label={t('Raised or lowered', 'ยกหรือห้อย')}>
        <Segmented label={t('Raised or lowered', 'ยกหรือห้อย')} value={style.baseline} onChange={baseline => applyTextStyle({ baseline })} options={[
          { value: 'normal', label: t('Normal', 'ปกติ') }, { value: 'super', label: t('Superscript', 'ตัวยก'), icon: Superscript }, { value: 'sub', label: t('Subscript', 'ตัวห้อย'), icon: Subscript }]} />
      </Row>
      <Row label={t('Box', 'กล่อง')}>
        <Select label={t('How the box behaves', 'พฤติกรรมของกล่อง')} value={fit} options={fits.filter(f => !boxed || f.value !== 'height')} onChange={setTextFit} />
      </Row>
      {fit && <p className="ui-hint">{fits.find(f => f.value === fit)?.hint}</p>}
      <SliderField label={t('Inner margin', 'ระยะขอบใน')} min={0} max={80} unit="px" value={common(bodies, e => Math.max(...e.text.padding))} onChange={v => edit(bodies, 'padding', el => { el.text.padding = [v, v, v, v]; })} />
    </>
  );
}
