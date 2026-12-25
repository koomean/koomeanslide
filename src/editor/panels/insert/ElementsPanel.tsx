import { PenTool, Pencil, Search } from 'lucide-react';
import { memo, useDeferredValue, useState } from 'react';
import type { SlideElement } from '../../../model/types';
import { DEFAULT_THEME } from '../../../model/factory';
import { Button, EmptyState, t, tl } from '../../../ui';
import { addElements, placeCentred } from '../../actions';
import { setTool, useEditor } from '../../store';
import { MiniElement } from '../MiniElement';
import { matches, searchShapes } from '../shapeSearch';
import { dropAt, useDragOut } from './dragInsert';
import { LINES, newShape, type LineSample } from './newShapes';
import { ShapeGrid } from './ShapeGrid';

export function SearchField({ value, onChange, label }: { value: string; onChange(v: string): void; label: string }) {
  return (
    <label className="ip-search"><Search size={16} aria-hidden />
      <input type="search" aria-label={label} placeholder={label} value={value} onChange={e => onChange(e.target.value)} onKeyDown={e => e.stopPropagation()} />
    </label>
  );
}

const add = (el: SlideElement, done: () => void) => { addElements([placeCentred(el)]); done(); };

export function ElementsPanel({ onDone }: { onDone(): void }) {
  const [query, setQuery] = useState('');
  const q = useDeferredValue(query);
  const lines = LINES.filter(l => matches(q, l.label.en, l.label.th, l.also)), empty = !lines.length && !searchShapes(q).length;
  return (
    <>
      <SearchField value={query} onChange={setQuery} label={t('Search shapes and lines', 'ค้นหารูปทรงและเส้น')} />
      {empty ? <EmptyState title={t('Nothing matches “{q}”', 'ไม่พบ “{q}”', { q: q.trim() })} action={
        <Button icon={PenTool} onClick={() => { setTool({ id: 'pen' }); onDone(); }}>{t('Draw it with the pen', 'วาดเองด้วยปากกา')}</Button>}>{t('Try another word, in English or Thai.', 'ลองคำอื่น ภาษาไทยหรืออังกฤษก็ได้')}</EmptyState> : <>
        {!q.trim() && <div className="ip-pair">
          <Button icon={PenTool} onClick={() => { setTool({ id: 'pen' }); onDone(); }}>{t('Pen', 'ปากกา')}</Button>
          <Button icon={Pencil} onClick={() => { setTool({ id: 'draw' }); onDone(); }}>{t('Draw', 'วาดอิสระ')}</Button>
        </div>}
        <ShapeGrid query={q} make={newShape} onPick={id => add(newShape(id), onDone)} />
        {lines.length > 0 && <section className="ip-group">
          <h3>{t('Lines and arrows', 'เส้นและลูกศร')}</h3>
          <div className="ip-lines">{lines.map(l => <LineTile key={l.id} sample={l} onDone={onDone} />)}</div>
        </section>}
      </>}
    </>
  );
}

const LineTile = memo(function LineTile({ sample, onDone }: { sample: LineSample; onDone(): void }) {
  const theme = useEditor(s => s.deck?.theme) ?? DEFAULT_THEME;
  const [shown] = useState(() => { const el = sample.build(); return { ...el, stroke: { ...el.stroke, paint: { type: 'solid' as const, color: '#7a879c' }, width: el.stroke.width * 2 } }; });
  const drag = useDragOut(at => dropAt(sample.build(), at));
  return (
    <button type="button" className="ip-line" aria-label={tl(sample.label)} title={tl(sample.label)} {...drag} onClick={() => add(sample.build(), onDone)}>
      <MiniElement el={shown} theme={theme} w={78} h={44} pad={9} />
    </button>
  );
});
