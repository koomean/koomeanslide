/** Copy and paste of elements between slides, decks and tabs. What comes back from the clipboard is checked like a file. */
import type { AssetMeta, Deck, Id, SlideElement } from '../../model/types';
import { makeDeck, makeSlide } from '../../model/factory';
import { validateDeck, visitImageRefs } from '../../model/validate';
import { getAssetBlob } from '../../storage/assets';
import { t, toast } from '../../ui';
import { copySelection, deleteSelection, pasteElements, type ClipData } from '../actions';
import { gestureOver, selectedElements, useEditor } from '../store';
import { registerAssets } from '../panels/pictures';
import { insertPictures } from './insertPictures';
import { isMac } from './shortcutList';
import { insertParagraphs, plainText } from './text/textClipboard';
import { htmlToParagraphs, textToParagraphs } from './text/paste';
import { addParagraphs } from './text/addText';
import { collapseHistory, lastEntry, openText, textSession } from './text/session';

export const CLIP_TYPE = 'application/x-koomean-slide';
const MARK = 'data-kslide';

export interface Clip extends ClipData {
  assets: AssetMeta[];
  /** slide they were copied from, so a paste elsewhere keeps the position */
  slideId: Id;
  size: { w: number; h: number };
}

/** For menus in browsers that do not let a page read the clipboard. */
let memory: { json: string; text: string } | null = null;
let pasted = { json: '', slideId: '', times: 0 };

const escapeHtml = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

function wordsOf(list: SlideElement[]): string {
  return list.map(el => (el.type === 'group' ? wordsOf(el.children) : (el.type === 'text' || el.type === 'shape') && el.text ? plainText(el.text.paragraphs) : '')).filter(Boolean).join('\n');
}

function clipOf(): Clip | null {
  const data = copySelection(), { deck, slideId } = useEditor.getState();
  if (!data || !deck) return null;
  const holder = wrap(data, deck), used = new Set<Id>();
  visitImageRefs(holder, ref => used.add(ref.assetId));
  return { ...data, slideId, size: deck.size, assets: [...used].map(id => deck.assets[id]).filter(Boolean) };
}

/** A one-slide deck around loose elements, which is what the validator and the asset tools understand. */
const wrap = (data: ClipData, base?: Pick<Deck, 'assets' | 'theme'>): Deck =>
  makeDeck({ slides: [makeSlide({ elements: data.elements, animations: data.animations })], assets: base?.assets ?? {}, ...(base ? { theme: base.theme } : {}) });

export function writeClip(data: DataTransfer): boolean {
  const clip = clipOf();
  if (!clip) return false;
  const json = JSON.stringify(clip), text = wordsOf(clip.elements);
  memory = { json, text };
  pasted = { json, slideId: clip.slideId, times: 0 };
  data.setData(CLIP_TYPE, json);
  data.setData('text/html', `<div ${MARK}="${escapeHtml(json)}">${escapeHtml(text).replace(/[\n\v]/g, '<br>')}</div>`);
  data.setData('text/plain', text);
  return true;
}

/** Returns only what the deck format allows. Everything else in the text is dropped; null when nothing is left. */
export function readClip(json: string): Clip | null {
  let raw: Partial<Clip>;
  try { raw = JSON.parse(json) as Partial<Clip>; } catch { return null; }
  if (!raw || typeof raw !== 'object' || !Array.isArray(raw.elements)) return null;
  const assets = Object.fromEntries((Array.isArray(raw.assets) ? raw.assets : []).filter(a => a && typeof a === 'object' && typeof a.id === 'string').map(a => [a.id, a]));
  try {
    const deck = validateDeck({ ...wrap({ elements: raw.elements, animations: Array.isArray(raw.animations) ? raw.animations : [] }), assets, size: raw.size ?? { w: 1280, h: 720 } });
    const { elements, animations } = deck.slides[0];
    return elements.length ? { elements, animations, assets: Object.values(deck.assets), slideId: typeof raw.slideId === 'string' ? raw.slideId : '', size: deck.size } : null;
  } catch { return null; }
}

/** in place: exactly where it was. Otherwise a repeated paste steps to the side, and a paste on another slide keeps its place. */
export async function pasteClip(json: string, inPlace: boolean): Promise<Id[]> {
  const clip = readClip(json), deckId = useEditor.getState().deck?.id;
  if (!clip) return [];
  const known = useEditor.getState().deck?.assets ?? {}, fresh = clip.assets.filter(a => !known[a.id]);
  const found = await Promise.all(fresh.map(a => getAssetBlob(a.id).catch(() => undefined)));
  await gestureOver();
  const { deck, slideId } = useEditor.getState();
  if (!deck || deck.id !== deckId) return [];
  const same = pasted.json === json && pasted.slideId === slideId, times = inPlace ? 0 : same ? pasted.times + 1 : clip.slideId === slideId ? 1 : 0;
  pasted = { json, slideId, times: inPlace ? 0 : times };
  const off = { x: (deck.size.w - clip.size.w) / 2 + times * 20, y: (deck.size.h - clip.size.h) / 2 + times * 20 };
  for (const el of clip.elements) { el.x += off.x; el.y += off.y; }
  const since = lastEntry();
  registerAssets(fresh.filter((_, i) => found[i]));
  const ids = pasteElements(clip, 0);
  collapseHistory(since, () => true);
  if (found.some(b => !b)) toast(t('A picture could not be copied from another browser. Copy it from there as a file and add it here.', 'คัดลอกรูปจากเบราว์เซอร์อื่นไม่ได้ บันทึกรูปเป็นไฟล์แล้วเพิ่มที่นี่'), { tone: 'error' });
  return ids;
}

function clipIn(html: string): string | null {
  return html.includes(MARK) ? new DOMParser().parseFromString(html, 'text/html').querySelector(`[${MARK}]`)?.getAttribute(MARK) ?? null : null;
}

/** Elements first, then pictures, then text. */
export async function pasteData(data: Pick<DataTransfer, 'getData' | 'files'>, inPlace = false): Promise<boolean> {
  // All of it is read first: the browser takes the clipboard away again once the event is over.
  const html = data.getData('text/html'), json = data.getData(CLIP_TYPE) || (html && clipIn(html)), text = data.getData('text/plain'), files = [...data.files];
  const deckId = useEditor.getState().deck?.id;
  if (json && (await pasteClip(json, inPlace)).length) return true;
  // "Paste without formatting" hands over plain text only; the copy kept in memory knows what it belonged to.
  if (inPlace && !json && (await pasteMemory(text))) return true;
  const pictures = files.filter(f => f.type.startsWith('image/'));
  // Office apps offer a picture of copied text as well; there the text is what people want.
  if (pictures.length && !text.trim()) { await insertPictures(pictures); return true; }
  const paragraphs = html ? htmlToParagraphs(html) : [];
  const list = paragraphs.some(p => p.runs.some(r => r.text.trim())) ? paragraphs : textToParagraphs(text);
  if (!list.some(p => p.runs.some(r => r.text.trim()))) return false;
  await gestureOver();
  if (useEditor.getState().deck?.id !== deckId) return true;
  // With a layout's text box selected, the text is meant for that box.
  const [el, more] = selectedElements(), open = !more && el?.placeholder && el.placeholder !== 'picture' && openText(el.id, { caret: 'all' }) ? textSession() : null;
  if (open) insertParagraphs(open.view, list, false); else addParagraphs(list);
  return true;
}

/** Pastes the last copy of this tab in place, if its words are the ones on the clipboard. */
export const pasteMemory = async (text: string): Promise<boolean> => !!memory && memory.text === text && (await pasteClip(memory.json, true)).length > 0;

/** Takes away what was just copied, once it is certain that it can be pasted again. */
function cutAway(): void {
  if (memory && readClip(memory.json)) deleteSelection();
  else toast(t('These groups lie too deep inside each other to be cut. Ungroup some of them first.', 'กลุ่มนี้ซ้อนกันหลายชั้นเกินไปจึงตัดไม่ได้ ยกเลิกกลุ่มบางชั้นก่อน'), { tone: 'error' });
}

/* ------------------------------------------------------------------ menus */

/** Runs the browser's own copy, so the copy event below writes every format at once. */
export function copyFromMenu(cut = false): void {
  if (document.execCommand(cut ? 'cut' : 'copy')) return;
  const clip = clipOf();
  if (!clip) return;
  memory = { json: JSON.stringify(clip), text: wordsOf(clip.elements) };
  if (cut) cutAway();
}
export const canCut = (): boolean => selectedElements().some(e => !e.locked);

export async function pasteFromMenu(inPlace = false): Promise<void> {
  try {
    const items = await navigator.clipboard.read(), got = new Map<string, string>(), files: File[] = [];
    for (const item of items) {
      for (const type of item.types) {
        const blob = await item.getType(type);
        if (type.startsWith('image/')) files.push(new File([blob], t('Picture', 'รูปภาพ'), { type })); else got.set(type, await blob.text());
      }
    }
    // Some browsers clean the page's own mark out of the HTML; the copy kept in memory still matches its text.
    const own = !clipIn(got.get('text/html') ?? '') && memory && !files.length && (got.get('text/plain') ?? '') === memory.text;
    if (own && memory) { await pasteClip(memory.json, inPlace); return; }
    if (await pasteData({ getData: type => got.get(type) ?? '', files: files as unknown as FileList }, inPlace)) return;
    toast(t('There is nothing here that can be pasted.', 'ไม่มีอะไรที่วางได้'));
  } catch {
    if (memory) await pasteClip(memory.json, inPlace);
    else toast(t('The browser did not allow reading the clipboard. Press {keys} instead.', 'เบราว์เซอร์ไม่อนุญาตให้อ่านคลิปบอร์ด กด {keys} แทน', { keys: isMac ? '⌘V' : 'Ctrl+V' }));
  }
}

/* ------------------------------------------------------- copy and cut keys */

export function onCopy(e: ClipboardEvent, cut: boolean): void {
  if (!e.clipboardData || !writeClip(e.clipboardData)) return;
  e.preventDefault();
  if (cut) cutAway();
}
