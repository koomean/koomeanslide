import type { AssetMeta } from '../model/types';
import { addImageAsset } from '../storage/assets';

/*
 * Finds photos for the words an assistant wrote. Wikimedia Commons asks for no key, answers pages of other sites, and
 * everything in it may be shown to an audience as long as its maker is named.
 */

export interface Photo {
  title: string;
  /** who made it */
  by: string;
  licence: string;
  /** the page that tells all about it */
  page: string;
  /** the picture, 1280 px wide */
  url: string;
  /** a small one to choose by */
  small: string;
}

/** Words that describe the photo instead of what is on it. The library would look for them as well and find nothing. */
const NOISE = new Set(('a an the of in on at with and or by for from to into over under near as is are its his her their this that showing shows depicting '
  + 'photo photos photograph picture image illustration drawing view aerial closeup close-up close up shot scene background beautiful modern realistic detailed colorful colourful concept representing symbolizing').split(' '));

/** What to look for, first all the words, then fewer of them. */
export function queriesFor(words: string): string[] {
  const all = words.slice(0, 200).replace(/[^\p{L}\p{M}\p{N}' -]+/gu, ' ').split(/\s+/).map(w => w.replace(/^[-']+/, '')).filter(Boolean), telling = all.filter(w => !NOISE.has(w.toLowerCase())), main = telling.length ? telling : all;
  return [...new Set([8, 4, 3, 2].map(n => main.slice(0, n).join(' ')))].filter(Boolean);
}

const ENTITIES: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', nbsp: ' ' };
/** The words of a small piece of HTML, on one line. */
const plain = (html: unknown): string => (typeof html === 'string' ? html : '').slice(0, 3000).replace(/<style\b[^<]*<\/style>/gi, '').replace(/<[^<>]*>/g, ' ')
  .replace(/&(?:#(\d{1,6})|([a-z]{2,6}));/gi, (all, code?: string, name = '') => (code ? String.fromCodePoint(Math.min(0x10ffff, Number(code))) : ENTITIES[name.toLowerCase()] ?? all)).split(/\s+/).filter(Boolean).join(' ');
const short = (text: string, most: number): string => (text.length > most ? `${text.slice(0, most - 1).trimEnd()}…` : text);

/** Nobody expects these on a slide who did not ask for them. */
const UNFIT = /\b(?:nudes?|nudity|naked|topless|sex(?:ual)?|erotic\w*|porn\w*|penis|vulva|vagina|genital\w*|corpses?|autops\w+)\b/i;
/** Papers, maps, drawings, statues and fossils share the words of a topic, and are hardly ever what a slide needs. */
const FLAT = /\b(?:maps?|logos?|charts?|diagrams?|graphs?|flags?|coats? of arms|seals?|icons?|screenshots?|posters?|pages?|scans?|documents?|letters?|books?|newspapers?|stamps?|engravings?|lithographs?|pdf|efta\d+|drawings?|sketch(?:es)?|paintings?|illustrations?|cartoons?|comics?|clip ?art|line art|ai[- ]generated|watercolou?rs?|murals?|reliefs?|statues?|sculptures?|plaques?|coins?|medals?|text|fossils?|paleontolog\w{1,4}|devonian|ordovician|silurian|jurassic|cretaceous)\b/gi;
const CAMERA = /^(?:Make|Model|ExposureTime|FNumber|ISOSpeedRatings)$/;

interface Raw { index?: number; title?: string; imageinfo?: { url?: string; thumburl?: string; width?: number; height?: number; mime?: string; descriptionurl?: string; commonmetadata?: { name?: unknown }[]; extmetadata?: Record<string, { value?: unknown } | undefined> }[] }
const HOSTS = /^https:\/\/(?:upload|thumb)\.wikimedia\.org\//;

/** `rank`: the lower the better. The library knows which words match, but not whether it is a photo and a good one. */
function photoOf({ index = 20, title = '', imageinfo: [i] = [] }: Raw, words: string): { photo: Photo; rank: number } | null {
  if (!i?.thumburl || !HOSTS.test(i.thumburl) || !/^image\/(?:jpeg|png|webp)$/.test(i.mime ?? '') || !i.descriptionurl?.startsWith('https://commons.wikimedia.org/')) return null;
  const shape = (i.width ?? 1) / (i.height ?? 1), name = title.replace(/^File:/, '').replace(/\.\w{3,4}$/, '').replaceAll('_', ' '), told = `${name} ${plain(i.extmetadata?.ObjectName?.value)}`;
  if (shape > 3 || shape < 0.4 || (UNFIT.test(told) && !UNFIT.test(words))) return null;
  const about = `${told} ${plain(i.extmetadata?.Categories?.value)}`, flat = [...about.matchAll(FLAT)].some(([word]) => !words.toLowerCase().includes(word.toLowerCase().replace(/s$/, '')));
  // What a picture shows is in its name. The other words the library looks through may only name the place or the day.
  const said = told.toLowerCase(), asked = queriesFor(words)[0]?.toLowerCase().split(' ') ?? [], missing = asked.filter(w => !said.includes(w.length > 4 ? w.replace(/(?:es|s)$/, '') : w)).length / (asked.length || 1);
  const rank = index + 6 * missing + (flat ? 14 : 0) + (i.commonmetadata?.some(m => typeof m.name === 'string' && CAMERA.test(m.name)) ? 0 : 6) - (/quality|featured|valued/i.test(plain(i.extmetadata?.Assessments?.value)) ? 5 : 0) + (shape < 0.8 ? 2 : 0);
  return { rank, photo: {
    title: short(name, 90), by: short(plain(i.extmetadata?.Artist?.value), 70), licence: short(plain(i.extmetadata?.LicenseShortName?.value), 40),
    page: i.descriptionurl, url: i.thumburl, small: i.thumburl.replace(/\/\d+px-(?=[^/]+$)/, '/330px-'),
  } };
}

/* -------------------------------------------------------------- the library */

/** Runs only a few jobs at a time. The library asks everybody to. */
function turns(free: number): <T>(job: () => Promise<T>) => Promise<T> {
  const waiting: (() => void)[] = [];
  return async job => {
    if (free > 0) free--; else await new Promise<void>(go => waiting.push(go));
    try { return await job(); } finally { const next = waiting.shift(); if (next) next(); else free++; }
  };
}
const inTurn = turns(3), loading = turns(6);

const ASK: RequestInit = { credentials: 'omit', referrerPolicy: 'no-referrer' };
const pause = (ms: number) => new Promise(done => setTimeout(done, ms));
const API = 'https://commons.wikimedia.org/w/api.php?action=query&format=json&formatversion=2&origin=*&generator=search&gsrnamespace=6&gsrlimit=20&prop=imageinfo&iiprop=url%7Csize%7Cmime%7Cextmetadata%7Ccommonmetadata&iiurlwidth=1280&iiextmetadatafilter=Artist%7CLicenseShortName%7CObjectName%7CCategories%7CAssessments&gsrsearch=';

async function ask(query: string): Promise<Raw[]> {
  for (let tries = 0; ; tries++) {
    const answer = await inTurn(() => fetch(API + encodeURIComponent(`filetype:bitmap filew:>1280 ${query}`), { ...ASK, signal: AbortSignal.timeout(9000) }));
    const body = answer.ok ? await answer.json() as { error?: { code?: string }; query?: { pages?: Raw[] } } : { error: { code: String(answer.status) } };
    if (!body.error) return (body.query?.pages ?? []).sort((a, b) => (a.index ?? 0) - (b.index ?? 0));
    // It is busy now and then, and says so and for how long.
    if (tries > 2) throw new Error(`The picture library answered ${body.error.code}`);
    await pause(Math.min(8000, 1000 * Math.max(Number(answer.headers.get('Retry-After')) || 0, 2 ** tries)));
  }
}

const found = new Map<string, Promise<Photo[]>>();
/** Photos for some words, the most fitting ones first. Throws when the library cannot be reached. */
export function findPhotos(words: string): Promise<Photo[]> {
  const key = words.trim().toLowerCase(), known = found.get(key);
  if (known) return known;
  const job = (async () => {
    const all: { photo: Photo; rank: number }[] = [], pages = new Set<string>();
    for (const [i, query] of queriesFor(words).entries()) {
      for (const raw of await ask(query)) {
        const one = photoOf(raw, words);
        if (!one || pages.has(one.photo.page)) continue;
        pages.add(one.photo.page);
        all.push({ ...one, rank: one.rank + 40 * i });
      }
      if (all.length > 3) break;
    }
    return all.sort((a, b) => a.rank - b.rank).map(one => one.photo);
  })();
  found.set(key, job);
  job.catch(() => found.delete(key));
  return job;
}

async function bring(url: string): Promise<Blob> {
  if (!HOSTS.test(url)) throw new Error('not from the picture library');
  const answer = await fetch(url, { ...ASK, signal: AbortSignal.timeout(15_000) });
  if (!answer.ok) throw new Error(`The picture library answered ${answer.status}`);
  return answer.blob();
}
/** A small version to choose by. */
export const smallPhoto = (photo: Photo): Promise<Blob> => loading(() => bring(photo.small));

/** How much of a picture, 0 to 1, is one pale colour without tone, like the paper under a drawing or a page of a book. */
export function paperIn(pixels: Uint8ClampedArray): number {
  const near = new Map<number, number>(), all = pixels.length / 4;
  for (let i = 0; i < pixels.length; i += 4) {
    const [r, g, b] = [pixels[i], pixels[i + 1], pixels[i + 2]];
    if (Math.min(r, g, b) < 140 || Math.max(r, g, b) - Math.min(r, g, b) > 48) continue;
    // Each colour counts for its own step and the ones beside it, so a border between two steps does no harm.
    const step = Math.round((r + g + b) / 3 / 12);
    for (const s of [step - 1, step, step + 1]) near.set(s, (near.get(s) ?? 0) + 1);
  }
  return Math.max(0, ...near.values()) / (all || 1);
}
/** True for drawings and pages that somebody took a photo of. Nothing in their description tells. */
export async function looksDrawn(photo: Photo): Promise<boolean> {
  if (typeof createImageBitmap !== 'function' || typeof document === 'undefined') return false;
  try {
    const bitmap = await createImageBitmap(await smallPhoto(photo)), size = 48, canvas = Object.assign(document.createElement('canvas'), { width: size, height: size }), pen = canvas.getContext('2d', { willReadFrequently: true });
    pen?.drawImage(bitmap, 0, 0, size, size);
    bitmap.close();
    return !!pen && paperIn(pen.getImageData(0, 0, size, size).data) > 0.6;
  } catch { return false; }
}

const taken = new Map<string, Promise<AssetMeta>>();
/** Brings a photo into the deck's own store, so the slides need no connection later. */
export function takePhoto(photo: Photo): Promise<AssetMeta> {
  const known = taken.get(photo.url);
  if (known) return known;
  const job = loading(() => bring(photo.url)).then(blob => addImageAsset(blob, photo.title));
  taken.set(photo.url, job);
  job.catch(() => taken.delete(photo.url));
  return job;
}
