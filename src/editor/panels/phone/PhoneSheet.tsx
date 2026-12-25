import type { SlideElement } from '../../../model/types';
import { ColorPanel, Section, Sheet, t } from '../../../ui';
import { addSlide } from '../../actions';
import { AnimatePanel, TimelinePanel } from '../../animate';
import { applyTextStyle, useTextFormat } from '../../canvas/textCommands';
import { AppearanceSection, ArrangeSection, PositionSection } from '../../inspector/ArrangeSection';
import { CombineRows } from '../../inspector/CombineSection';
import { ofType, withText } from '../../inspector/common';
import { FontList } from '../../inspector/FontPicker';
import { AltSection, LinkRows } from '../../inspector/LinkSection';
import { EffectsSection } from '../../inspector/PaintSections';
import { LookRows, PictureSection } from '../../inspector/PictureSection';
import { FillAndBorderSection, LineSection, ShapeSection } from '../../inspector/ShapeSection';
import { SlideSection } from '../../inspector/SlideSection';
import { CurveSection, TextEffectsSection } from '../../inspector/TextEffects';
import { AlignRow, ListRow, SizeWeightRow, SpacingRows, StretchRow, StyleButtons } from '../../inspector/TextSection';
import { useSelected } from '../../inspector/useSelected';
import { useEditor } from '../../store';
import { InsertContent, insertTabs } from '../insert/InsertPanel';
import { NotesPanel } from '../NotesPanel';
import { LayoutPicker } from '../rail/LayoutPicker';
import { openInsert, openSheet, useUi, type SheetName } from '../uiStore';

const titles = (): Record<SheetName, string> => ({
  font: t('Font', 'ฟอนต์'), text: t('Format', 'รูปแบบข้อความ'), textEffects: t('Text style', 'สไตล์ตัวอักษร'), spacing: t('Spacing', 'ระยะห่าง'), fill: t('Colour', 'สี'), effects: t('Effects', 'เอฟเฟกต์'),
  shape: t('Shape', 'รูปทรง'), picture: t('Picture', 'รูปภาพ'), looks: t('Look', 'โทนภาพ'), line: t('Line', 'เส้น'), arrange: t('Arrange', 'จัดเรียง'), combine: t('Combine shapes', 'รวมรูปทรง'), position: t('Position and size', 'ตำแหน่งและขนาด'),
  link: t('Link', 'ลิงก์'), animate: t('Animate', 'แอนิเมชัน'), timeline: t('Timeline', 'ไทม์ไลน์'), notes: t('Speaker notes', 'โน้ตผู้พูด'), slide: t('Slide', 'สไลด์'), layouts: t('Add a slide', 'เพิ่มสไลด์'),
});

/** These make sense without a selection. The others close when nothing is selected any more. */
const FREE: SheetName[] = ['animate', 'timeline', 'notes', 'slide', 'layouts'];
export const sheetFits = (sheet: SheetName, elements: SlideElement[]): boolean => FREE.includes(sheet) || (elements.length > 0 && fits(sheet, elements));

function fits(sheet: SheetName, elements: SlideElement[]): boolean {
  switch (sheet) {
    case 'font': case 'text': case 'textEffects': case 'spacing': return withText(elements).length > 0;
    case 'shape': return ofType(elements, 'shape').length === elements.length;
    case 'picture': case 'looks': return ofType(elements, 'image').length === elements.length;
    case 'line': return ofType(elements, 'line').length === elements.length;
    case 'fill': return ofType(elements, 'shape', 'text', 'image').length > 0;
    case 'combine': return elements.length > 1;
    default: return true;
  }
}

export function PhoneSheet() {
  const sheet = useUi(s => s.sheet), insert = useEditor(s => s.insertPanel), elements = useSelected();
  if (insert) {
    return <Sheet open onClose={() => openInsert(null)} title={insertTabs().find(x => x.id === insert)?.label ?? ''}><InsertContent key={insert} panel={insert} onDone={() => openInsert(null)} /></Sheet>;
  }
  if (!sheet || !sheetFits(sheet, elements)) return null;
  return <Sheet key={sheet} open onClose={() => openSheet(null)} title={titles()[sheet]}><div className={`ph-content is-${sheet}`}><Content sheet={sheet} elements={elements} /></div></Sheet>;
}

function Content({ sheet, elements }: { sheet: SheetName; elements: SlideElement[] }) {
  const format = useTextFormat(), bodies = withText(elements);
  switch (sheet) {
    case 'font': return <FontList value={format?.style.font} />;
    case 'text': return <div className="ui-stack"><SizeWeightRow /><StyleButtons /><AlignRow bodies={bodies} /><StretchRow bodies={bodies} /><ListRow /></div>;
    case 'textEffects': return <><TextEffectsSection elements={elements} /><CurveSection elements={elements} /></>;
    case 'spacing': return <div className="ui-stack"><SpacingRows bodies={bodies} /></div>;
    case 'fill': return <>
      {bodies.length > 0 && <Section title={t('Text colour', 'สีข้อความ')}><ColorPanel value={format?.style.color} onChange={color => applyTextStyle({ color })} /></Section>}
      <FillAndBorderSection elements={elements} />
    </>;
    case 'effects': return <><EffectsSection elements={elements} /><AppearanceSection elements={elements} /></>;
    case 'shape': return <ShapeSection elements={elements} />;
    case 'picture': return <><PictureSection elements={elements} /><AltSection elements={elements} /></>;
    case 'looks': return <div className="ui-stack"><LookRows pictures={ofType(elements, 'image')} /></div>;
    case 'line': return <LineSection elements={elements} />;
    case 'arrange': return <ArrangeSection elements={elements} />;
    case 'combine': return <CombineRows elements={elements} />;
    case 'position': return <PositionSection elements={elements} />;
    case 'link': return <><div className="ui-stack"><LinkRows elements={elements} /></div><AltSection elements={elements} /></>;
    case 'animate': return <AnimatePanel />;
    case 'timeline': return <TimelinePanel />;
    case 'notes': return <NotesPanel autoFocus />;
    case 'slide': return <SlideSection />;
    case 'layouts': return <><p className="ui-hint ph-lead">{t('The new slide comes after the open one.', 'สไลด์ใหม่จะอยู่ต่อจากสไลด์ที่เปิดอยู่')}</p><LayoutPicker width={128} onPick={slide => { addSlide(slide); openSheet(null); }} /></>;
  }
}
