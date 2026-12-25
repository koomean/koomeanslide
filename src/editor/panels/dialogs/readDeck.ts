import type { Deck } from '../../../model/types';
import { putAssetBlobs } from '../../../storage/assets';
import { unpackDeck } from '../../../storage/file';
import { t, toast } from '../../../ui';

/** Reads slides out of a .kslide, PowerPoint or PDF file without making a deck of it. Pictures are stored on the device. */
export async function readDeckFile(file: File, onProgress: (part: number) => void, signal: AbortSignal): Promise<Deck> {
  const head = new Uint8Array(await file.slice(0, 5).arrayBuffer()), pdf = String.fromCharCode(...head) === '%PDF-';
  if (pdf || /\.pdf$/i.test(file.name)) return (await (await import('../../../importers')).importPdf(file, 'editable', onProgress, { signal })).deck;
  if (/\.pptx$/i.test(file.name)) return (await (await import('../../../importers')).importPptx(file, onProgress, { signal })).deck;
  if (!String.fromCharCode(...head).startsWith('PK')) return (await (await import('../../../ai')).deckFromAnswer(await file.text())).deck; // written by an assistant
  const { deck, blobs, leftOut } = await unpackDeck(file);
  if (leftOut.length) toast(t('{n} pictures were left out, because they are damaged or would hold up the browser.', 'ตัดรูปออก {n} รูป เพราะไฟล์เสียหรือซับซ้อนจนทำให้เบราว์เซอร์ค้างได้', { n: leftOut.length }), { tone: 'error' });
  await putAssetBlobs([...blobs].map(([id, blob]) => ({ meta: deck.assets[id], blob })));
  return deck;
}
