import { CopyPlus, Trash2, X } from 'lucide-react';
import { Tabs } from 'radix-ui';
import { memo } from 'react';
import type { SlideElement } from '../../model/types';
import { Button, IconButton, Section, t } from '../../ui';
import { deleteSelection, duplicateSelection, ungroupSelection } from '../actions';
import { AnimatePanel } from '../animate';
import { select, setPanel, useEditor } from '../store';
import { AppearanceSection, ArrangeSection, PositionSection } from './ArrangeSection';
import { CombineSection, hasArea } from './CombineSection';
import { hasWords } from './common';
import { AltSection, LinkSection } from './LinkSection';
import { EffectsSection } from './PaintSections';
import { PictureSection } from './PictureSection';
import { selectionName } from './sections';
import { FillAndBorderSection, LineSection, ShapeSection } from './ShapeSection';
import { SlideSection } from './SlideSection';
import { CurveSection, TextEffectsSection } from './TextEffects';
import { TextSection } from './TextSection';
import { useSelected } from './useSelected';
import './inspector.css';

export function Inspector({ onClose }: { onClose?(): void }) {
  const tab = useEditor(s => s.inspector);
  return (
    <Tabs.Root className="ed-inspector" value={tab} onValueChange={v => setPanel({ inspector: v as 'design' | 'animate' })}>
      <div className="ed-inspector-head">
        <Tabs.List className="ed-tabs" aria-label={t('Design and animation', 'ออกแบบและเคลื่อนไหว')}>
          <Tabs.Trigger value="design">{t('Design', 'ออกแบบ')}</Tabs.Trigger>
          <Tabs.Trigger value="animate">{t('Animate', 'แอนิเมชัน')}</Tabs.Trigger>
        </Tabs.List>
        {onClose && <IconButton icon={X} label={t('Close', 'ปิด')} onClick={onClose} />}
      </div>
      <Tabs.Content className="ed-inspector-body" value="design" tabIndex={-1}><Design /></Tabs.Content>
      <Tabs.Content className="ed-inspector-body" value="animate" tabIndex={-1}><AnimatePanel /></Tabs.Content>
    </Tabs.Root>
  );
}

const Design = memo(function Design() {
  const elements = useSelected(), inside = useEditor(s => s.groupId !== null);
  if (!elements.length) return <SlideSection />;
  const same = elements.every(e => e.type === elements[0].type), shapes = same && elements[0].type === 'shape', words = elements.some(hasWords);
  // The heading already names the first section when that is about the same thing.
  const named = same && !inside && elements[0].type !== 'group' && !(elements.length > 1 && elements.some(hasArea));
  return (
    <>
      <div className={`in-head${named ? ' is-named' : ''}`}>
        <h2>{selectionName(elements)}</h2>
        <IconButton icon={CopyPlus} label={t('Duplicate', 'ทำซ้ำ')} onClick={() => duplicateSelection()} />
        <IconButton icon={Trash2} label={t('Delete', 'ลบ')} onClick={deleteSelection} />
      </div>
      <GroupSection elements={elements} />
      <PictureSection elements={elements} />
      <LineSection elements={elements} />
      <CombineSection elements={elements} />
      {shapes && <><ShapeSection elements={elements} /><FillAndBorderSection elements={elements} /></>}
      <TextSection elements={elements} />
      {words && <><TextEffectsSection elements={elements} /><CurveSection elements={elements} /></>}
      {!shapes && <FillAndBorderSection elements={elements} />}
      <EffectsSection elements={elements} />
      <ArrangeSection elements={elements} />
      <PositionSection elements={elements} />
      <AppearanceSection elements={elements} />
      <LinkSection elements={elements} />
      <AltSection elements={elements} />
    </>
  );
});

/** Selects the front-most child, so the group's own parts can be edited one by one. */
export const enterGroup = (group: Extract<SlideElement, { type: 'group' }>): void => { const child = group.children.at(-1); if (child) select([child.id], group.id); };

function GroupSection({ elements }: { elements: SlideElement[] }) {
  const inside = useEditor(s => s.groupId);
  const one = elements.length === 1 && elements[0].type === 'group' ? elements[0] : null;
  if (!one && !inside) return null;
  return (
    <Section title={one ? t('{n} items inside', 'มี {n} ชิ้นข้างใน', { n: one.children.length }) : t('Inside a group', 'อยู่ในกลุ่ม')}>
      <div className="in-buttons">
        {one && <Button onClick={() => enterGroup(one)}>{t('Edit inside', 'แก้ไขข้างใน')}</Button>}
        {one && <Button disabled={one.locked} onClick={ungroupSelection}>{t('Ungroup', 'แยกกลุ่ม')}</Button>}
        {!one && inside && <Button onClick={() => select([inside], null)}>{t('Leave the group', 'ออกจากกลุ่ม')}</Button>}
      </div>
    </Section>
  );
}
