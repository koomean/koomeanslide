import { AssetError, StorageFullError } from '../../storage/errors';
import { DeckError } from '../../model/validate';
import { t, toast } from '../../ui';

export const IMAGE_TYPES = 'image/png,image/jpeg,image/webp,image/gif,image/svg+xml,image/avif,image/heic,image/heif,image/bmp,image/tiff,.heic,.heif';
export const FONT_TYPES = '.ttf,.otf,.woff,.woff2,font/ttf,font/otf,font/woff,font/woff2';
export const DECK_TYPES = '.kslide,.pptx,.pdf,application/pdf,application/vnd.openxmlformats-officedocument.presentationml.presentation';

/** Opens the device's file chooser. Call it from a click. Resolves with nothing when it is closed. */
export function pickFiles(accept: string, multiple = false): Promise<File[]> {
  return new Promise(resolve => {
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = accept;
    input.multiple = multiple;
    input.hidden = true;
    const done = (files: File[]) => { input.remove(); resolve(files); };
    input.onchange = () => done([...(input.files ?? [])]);
    input.oncancel = () => done([]);
    document.body.append(input);   // iOS ignores inputs that are not in the page
    input.click();
  });
}

/** Says what went wrong with a file, in words that tell what to do next. */
export function fileProblem(error: unknown, name: string, kind: 'picture' | 'font' = 'picture'): string {
  const named = (en: string, th: string) => t(en, th, { name: name || t('This file', 'ไฟล์นี้') });
  const code = (error as { code?: unknown } | null)?.code;
  if (error instanceof StorageFullError) return t('There is no room left on this device. Delete decks you no longer need, then try again.', 'พื้นที่ในเครื่องเต็ม ลบงานที่ไม่ใช้แล้วลองอีกครั้ง');
  if (error instanceof AssetError) {
    if (code === 'unsupported-type' && kind === 'font') return named('{name} is not a font this browser can use. Choose a TTF, OTF, WOFF or WOFF2 file.', '{name} ไม่ใช่ไฟล์ฟอนต์ที่เบราว์เซอร์นี้ใช้ได้ เลือกไฟล์ TTF, OTF, WOFF หรือ WOFF2');
    if (code === 'unsupported-type') return named('{name} is a type this browser cannot open. Save it as PNG or JPG and try again.', '{name} เป็นชนิดไฟล์ที่เบราว์เซอร์นี้เปิดไม่ได้ บันทึกเป็น PNG หรือ JPG แล้วลองอีกครั้ง');
    if (code === 'too-large') return named('{name} is too large. Make it smaller and try again.', '{name} ใหญ่เกินไป ลดขนาดแล้วลองอีกครั้ง');
    if (code === 'too-complex') return named('{name} has so many parts that it would hold up the browser. Simplify it or save it as PNG, then try again.', '{name} มีชิ้นส่วนมากจนทำให้เบราว์เซอร์ค้างได้ ลดรายละเอียดหรือบันทึกเป็น PNG แล้วลองอีกครั้ง');
    return named('{name} is damaged and cannot be opened.', '{name} เสียหายจึงเปิดไม่ได้');
  }
  if (error instanceof DeckError && code === 'newer-version') return named('{name} was made with a newer version. Reload this page to update, then try again.', '{name} สร้างจากเวอร์ชันที่ใหม่กว่า โหลดหน้านี้ใหม่เพื่ออัปเดตแล้วลองอีกครั้ง');
  if (code === 'encrypted') return named('{name} is locked with a password. Remove the password in the app that made it, then try again.', '{name} ล็อกด้วยรหัสผ่าน เอารหัสออกในแอปที่สร้างไฟล์แล้วลองอีกครั้ง');
  if (code === 'too-large') return named('{name} is too large to open.', '{name} ใหญ่เกินกว่าจะเปิดได้');
  if (code === 'empty') return named('{name} has no slides in it.', '{name} ไม่มีสไลด์');
  return named('{name} could not be opened. It may be damaged or of another type.', 'เปิด {name} ไม่ได้ ไฟล์อาจเสียหายหรือเป็นชนิดอื่น');
}
export const reportFile = (error: unknown, name: string, kind?: 'picture' | 'font'): void => { toast(fileProblem(error, name, kind), { tone: 'error' }); };
