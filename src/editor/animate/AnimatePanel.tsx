import { ClipboardPaste, Paintbrush, Plus } from 'lucide-react';
import { useEffect, useState } from 'react';
import type { Id } from '../../model/types';
import { Button, IconButton, t, usePhone } from '../../ui';
import { select, useEditor } from '../store';
import { AnimSettings } from './AnimSettings';
import { pasteOnto, pickAnims, togglePainter } from './commands';
import { namesOf, useSlide } from './facts';
import { Gallery } from './Gallery';
import { OrderList } from './OrderList';
import { TransitionPanel } from './TransitionPanel';
import { setAnimUi, useAnimUi } from './ui';
import './animate.css';

/** Inspector tab for animations. With nothing selected it is about the slide itself. */
export function AnimatePanel() {
  const slide = useSlide(), selection = useEditor(s => s.selection), picked = useEditor(s => s.selectedAnims.length), painting = useAnimUi(s => s.painting), clip = useAnimUi(s => s.clip);
  const [gallery, setGallery] = useState<{ replace?: Id[] } | null>(null), who = selection.join(), phone = usePhone();
  // The gallery works on the selection it was opened for.
  useEffect(() => setGallery(null), [who]);
  useEffect(() => () => setAnimUi({ painting: false }), []);
  useEffect(() => {
    if (!painting) return;
    const key = (e: KeyboardEvent) => { if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); setAnimUi({ painting: false }); } };
    addEventListener('keydown', key, true);
    return () => removeEventListener('keydown', key, true);
  }, [painting]);
  if (!slide) return null;
  if (gallery && selection.length) return <Gallery replace={gallery.replace} onClose={() => setGallery(null)} />;
  if (!selection.length) {
    return (
      <div className="an-panel">
        {!slide.elements.length ? null : <p className="an-lead ui-hint">{t('Select an element on the slide to animate it.', 'เลือกวัตถุบนสไลด์เพื่อใส่แอนิเมชัน')}</p>}
        <TransitionPanel />
        <OrderList tall />
      </div>
    );
  }
  if (phone && picked && !painting) return <div className="an-panel"><AnimSettings onSwap={replace => setGallery({ replace })} onBack={() => pickAnims([])} /></div>;
  const name = selection.length > 1 ? t('{n} elements', '{n} วัตถุ', { n: selection.length }) : namesOf(slide).get(selection[0]) ?? '';
  const has = slide.animations.some(a => selection.includes(a.target));
  return (
    <div className="an-panel">
      <header className="an-head">
        <button type="button" className="an-head-name" title={t('Show the slide instead', 'กลับไปที่สไลด์')} onClick={() => select([], null)}>{name}</button>
        {clip && !painting && <IconButton icon={ClipboardPaste} label={t('Paste animations', 'วางแอนิเมชัน')} onClick={() => pasteOnto(selection)} />}
        {(has || painting) && <IconButton icon={Paintbrush} active={painting} label={t('Copy animations onto other elements', 'คัดลอกแอนิเมชันไปยังวัตถุอื่น')} onClick={togglePainter} />}
      </header>
      {painting && <div className="an-note is-active"><p>{t('Select the elements that should move the same way.', 'เลือกวัตถุที่ต้องการให้เคลื่อนไหวแบบเดียวกัน')}</p><Button size="s" onClick={togglePainter}>{t('Done', 'เสร็จ')}</Button></div>}
      <div className="an-add"><Button block variant={has ? 'secondary' : 'primary'} icon={Plus} onClick={() => setGallery({})}>{t('Add animation', 'เพิ่มแอนิเมชัน')}</Button></div>
      <OrderList tall={!picked || phone} />
      {picked > 0 && <AnimSettings onSwap={replace => setGallery({ replace })} />}
    </div>
  );
}
