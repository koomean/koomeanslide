import { ImageOff, Search } from 'lucide-react';
import { useEffect, useState } from 'react';
import { Button, Dialog, EmptyState, Spinner, t } from '../ui';
import { findPhotos, smallPhoto, type Photo } from './photos';
import type { PhotoPlace } from './index';

/** A small picture out of the library. It comes by fetch, because pages of this app show no pictures from elsewhere. */
export function Thumb({ photo }: { photo: Photo }) {
  const [src, setSrc] = useState('');
  useEffect(() => {
    let here = true, url = '';
    setSrc('');
    smallPhoto(photo).then(blob => { if (here) setSrc(url = URL.createObjectURL(blob)); }, () => undefined);
    return () => { here = false; if (url) URL.revokeObjectURL(url); };
  }, [photo]);
  return src ? <img src={src} alt="" draggable={false} /> : null;
}

type Finding = { state: 'busy' | 'failed' } | { state: 'found'; photos: Photo[] };

/** Another photo for one place, or none. */
export function PhotoPicker({ place, onPick, onClose }: { place: PhotoPlace; onPick(photo: Photo | null): void; onClose(): void }) {
  const [draft, setDraft] = useState(place.words), [words, setWords] = useState(place.words), [finding, setFinding] = useState<Finding>({ state: 'busy' }), [again, setAgain] = useState(0);
  useEffect(() => {
    let here = true;
    setFinding({ state: 'busy' });
    findPhotos(words).then(photos => { if (here) setFinding({ state: 'found', photos }); }, error => { console.warn(error); if (here) setFinding({ state: 'failed' }); });
    return () => { here = false; };
  }, [words, again]);
  return (
    <Dialog open onClose={onClose} title={t('Photo on slide {n}', 'รูปในสไลด์ที่ {n}', { n: place.slide })} width={760}
      footer={<Button icon={ImageOff} onClick={() => onPick(null)}>{t('No photo here', 'ไม่ใส่รูปตรงนี้')}</Button>}>
      <form className="ai-search" onSubmit={e => { e.preventDefault(); if (draft.trim()) { setWords(draft.trim()); setAgain(n => n + 1); } }}>
        <input className="ui-text" type="search" enterKeyHint="search" maxLength={120} value={draft} onChange={e => setDraft(e.target.value)} aria-label={t('What should be in the photo', 'อยากได้รูปอะไร')} />
        <Button type="submit" icon={Search}>{t('Search', 'ค้นหา')}</Button>
      </form>
      <p className="ai-hint">{t('Short English words find the most, such as “coral reef fish”.', 'คำสั้น ๆ ภาษาอังกฤษจะเจอรูปมากที่สุด เช่น coral reef fish')}</p>
      <div className="ai-found" aria-live="polite">
        {finding.state === 'busy' && <Spinner label={t('Looking for photos', 'กำลังหารูป')} />}
        {finding.state === 'failed' && <EmptyState title={t('The picture library could not be reached', 'เชื่อมต่อคลังภาพไม่ได้')} action={<Button onClick={() => setAgain(n => n + 1)}>{t('Try again', 'ลองอีกครั้ง')}</Button>}>{t('Check the internet connection.', 'ตรวจดูว่าเชื่อมต่ออินเทอร์เน็ตอยู่')}</EmptyState>}
        {finding.state === 'found' && !finding.photos.length && <EmptyState title={t('No photos for these words', 'ไม่พบรูปสำหรับคำนี้')}>{t('Try fewer or other words.', 'ลองใช้คำน้อยลงหรือคำอื่น')}</EmptyState>}
        {finding.state === 'found' && finding.photos.length > 0 && (
          <ul className="ai-photos">
            {finding.photos.slice(0, 24).map(photo => (
              <li key={photo.page}>
                <button type="button" aria-label={photo.title} aria-pressed={photo.page === place.photo?.page} onClick={() => onPick(photo)}><span className="ai-photo"><Thumb photo={photo} /></span></button>
                <a href={photo.page} target="_blank" rel="noopener noreferrer">{[photo.by, photo.licence].filter(Boolean).join(', ') || t('About this photo', 'เกี่ยวกับรูปนี้')}</a>
              </li>
            ))}
          </ul>
        )}
      </div>
    </Dialog>
  );
}
