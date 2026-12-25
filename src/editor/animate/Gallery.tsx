import { ArrowLeft, Check, Pencil, PenTool, Search, X } from 'lucide-react';
import { useDeferredValue, useMemo, useRef, useState, type ReactNode } from 'react';
import { effectsFor, PATH_PRESETS } from '../../engine';
import type { AnimClass, Id } from '../../model/types';
import { Button, IconButton, Switch, t, tl, type IconType, type Label } from '../../ui';
import { currentSlide, setPanel, setTool, useEditor } from '../store';
import { addEffect, autoPlay, swapEffect } from './commands';
import { EffectDemo, PathDemo } from './Demo';
import { CLASSES, CLASS_ICONS, classColor, className } from './labels';
import { startRecording } from './record';
import { setAutoPreview, useAnimUi } from './ui';

interface Choice { key: string; cls: AnimClass; label: Label; demo(active: boolean): ReactNode; pick?(): void }

const path = (id: string) => PATH_PRESETS.find(p => p.id === id)!;
const ICON = (Icon: IconType) => <span className="an-demo is-icon" aria-hidden><Icon size={22} strokeWidth={1.7} /></span>;

const KEYFRAME_CHOICES: Choice[] = [
  { key: 'blank', cls: 'keyframes', label: { en: 'Start empty', th: 'เริ่มจากว่างเปล่า' }, demo: () => <span className="an-demo is-icon" aria-hidden><svg viewBox="0 0 60 24" width="60" height="24"><path d="M6 12h48" className="an-keyline" /><path d="M6 6l6 6-6 6-6-6zM54 6l6 6-6 6-6-6z" fill="currentColor" /></svg></span> },
  { key: 'hop', cls: 'keyframes', label: { en: 'Hop', th: 'กระโดด' }, demo: active => <EffectDemo cls="keyframes" effect="keyframes" active={active} /> },
];

/** Opens the canvas tool that draws a motion path for the first selected element. */
export function drawPath(mode: 'pen' | 'freehand', replaceAnimId?: Id, target = useEditor.getState().selection[0]): void {
  if (target) setTool({ id: 'motion', elementId: target, mode, ...(replaceAnimId ? { replaceAnimId } : {}) });
}

function choicesFor(cls: AnimClass): Choice[] {
  if (cls === 'path') {
    return [
      { key: 'pen', cls, label: { en: 'Draw with pen', th: 'วาดด้วยปากกา' }, demo: () => ICON(PenTool), pick: () => drawPath('pen') },
      { key: 'freehand', cls, label: { en: 'Draw freehand', th: 'วาดมือเปล่า' }, demo: () => ICON(Pencil), pick: () => drawPath('freehand') },
      ...PATH_PRESETS.map((p): Choice => ({ key: p.id, cls, label: p.label, demo: active => <PathDemo preset={path(p.id)} active={active} /> })),
    ];
  }
  if (cls === 'keyframes') return KEYFRAME_CHOICES;
  return effectsFor(cls).map((e): Choice => ({ key: e.id, cls, label: e.label, demo: active => <EffectDemo cls={cls} effect={e.id} active={active} /> }));
}

function Tile({ choice, picked, onPick }: { choice: Choice; picked: boolean; onPick(): void }) {
  const [active, setActive] = useState(false), timer = useRef(0);
  return (
    <button type="button" className={`an-tile${picked ? ' is-picked' : ''}`} style={{ '--c': classColor(choice.cls) } as React.CSSProperties} aria-pressed={picked}
      onPointerEnter={e => { if (e.pointerType !== 'touch') setActive(true); }} onPointerLeave={() => setActive(false)}
      onFocus={e => { if (e.currentTarget.matches(':focus-visible')) setActive(true); }} onBlur={() => setActive(false)}
      onClick={() => {
        // On touch there is no hover, so the picture plays while the finger's choice is shown on the slide.
        if (!active) { setActive(true); clearTimeout(timer.current); timer.current = window.setTimeout(() => setActive(false), 1800); }
        onPick();
      }}>
      {choice.demo(active)}
      <span className="an-tile-name">{tl(choice.label)}</span>
      {picked && <Check className="an-tile-check" size={13} strokeWidth={2.6} aria-hidden />}
    </button>
  );
}

/**
 * The effects by kind. The first choice adds an animation to every selected element. Choosing again swaps it, so people can try
 * one after the other. With `replace` it swaps the given animations from the start.
 */
export function Gallery({ replace, onClose }: { replace?: Id[]; onClose(): void }) {
  const [cls, setCls] = useState<AnimClass>(() => {
    const a = replace && currentSlide()?.animations.find(x => x.id === replace[0]);
    return a ? a.cls : 'entrance';
  });
  const [query, setQuery] = useState(''), search = useDeferredValue(query.trim().toLowerCase());
  const [made, setMade] = useState<Id[]>(replace ?? []), [last, setLast] = useState('');
  const auto = useAnimUi(s => s.autoPreview), picked = useEditor(s => s.selection.length);
  const groups = useMemo(() => {
    if (!search) return [{ cls, choices: choicesFor(cls) }];
    return CLASSES.map(c => ({ cls: c, choices: choicesFor(c).filter(x => x.label.en.toLowerCase().includes(search) || x.label.th.includes(search)) })).filter(g => g.choices.length);
  }, [cls, search]);

  const choose = (choice: Choice) => {
    if (choice.pick) { choice.pick(); onClose(); return; }
    setLast(`${choice.cls}:${choice.key}`);
    const effect = choice.cls === 'keyframes' && choice.key === 'hop' ? 'keyframes' : choice.key;
    const slide = currentSlide(), live = made.filter(id => slide?.animations.some(a => a.id === id));
    if (live.length) swapEffect(live, choice.cls, effect); else setMade(addEffect(choice.cls, effect));
  };
  return (
    <div className="an-gallery">
      <header className="an-gallery-head">
        <IconButton icon={ArrowLeft} label={t('Back to the list', 'กลับไปที่รายการ')} onClick={onClose} />
        <h3>{replace ? t('Change effect', 'เปลี่ยนเอฟเฟกต์') : picked > 1 ? t('Animate {n} elements', 'ใส่แอนิเมชันให้ {n} วัตถุ', { n: picked }) : t('Add animation', 'เพิ่มแอนิเมชัน')}</h3>
        {made.length > 0 && <Button size="s" variant="primary" onClick={onClose}>{t('Done', 'เสร็จ')}</Button>}
      </header>
      <div className="an-search">
        <Search size={15} aria-hidden />
        <input type="text" value={query} placeholder={t('Search effects', 'ค้นหาเอฟเฟกต์')} aria-label={t('Search effects', 'ค้นหาเอฟเฟกต์')}
          onChange={e => setQuery(e.target.value)} onKeyDown={e => { e.stopPropagation(); if (e.key === 'Escape' && query) setQuery(''); }} />
        {query && <button type="button" aria-label={t('Clear search', 'ล้างคำค้นหา')} onClick={() => setQuery('')}><X size={14} /></button>}
      </div>
      {!search && (
        <div className="an-tabs" role="tablist" aria-label={t('Kind of animation', 'ชนิดของแอนิเมชัน')}>
          {CLASSES.map(c => {
            const Icon = CLASS_ICONS[c];
            return (
              <button key={c} type="button" role="tab" aria-selected={c === cls} style={{ '--c': classColor(c) } as React.CSSProperties} onClick={() => setCls(c)}>
                <Icon size={16} strokeWidth={2} aria-hidden /><span>{c === 'path' ? t('Path', 'เส้นทาง') : className(c)}</span>
              </button>
            );
          })}
        </div>
      )}
      <p className="ui-hint an-gallery-hint">{made.length && !replace ? t('Added. Choose another to swap it.', 'เพิ่มแล้ว เลือกแบบอื่นเพื่อสลับได้') : intro(search ? null : cls)}</p>
      <div className="an-gallery-body">
        {groups.map(g => (
          <section key={g.cls} aria-label={className(g.cls)}>
            {search && <h4 style={{ '--c': classColor(g.cls) } as React.CSSProperties}>{className(g.cls)}</h4>}
            <div className="an-tiles">{g.choices.map(c => <Tile key={`${c.cls}:${c.key}`} choice={c} picked={last === `${c.cls}:${c.key}`} onPick={() => choose(c)} />)}</div>
            {g.cls === 'keyframes' && !search && (
              <div className="an-note">
                <p>{t('Or show it by hand: move the element on the slide and it travels there within 1 second. For the next stop, park the playhead later on the time line and move it again.', 'หรือทำให้ดูเลย: ขยับวัตถุบนสไลด์ แล้ววัตถุจะเคลื่อนไปตรงนั้นภายใน 1 วินาที ถ้าอยากให้ไปต่อ เลื่อนหัวอ่านบนไทม์ไลน์ไปข้างหน้าแล้วขยับอีกครั้ง')}</p>
                <Button size="s" onClick={() => { setPanel({ bottom: 'timeline' }); startRecording(); onClose(); }}>{t('Record movement', 'บันทึกการเคลื่อนไหว')}</Button>
              </div>
            )}
          </section>
        ))}
        {!groups.length && <p className="an-none">{t('No effect matches "{q}".', 'ไม่มีเอฟเฟกต์ที่ตรงกับ "{q}"', { q: query.trim() })}</p>}
      </div>
      <Switch label={t('Play on the slide when chosen', 'เล่นบนสไลด์ทันทีที่เลือก')} checked={auto} onChange={v => { setAutoPreview(v); if (v) autoPlay(made); }} />
    </div>
  );
}
const intro = (cls: AnimClass | null): string => {
  switch (cls) {
    case 'entrance': return t('How the element comes onto the slide.', 'วัตถุเข้ามาในสไลด์อย่างไร');
    case 'emphasis': return t('Draws attention to something already there.', 'ดึงสายตาไปยังสิ่งที่อยู่บนสไลด์แล้ว');
    case 'exit': return t('How the element leaves the slide.', 'วัตถุออกจากสไลด์อย่างไร');
    case 'path': return t('Moves the element along a line.', 'เคลื่อนวัตถุไปตามเส้น');
    case 'keyframes': return t('Set exact values at exact times.', 'กำหนดค่าให้ตรงเวลาที่ต้องการ');
    default: return t('Results from every kind of animation.', 'ผลลัพธ์จากแอนิเมชันทุกชนิด');
  }
};
