import { ImagePlus } from 'lucide-react';
import { useContext, useState } from 'react';
import type { AssetMeta, Paint, SlideElement } from '../../../model/types';
import { makeImage, presetShape } from '../../../model/factory';
import { useAssetUrl } from '../../../render/assets';
import { Button, DeckColors, paintCss, t } from '../../../ui';
import { addElements, placeCentred } from '../../actions';
import { insertPictures } from '../../canvas';
import { useEditor } from '../../store';
import { useDeckPictures } from '../pictures';
import { addPictures } from '../topbar/ToolButtons';
import { GRADIENTS } from './BackgroundPanel';
import { dropAt, useDragOut } from './dragInsert';

/** Natural size, reduced to fit well inside the slide. */
function pictureElement(meta: AssetMeta): SlideElement {
  const size = useEditor.getState().deck!.size, w = meta.w ?? 400, h = meta.h ?? 300;
  const k = Math.min(1, (size.w * 0.7) / w, (size.h * 0.7) / h);
  return makeImage(meta.id, 0, 0, Math.max(1, Math.round(w * k)), Math.max(1, Math.round(h * k)), { name: meta.name || 'Picture' });
}

export function PicturesPanel({ onDone }: { onDone(): void }) {
  const pictures = useDeckPictures(), { theme } = useContext(DeckColors);
  const [over, setOver] = useState(false);
  return (
    <>
      <div className={`ip-drop${over ? ' is-over' : ''}`}
        onDragOver={e => { if (e.dataTransfer.types.includes('Files')) { e.preventDefault(); setOver(true); } }} onDragLeave={() => setOver(false)}
        onDrop={e => { e.preventDefault(); e.stopPropagation(); setOver(false); void insertPictures([...e.dataTransfer.files]).then(ids => { if (ids.length) onDone(); }); }}>
        <Button variant="primary" icon={ImagePlus} onClick={() => { void addPictures().then(onDone); }}>{t('Upload pictures', 'อัปโหลดรูปภาพ')}</Button>
        <p className="ui-hint">{t('Or drop files here or on the slide. You can also paste a copied picture.', 'หรือลากไฟล์มาวางที่นี่หรือบนสไลด์ วางรูปที่คัดลอกไว้ก็ได้')}</p>
      </div>
      {pictures.length > 0 && <section className="ip-group">
        <h3>{t('In this deck', 'ใช้อยู่ในงานนี้')}</h3>
        <div className="pp-grid">{pictures.map(m => <PictureTile key={m.id} meta={m} onDone={onDone} />)}</div>
      </section>}
      <section className="ip-group">
        <h3>{t('Colour tiles', 'แผ่นสี')}</h3>
        <div className="ip-gradients">{GRADIENTS.map((p, i) => <ColorTile key={i} paint={p} css={paintCss(theme, p)} label={t('Colour tile {n}', 'แผ่นสี {n}', { n: i + 1 })} onDone={onDone} />)}</div>
      </section>
    </>
  );
}

function PictureTile({ meta, onDone }: { meta: AssetMeta; onDone(): void }) {
  const url = useAssetUrl(meta.id), drag = useDragOut(at => dropAt(pictureElement(meta), at));
  return (
    <button type="button" className="pp-pic" title={meta.name} aria-label={meta.name || t('Picture', 'รูปภาพ')} {...drag} onClick={() => { addElements([placeCentred(pictureElement(meta))]); onDone(); }}>
      {url && <img src={url} alt="" loading="lazy" draggable={false} />}
    </button>
  );
}

function ColorTile({ paint, css, label, onDone }: { paint: Paint; css: string; label: string; onDone(): void }) {
  const make = () => presetShape('roundRect', 0, 0, 320, 200, { fill: structuredClone(paint) }, { r: 0.08 });
  const drag = useDragOut(at => dropAt(make(), at));
  return <button type="button" aria-label={label} style={{ background: css }} {...drag} onClick={() => { addElements([placeCentred(make())]); onDone(); }} />;
}
