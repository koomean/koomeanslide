import { ensureFonts, FONTS } from '../fonts';
import type { AssetMeta, Deck, Theme } from '../model/types';
import { DeckError, validateDeck } from '../model/validate';
import { addImageAsset } from '../storage/assets';
import { buildAiDeck, pictureKey } from './build';
import { loadIcons } from './icons';
import { MAX_AI_TEXT, readLoose } from './loose';
import { readAnswer, readPicture, type Issue, type Picture } from './read';
import { styleOf } from './styles';

export type { Issue } from './read';
/** The text holds no slides at all. */
export class NoSlides extends Error { readonly code = 'empty'; }
export interface AiResult { deck: Deck; issues: Issue[] }

/** A deck of this app written out as text, instead of the short form assistants use. */
function native(text: string): Deck | null {
  const { values } = readLoose(text);
  const own = values.find(v => v.format === 'kslide' && Array.isArray(v.slides) && v.slides.some(s => typeof s === 'object' && s !== null && Array.isArray((s as { elements?: unknown }).elements) && 'background' in s && !('layout' in s)));
  if (!own) return null;
  // Pictures travel in the .kslide file, not in its text, so there are none to point at.
  return validateDeck({ ...own, id: undefined, assets: {} });
}

const MOST_PICTURES = 120;
/** A picture cannot use the fonts of the deck. Without a font of its own its words would be set in Times. */
const PLAIN = 'IBM Plex Sans Thai, Noto Sans Thai, Thonburi, Leelawadee UI, Helvetica, Arial, sans-serif';
/** Colours of the style may go by their names in a drawing too. */
const NAMED = /((?:fill|stroke|stop-color|flood-color|color)\s*[=:]\s*["']?\s*)@?(accent[1-6]|text2?|bg2?)\b/gi;
function readySvg(svg: string, colors: Theme['colors']): string {
  const [root = ''] = /<svg\b[^>]*>/i.exec(svg) ?? [];
  return svg.replace(NAMED, (_, before: string, name: string) => before + colors[name.toLowerCase() as keyof Theme['colors']]).replace(/<svg\b/i, `<svg${/\sxmlns\s*=/.test(root) ? '' : ' xmlns="http://www.w3.org/2000/svg"'}${/font-family/.test(root) ? '' : ` font-family="${PLAIN}"`}`);
}
async function keep(p: Picture, colors: Theme['colors']): Promise<AssetMeta | undefined> {
  try {
    const blob = p.svg ? new Blob([readySvg(p.svg, colors)], { type: 'image/svg+xml' }) : await (await fetch(p.data)).blob();
    return await addImageAsset(blob, p.describe);
  } catch (error) { console.warn('A picture in the answer could not be read', error); return undefined; }
}

/** Makes a deck out of an assistant's answer. Throws NoSlides when there are no slides in it. */
export async function deckFromAnswer(text: string): Promise<AiResult> {
  if (text.length > MAX_AI_TEXT) throw new DeckError('too-large');
  let ai;
  try {
    const own = native(text);
    if (own) return { deck: own, issues: [] };
    ai = readAnswer(text);
  } catch (error) { if (error instanceof RangeError) throw new DeckError('damaged'); throw error; }
  if (!ai) throw new NoSlides('no slides in the text');

  const wanted = new Map<string, Picture>();
  for (const s of ai.slides) {
    for (const p of [s.picture, ...s.elements.map(e => readPicture(e.svg ?? e.data ?? e.picture ?? e.src))]) if (p && pictureKey(p) && wanted.size < MOST_PICTURES) wanted.set(pictureKey(p), p);
  }
  const pictures = new Map<string, AssetMeta>(), { colors } = styleOf(ai.look, FONTS.map(f => f.family)).theme;
  for (const [key, p] of wanted) { const meta = await keep(p, colors); if (meta) pictures.set(key, meta); }

  const parts = { icons: await loadIcons(), pictures };
  // Sizes come from measuring the words, so the fonts have to be here first. The first build tells which ones.
  await ensureFonts(buildAiDeck(ai, parts).deck).catch(() => undefined);
  const { deck, issues } = buildAiDeck(ai, parts);
  return { deck: validateDeck(deck), issues };
}
