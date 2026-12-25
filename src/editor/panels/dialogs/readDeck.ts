import type { Deck } from '../../../model/types';
import { putAssetBlobs } from '../../../storage/assets';
import { unpackDeck } from '../../../storage/file';

/** Reads slides out of a .kslide, PowerPoint or PDF file without making a deck of it. Pictures are stored on the device. */
export async function readDeckFile(file: File, onProgress: (part: number) => void): Promise<Deck> {
  const head = new Uint8Array(await file.slice(0, 5).arrayBuffer()), pdf = String.fromCharCode(...head) === '%PDF-';
  if (pdf || /\.pdf$/i.test(file.name)) return (await (await import('../../../importers')).importPdf(file, 'editable', onProgress)).deck;
  if (/\.pptx$/i.test(file.name)) return (await (await import('../../../importers')).importPptx(file, onProgress)).deck;
  const { deck, blobs } = await unpackDeck(file);
  await putAssetBlobs([...blobs].map(([id, blob]) => ({ meta: deck.assets[id], blob })));
  return deck;
}
