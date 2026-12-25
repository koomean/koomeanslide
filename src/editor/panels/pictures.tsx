import { ImagePlus } from 'lucide-react';
import { useSyncExternalStore } from 'react';
import { useShallow } from 'zustand/react/shallow';
import type { AssetMeta, Id, Paint } from '../../model/types';
import { useAssetUrl } from '../../render/assets';
import { addImageAsset } from '../../storage/assets';
import { Button, Dialog, t } from '../../ui';
import { collapseHistory, lastEntry } from '../canvas/text/session';
import { gestureOver, mutate, selectSlide, useEditor } from '../store';
import { IMAGE_TYPES, pickFiles, reportFile } from './files';
import './pictures.css';

/** Lists a picture in the deck so it can be used. The entry stays, because undo may bring the picture back. */
export function registerAssets(metas: AssetMeta[]): void {
  const known = useEditor.getState().deck?.assets ?? {}, fresh = metas.filter(m => !known[m.id]);
  if (fresh.length) mutate(deck => { for (const m of fresh) deck.assets[m.id] = m; });
}

export const pictureFill = (assetId: Id): Paint => ({ type: 'image', assetId, fit: 'cover', opacity: 1 });

/** Pictures this deck holds, newest last. */
export const useDeckPictures = (): AssetMeta[] =>
  useEditor(useShallow(s => (s.deck ? Object.values(s.deck.assets).filter(a => a.kind === 'image') : [])));

export function PictureThumb({ meta, onPick }: { meta: AssetMeta; onPick(): void }) {
  const url = useAssetUrl(meta.id);
  return (
    <button type="button" className="pp-pic" aria-label={meta.name || t('Picture', 'รูปภาพ')} title={meta.name} onClick={onPick}>
      {url && <img src={url} alt="" loading="lazy" draggable={false} />}
    </button>
  );
}

/* --------------------------------------------------------- choose a picture */

interface Ask { title: string; resolve(meta: AssetMeta | null): void }
let ask: Ask | null = null;
const listeners = new Set<() => void>();
const emit = () => listeners.forEach(cb => cb());
const finish = (meta: AssetMeta | null) => { ask?.resolve(meta); ask = null; emit(); };

async function upload(): Promise<AssetMeta | null> {
  const [file] = await pickFiles(IMAGE_TYPES);
  if (!file) return null;
  try { return await addImageAsset(file); } catch (e) { reportFile(e, file.name); return null; }
}

/** Offers the deck's pictures and the device's. */
async function choosePicture(title = t('Choose a picture', 'เลือกรูปภาพ')): Promise<AssetMeta | null> {
  const has = Object.values(useEditor.getState().deck?.assets ?? {}).some(a => a.kind === 'image');
  return has ? new Promise<AssetMeta | null>(resolve => { ask?.resolve(null); ask = { title, resolve }; emit(); }) : upload();
}

/** Lets someone choose a picture and uses it. Its entry in the deck and the use of it are one undo step. */
export async function withPicture(use: (meta: AssetMeta) => void, title?: string): Promise<void> {
  const { deck: before, slideId } = useEditor.getState(), meta = await choosePicture(title);
  if (!meta) return;
  await gestureOver();
  const { deck } = useEditor.getState();
  if (!deck || deck.id !== before?.id) return;
  // `use` works on the open slide, and the picture was chosen for something on this one.
  if (deck.slides.some(s => s.id === slideId)) selectSlide(slideId);
  const since = lastEntry();
  registerAssets([meta]);
  use(meta);
  collapseHistory(since, () => true);
}

/** Mounted once by the editor page. */
export function PictureChooserHost() {
  const current = useSyncExternalStore(cb => { listeners.add(cb); return () => listeners.delete(cb); }, () => ask);
  const pictures = useDeckPictures();
  return (
    <Dialog open={!!current} onClose={() => finish(null)} title={current?.title ?? ''} width={520}
      footer={<Button variant="primary" icon={ImagePlus} onClick={() => { void upload().then(meta => { if (meta) finish(meta); }); }}>{t('Upload a picture', 'อัปโหลดรูปภาพ')}</Button>}>
      <p className="ui-hint">{t('In this deck', 'ใช้อยู่ในงานนี้')}</p>
      <div className="pp-grid">{pictures.map(m => <PictureThumb key={m.id} meta={m} onPick={() => finish(m)} />)}</div>
    </Dialog>
  );
}
