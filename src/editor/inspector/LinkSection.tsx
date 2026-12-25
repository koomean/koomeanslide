import { useEffect, useId, useState } from 'react';
import { useShallow } from 'zustand/react/shallow';
import type { ElementBase, SlideElement } from '../../model/types';
import { Row, Section, Select, t } from '../../ui';
import { slideLabel } from '../panels/slideTransfer';
import { mutateElements, useEditor } from '../store';
import { common, isMixed } from './common';
import { normaliseUrl } from './links';
import { edit, idsOf } from './useSelected';

type Link = NonNullable<ElementBase['link']>;
type Kind = 'none' | 'url' | 'slide' | 'next' | 'prev' | 'first' | 'last';
const kindOf = (link: Link | undefined): Kind => (!link ? 'none' : link.type === 'action' ? link.action : link.type);

export function LinkRows({ elements }: { elements: SlideElement[] }) {
  const link = common(elements, e => e.link), mixed = isMixed(elements, e => e.link), ids = idsOf(elements).join();
  // "Web address" is chosen before there is an address to store.
  const [asking, setAsking] = useState(false);
  useEffect(() => setAsking(false), [ids]);
  const set = (next: Link | undefined) => { setAsking(false); edit(elements, 'link', el => { if (next) el.link = next; else delete el.link; }); };
  const kind = asking ? 'url' : mixed ? undefined : kindOf(link);
  const slides = useEditor(useShallow(s => (kind === 'slide' ? s.deck?.slides ?? [] : [])));
  const options: { value: Kind; label: string }[] = [
    { value: 'none', label: t('Nothing', 'ไม่ทำอะไร') }, { value: 'url', label: t('Open a web address', 'เปิดที่อยู่เว็บ') }, { value: 'slide', label: t('Go to a slide', 'ไปที่สไลด์') },
    { value: 'next', label: t('Next slide', 'สไลด์ถัดไป') }, { value: 'prev', label: t('Previous slide', 'สไลด์ก่อนหน้า') }, { value: 'first', label: t('First slide', 'สไลด์แรก') }, { value: 'last', label: t('Last slide', 'สไลด์สุดท้าย') },
  ];
  return (
    <>
      <Row label={t('On click', 'เมื่อคลิก')}>
        <Select label={t('What a click does while presenting', 'สิ่งที่เกิดเมื่อคลิกขณะนำเสนอ')} value={kind} options={options} onChange={v => {
          if (v === 'none') set(undefined);
          else if (v === 'url') { if (link?.type !== 'url') setAsking(true); }
          else if (v === 'slide') { const s = useEditor.getState(), first = s.deck?.slides.find(x => x.id !== s.slideId) ?? s.deck?.slides[0]; if (first) set({ type: 'slide', slideId: first.id }); }
          else set({ type: 'action', action: v });
        }} />
      </Row>
      {kind === 'url' && <UrlField key={ids} value={link?.type === 'url' ? link.url : ''} focus={asking} onCommit={url => set({ type: 'url', url })} />}
      {kind === 'slide' && link?.type === 'slide' && (
        <Row label={t('Slide', 'สไลด์')}>
          <Select label={t('Slide', 'สไลด์')} value={link.slideId} options={slides.map((s, i) => ({ value: s.id, label: `${i + 1}. ${slideLabel(s) || t('Slide without text', 'สไลด์ไม่มีข้อความ')}` }))} onChange={slideId => set({ type: 'slide', slideId })} />
        </Row>
      )}
    </>
  );
}

function UrlField({ value, onCommit, focus }: { value: string; onCommit(url: string): void; focus: boolean }) {
  const [text, setText] = useState(value), [bad, setBad] = useState(false), id = useId();
  useEffect(() => { setText(value); setBad(false); }, [value]);
  const commit = () => {
    if (!text.trim()) { setText(value); setBad(false); return; }
    const url = normaliseUrl(text);
    setBad(!url);
    if (url) { setText(url); if (url !== value) onCommit(url); }
  };
  return (
    <div className="in-stack">
      <input className="ui-text" type="url" inputMode="url" autoCapitalize="none" autoCorrect="off" spellCheck={false} autoFocus={focus} aria-label={t('Web address', 'ที่อยู่เว็บ')} aria-invalid={bad || undefined} aria-describedby={bad ? id : undefined}
        placeholder="example.com" maxLength={2048} value={text} onChange={e => { setText(e.target.value); setBad(false); }} onBlur={commit}
        onKeyDown={e => { e.stopPropagation(); if (e.key === 'Enter') commit(); if (e.key === 'Escape') { setText(value); setBad(false); } }} />
      {bad && <p id={id} className="in-error" role="alert">{t('This isn’t a web or email address. Try something like example.com.', 'ไม่ใช่ที่อยู่เว็บหรืออีเมล ลองพิมพ์แบบ example.com')}</p>}
    </div>
  );
}

export function LinkSection({ elements }: { elements: SlideElement[] }) {
  return <Section title={t('Link', 'ลิงก์')} collapsible defaultOpen={elements.some(e => !!e.link)}><LinkRows elements={elements} /></Section>;
}

/** Words read aloud for people who cannot see the element. */
export function AltSection({ elements }: { elements: SlideElement[] }) {
  if (elements.length !== 1) return null;
  const el = elements[0];
  return <Section title={t('Description', 'คำอธิบาย')} collapsible defaultOpen={el.type === 'image'}><AltField key={el.id} el={el} /></Section>;
}

export function AltField({ el }: { el: SlideElement }) {
  return (
    <div className="in-stack">
      <textarea className="ui-text in-alt" rows={3} maxLength={1000} aria-label={t('Description for screen readers', 'คำอธิบายสำหรับโปรแกรมอ่านหน้าจอ')} value={el.alt ?? ''}
        onKeyDown={e => e.stopPropagation()} onChange={e => { const alt = e.target.value; mutateElements([el.id], d => { if (alt) d.alt = alt; else delete d.alt; }, { key: `alt:${el.id}` }); }} />
      <p className="ui-hint">{t('Read aloud to people who can’t see it. Leave it empty for decoration.', 'อ่านออกเสียงให้ผู้ที่มองไม่เห็นฟัง เว้นว่างไว้หากเป็นแค่ของตกแต่ง')}</p>
    </div>
  );
}
