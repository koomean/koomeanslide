/** Files dropped onto the canvas. */
import { t, toast } from '../../ui';
import { IMAGE_MIMES } from '../../model/validate';
import { insertPictures } from './insertPictures';
import { toSlide } from './onScreen';

const isPicture = (f: File) => f.type.startsWith('image/') || (IMAGE_MIMES as readonly string[]).includes(f.type) || /\.(png|jpe?g|webp|gif|svg|avif|heic|heif|bmp|tiff?)$/i.test(f.name);

export function onDragOver(e: React.DragEvent): void {
  if (!e.dataTransfer.types.includes('Files')) return;
  e.preventDefault();
  e.dataTransfer.dropEffect = 'copy';
}

export function onDrop(e: React.DragEvent): void {
  if (!e.dataTransfer.types.includes('Files')) return;
  e.preventDefault();
  const files = [...e.dataTransfer.files], pictures = files.filter(isPicture), at = toSlide(e.nativeEvent);
  if (files.length > pictures.length) {
    toast(t('Only pictures can be dropped on a slide. Open decks from the home page.', 'วางบนสไลด์ได้เฉพาะรูปภาพ เปิดไฟล์งานได้จากหน้าแรก'), { tone: 'error' });
  }
  if (pictures.length) void insertPictures(pictures, at);
}
