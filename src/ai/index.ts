import { ensureFonts, FONTS } from '../fonts';
import { walk } from '../model/transform';
import type { AssetMeta, Deck, Theme } from '../model/types';
import { DeckError, validateDeck } from '../model/validate';
import { addImageAsset } from '../storage/assets';
import { buildAiDeck, pictureKey } from './build';
import { loadIcons } from './icons';
import { MAX_AI_TEXT, readLoose } from './loose';
import { findPhotos, looksDrawn, takePhoto, type Photo } from './photos';
import { BEGINS, ENDS, SKILL_BEGINS, SKILL_ENDS } from './prompt';
import { allElements, DEEPEST, partsOf, pictureIn, readAnswer, type AiDeck, type Issue, type Picture, type Raw } from './read';
import { styleOf } from './styles';

export type { Issue } from './read';
export type { Photo } from './photos';
/** The text holds no slides at all. `instructions`: it is what the assistant should get, not what it answered. */
export class NoSlides extends Error {
  readonly code: 'empty' | 'instructions';
  constructor(code: NoSlides['code'] = 'empty') { super('no slides in the text'); this.code = code; }
}

export interface AiOptions {
  /** a style that replaces the one in the answer */
  style?: string;
  /** false leaves out everything that would have to be looked for in the picture library */
  photos?: boolean;
  /** the photos somebody chose, by the key of what they are for; null for none */
  picked?: Readonly<Record<string, Photo | null>>;
  onPhotos?(done: number, all: number): void;
}
/** A place for a photo, and the one that is there now. */
export interface PhotoPlace { key: string; words: string; slide: number; photo?: Photo }
export interface AiResult { deck: Deck; issues: Issue[]; places: PhotoPlace[] }

/** A deck of this app written out as text, instead of the short form assistants use. */
function native(text: string): Deck | null {
  const { values } = readLoose(text);
  const own = values.find(v => v.format === 'kslide' && Array.isArray(v.slides) && v.slides.some(s => typeof s === 'object' && s !== null && Array.isArray((s as { elements?: unknown }).elements) && 'background' in s && !('layout' in s)));
  if (!own) return null;
  // Pictures travel in the .kslide file, not in its text, so there are none to point at.
  return validateDeck({ ...own, id: undefined, assets: {} });
}

/** Whoever copies a whole chat copies the instructions too, and there are examples in them. */
function withoutInstructions(text: string): string {
  for (const [begins, ends] of [[BEGINS, ENDS], [SKILL_BEGINS, SKILL_ENDS]]) {
    const from = text.indexOf(begins), to = from < 0 ? -1 : text.indexOf(ends, from);
    if (from >= 0) text = text.slice(0, from) + (to < 0 ? '' : text.slice(to + ends.length));
  }
  return text;
}

/* --------------------------------------------------------------- pictures */

const MOST_PICTURES = 120;
/** A picture cannot use the fonts of the deck. Without a font of its own its words would be set in Times. */
const PLAIN = 'IBM Plex Sans Thai, Noto Sans Thai, Thonburi, Leelawadee UI, Helvetica, Arial, sans-serif';
/** Colours of the style may go by their names in a drawing too. */
const NAMED = /((?:fill|stroke|stop-color|flood-color|color)\s*[=:]\s*(?:["']\s*)?)@?(accent[1-6]|text2?|bg2?)\b/gi;
function readySvg(svg: string, colors: Theme['colors']): string {
  const from = svg.search(/<svg\b/i), root = svg.slice(from, svg.indexOf('>', from) + 1);
  return svg.replace(NAMED, (_, before: string, name: string) => before + colors[name.toLowerCase() as keyof Theme['colors']]).replace(/<svg\b/i, `<svg${/\sxmlns\s*=/.test(root) ? '' : ' xmlns="http://www.w3.org/2000/svg"'}${/font-family/.test(root) ? '' : ` font-family="${PLAIN}"`}`);
}
async function keep(p: Picture, colors: Theme['colors']): Promise<AssetMeta | undefined> {
  try {
    const blob = p.svg ? new Blob([readySvg(p.svg, colors)], { type: 'image/svg+xml' }) : await (await fetch(p.data)).blob();
    return await addImageAsset(blob, p.describe);
  } catch (error) { console.warn('A picture in the answer could not be read', error); return undefined; }
}

interface Wanted { slide: number; picture: Picture }
/** Every picture of the answer, those of its cards and its own elements included. */
const picturesOf = (ai: AiDeck): Wanted[] => ai.slides.flatMap(s => [s.picture, ...s.items.map(i => i.picture), ...allElements(s.elements).map(pictureIn)].flatMap(picture => (picture ? [{ slide: s.n, picture }] : [])));
const isPhoto = (p: Picture): boolean => !p.svg && !p.data;
/** Words the library may understand. A description in another language is meant for people. */
const askable = (p: Picture): string => p.search || (/^[\x20-\x7e\u2010-\u201f]+$/.test(p.describe) ? p.describe : '');

/** Takes out the pictures that somebody does not want, so nothing waits for them. */
function dropPictures(ai: AiDeck, gone: (p: Picture) => boolean): void {
  const kept = (elements: Raw[], depth = 0): Raw[] => elements.filter(e => { const p = pictureIn(e); return !p || !gone(p); }).map(e => {
    const parts = partsOf(e), { elements: _, children: __, ...rest } = e;
    return parts.length ? { ...rest, elements: depth < DEEPEST ? kept(parts, depth + 1) : [] } : e;
  });
  for (const s of ai.slides) {
    if (s.picture && gone(s.picture)) s.picture = null;
    s.items = s.items.map(i => (i.picture && gone(i.picture) ? { ...i, picture: null } : i));
    s.elements = kept(s.elements);
  }
}

/** Nobody waits longer than this for photos. What did not come by then can be looked for again. */
const PATIENCE = 30_000;
/** Finds a photo for each place that wants one and stores it. Fills `pictures` as they come. */
async function addPhotos(places: Map<string, PhotoPlace & { ask: string }>, picked: NonNullable<AiOptions['picked']>, pictures: Map<string, AssetMeta>, onPhotos: AiOptions['onPhotos']): Promise<boolean> {
  const shown = new Set<string>(), list = [...places.values()];
  let done = 0, failed = false, late = false;
  const work = async () => {
    const found = await Promise.all(list.map(async p => {
      if (picked[p.key]) return [picked[p.key]!];
      const photos = p.ask ? await findPhotos(p.ask).catch(error => { console.warn(error); failed = true; return []; }) : [], first = photos.slice(0, 4), drawn = await Promise.all(first.map(looksDrawn));
      return [...first.filter((_, i) => !drawn[i]), ...photos.slice(4), ...first.filter((_, i) => drawn[i])];
    }));
    // The same photo twice looks careless, so the next one in the list is taken.
    const next = (i: number): Photo | undefined => { const photo = found[i].find(p => !shown.has(p.page)); if (photo) shown.add(photo.page); return photo; };
    for (const { key } of list) if (picked[key]) shown.add(picked[key]!.page);
    const first = list.map(({ key }, i) => picked[key] ?? next(i) ?? found[i][0]);
    await Promise.all(list.map(async (place, i) => {
      for (let photo: Photo | undefined = first[i], tries = 0; photo && tries < 3; photo = next(i), tries++) {
        const meta = await takePhoto(photo).catch(error => { console.warn(error); return undefined; });
        if (late) return;
        if (meta) { pictures.set(place.key, meta); place.photo = photo; break; }
        failed = true;
      }
      onPhotos?.(++done, places.size);
    }));
  };
  let timer: ReturnType<typeof setTimeout> | undefined;
  await Promise.race([work(), new Promise<void>(go => { timer = setTimeout(() => { late = true; go(); }, PATIENCE); })]);
  clearTimeout(timer);
  return !failed && !late;
}

/* ------------------------------------------------------------------- deck */

/** Makes a deck out of an assistant's answer. Throws NoSlides when there are no slides in it. */
export async function deckFromAnswer(answer: string, { style, photos = true, picked = {}, onPhotos }: AiOptions = {}): Promise<AiResult> {
  if (answer.length > MAX_AI_TEXT) throw new DeckError('too-large');
  const text = withoutInstructions(answer);
  let ai;
  try {
    const own = native(text);
    if (own) return { deck: own, issues: [], places: [] };
    ai = readAnswer(text);
  } catch (error) { if (error instanceof RangeError) throw new DeckError('damaged'); throw error; }
  if (!ai) throw new NoSlides(text === answer ? 'empty' : 'instructions');
  // Colours and fonts of its own belong to the style the assistant took.
  if (style && styleOf(ai.look, []).id !== style) ai.look = { style };

  const refused = picturesOf(ai).filter(({ picture: p }) => photos && isPhoto(p) && picked[pictureKey(p)] === null).map(({ slide, picture: p }): PhotoPlace => ({ key: pictureKey(p), slide, words: p.search || p.describe }));
  dropPictures(ai, p => isPhoto(p) && (!photos || picked[pictureKey(p)] === null));
  const pictures = new Map<string, AssetMeta>(), { colors } = styleOf(ai.look, FONTS.map(f => f.family)).theme, places = new Map<string, PhotoPlace & { ask: string }>(), wanted = picturesOf(ai).slice(0, MOST_PICTURES);
  for (const { slide, picture: p } of wanted) {
    const key = pictureKey(p);
    if (isPhoto(p)) { if (photos && picked[key] !== null && !places.has(key) && !(p.link && !p.describe)) places.set(key, { key, slide, words: p.search || p.describe, ask: askable(p) }); }
    else if (!pictures.has(key)) { const meta = await keep(p, colors); if (meta) pictures.set(key, meta); }
  }
  const all = !places.size || await addPhotos(places, picked, pictures, onPhotos);

  const parts = { icons: await loadIcons(), pictures, photos: new Map([...places.values()].flatMap(p => (p.photo ? [[pictures.get(p.key)!.id, p.photo] as const] : []))) };
  try {
    // Sizes come from measuring the words, so the fonts have to be here first. The first build tells which ones.
    await ensureFonts(buildAiDeck(ai, parts).deck).catch(() => undefined);
    const { deck, issues } = buildAiDeck(ai, parts);
    if (!all) issues.push({ slide: 0, code: 'photos-offline' });
    // Some layouts have no room for a photo, and long slides are divided, so the slides tell which photos are there and where.
    const where = new Map<string, number>();
    deck.slides.forEach((slide, i) => walk(slide.elements, el => { if (el.type === 'image' && !where.has(el.assetId)) where.set(el.assetId, i + 1); }));
    const shown = [...places.values()].flatMap(({ ask: _, ...place }): PhotoPlace[] => { const at = place.photo && where.get(pictures.get(place.key)!.id); return place.photo && !at ? [] : [{ ...place, slide: at ?? place.slide }]; });
    return { deck: validateDeck(deck), issues, places: [...shown, ...refused].sort((a, b) => a.slide - b.slide) };
  } catch (error) { if (error instanceof RangeError) throw new DeckError('too-large'); throw error; }
}

export const hasSlides = (text: string): boolean => /["'\u201c\u201d](?:slides|layout)["'\u201c\u201d]\s*:/.test(text);
/** Whether a text goes on with an answer instead of being one: long decks come in parts, and only the first has a head. */
export const goesOn = (text: string): boolean => hasSlides(text) && !/["'\u201c\u201d]format["'\u201c\u201d]\s*:/.test(text);
