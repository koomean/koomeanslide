import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { AssetMeta, Slide, SlideElement } from '../src/model/types';
import { walk } from '../src/model/transform';

vi.mock('../src/storage/assets', () => ({
  addImageAsset: vi.fn(async (blob: Blob, name: string): Promise<AssetMeta> => {
    const id = [...new Uint8Array(await crypto.subtle.digest('SHA-256', await blob.arrayBuffer()))].map(b => b.toString(16).padStart(2, '0')).join('');
    return { id, kind: 'image', mime: blob.type as AssetMeta['mime'], name, size: blob.size, w: 1280, h: 853 };
  }),
}));

const { findPhotos, paperIn, queriesFor } = await import('../src/ai/photos');
const { deckFromAnswer, goesOn, NoSlides } = await import('../src/ai/index');
const { promptFor } = await import('../src/ai/prompt');
const { skillFiles, skillText } = await import('../src/ai/skill');

const LIBRARY = 'https://commons.wikimedia.org/w/api.php', FILES = 'https://upload.wikimedia.org/wikipedia/commons/thumb/';
interface Made { title: string; index: number; camera?: boolean; about?: string; w?: number; h?: number; mime?: string; host?: string }
const page = ({ title, index, camera = true, about = '', w = 3000, h = 2000, mime = 'image/jpeg', host = FILES }: Made) => ({
  title: `File:${title}.jpg`, index, imageinfo: [{
    width: w, height: h, mime, url: `${host}${title}.jpg`, thumburl: `${host}a/ab/${title}.jpg/1280px-${title}.jpg`, descriptionurl: `https://commons.wikimedia.org/wiki/File:${title}.jpg`,
    commonmetadata: camera ? [{ name: 'Model', value: 'X' }] : [], extmetadata: { Artist: { value: `<a href="x">Maker of ${title}</a>` }, LicenseShortName: { value: 'CC BY-SA 4.0' }, Categories: { value: about } },
  }],
});
/** A library that knows these pictures, by the words asked for. */
let asked: string[] = [], down = false;
let answers: (query: string) => Made[] = () => [];
beforeEach(() => {
  asked = []; down = false;
  answers = q => [1, 2, 3, 4, 5].map(index => ({ title: `${q.replaceAll(' ', '-')}-${index}`, index }));
  vi.stubGlobal('fetch', vi.fn(async (input: string) => {
    if (input.startsWith('data:')) return new Response(new Blob(['drawing'], { type: 'image/png' }));
    if (down) throw new TypeError('offline');
    if (!input.startsWith(LIBRARY)) return new Response(new Blob([input], { type: 'image/jpeg' }));
    const q = new URL(input).searchParams.get('gsrsearch')!.replace(/^filetype:bitmap filew:>1280 /, '');
    asked.push(q);
    return Response.json({ query: { pages: answers(q).map(page) } });
  }));
  vi.spyOn(console, 'warn').mockImplementation(() => undefined);
});

const deckText = (slides: object[], more = {}) => JSON.stringify({ format: 'kslide-ai', title: 'T', style: 'clean', slides, ...more });
const imagesOn = (slide: Slide): SlideElement[] => { const out: SlideElement[] = []; walk(slide.elements, el => { if (el.type === 'image') out.push(el); }); return out; };
let n = 0;
/** Words nobody asked for before, because answers of the library are kept. */
const words = () => `thing${++n} place${n}`;

describe('words for the picture library', () => {
  it('leave out what tells about the photo, and get fewer when there are many', () => {
    expect(queriesFor('A beautiful photo of the honey bee on a flower')).toEqual(['honey bee flower', 'honey bee']);
    expect(queriesFor('photo')).toEqual(['photo']);
    expect(queriesFor(' "; drop table — ')).toEqual(['drop table']);
    expect(queriesFor('')).toEqual([]);
  });

  it('bring photos before drawings, maps and upright pictures', async () => {
    answers = () => [{ title: 'plan', index: 1, camera: false, about: 'Maps of Asia' }, { title: 'dim', index: 2, camera: false }, { title: 'tall', index: 3, w: 1300, h: 2600 }, { title: 'good', index: 4 }];
    expect((await findPhotos(words())).map(p => p.title)).toEqual(['good', 'tall', 'dim', 'plan']);
  });

  it('bring what is named after the words before what only has them in its description', async () => {
    const [a, b] = words().split(' ');
    answers = () => [{ title: 'some-door', index: 1 }, { title: `${a}-of-stone`, index: 3 }, { title: `${b}s-with-${a}`, index: 4 }, { title: `${a}-${b}-fossil`, index: 2 }];
    expect((await findPhotos(`${a} ${b}`)).map(p => p.title)).toEqual([`${b}s-with-${a}`, `${a}-of-stone`, 'some-door', `${a}-${b}-fossil`]);
  });

  it('take nothing from elsewhere, nothing that is no picture and nothing unfit', async () => {
    answers = () => [{ title: 'other', index: 1, host: 'https://example.com/' }, { title: 'film', index: 2, mime: 'video/webm' }, { title: 'strip', index: 3, w: 9000, h: 900 }, { title: 'nude study', index: 4 }, { title: 'good', index: 5 }];
    const [photo, ...rest] = await findPhotos(words());
    expect(rest).toEqual([]);
    expect(photo).toMatchObject({ title: 'good', by: 'Maker of good', licence: 'CC BY-SA 4.0', page: 'https://commons.wikimedia.org/wiki/File:good.jpg', small: `${FILES}a/ab/good.jpg/330px-good.jpg` });
  });

  it('are asked again after the library could not be reached', async () => {
    const w = words();
    down = true;
    await expect(findPhotos(w)).rejects.toThrow();
    down = false;
    expect(await findPhotos(w)).toHaveLength(5);
  });

  it('tell a drawing on paper from a photo by its pixels', () => {
    const picture = (at: (i: number) => [number, number, number]) => new Uint8ClampedArray(Array.from({ length: 400 }, (_, i) => [...at(i), 255]).flat());
    expect(paperIn(picture(i => (i % 9 ? [250, 246, 238] : [20, 20, 20])))).toBeGreaterThan(0.8);
    expect(paperIn(picture(i => [40 + (i % 200), 90 + (i % 90), 160]))).toBeLessThan(0.3);
    expect(paperIn(picture(() => [90, 150, 230]))).toBe(0);
  });
});

describe('photos in slides', () => {
  it('are found, stored, placed and named at the end', async () => {
    const [a, b, c] = [words(), words(), words()];
    const { deck, issues, places } = await deckFromAnswer(deckText([
      { layout: 'cover', title: 'One', picture: { search: a, describe: 'What it shows' } },
      { layout: 'cards', title: 'Two', items: [{ title: 'x', picture: { search: b } }, { title: 'y', image: { query: c } }] },
      { layout: 'end', title: 'Bye' },
    ]));
    expect(places.map(p => [p.slide, p.words])).toEqual([[1, a], [2, b], [2, c]]);
    expect(deck.slides).toHaveLength(4);
    expect(imagesOn(deck.slides[0])[0]).toMatchObject({ alt: 'What it shows' });
    expect(imagesOn(deck.slides[1])).toHaveLength(2);
    expect(Object.keys(deck.assets)).toHaveLength(3);
    expect(issues).toEqual([{ slide: 0, code: 'photos' }]);
    const credits = JSON.stringify(deck.slides[3]);
    for (const { photo } of places) { expect(credits).toContain(photo!.by); expect(credits).toContain(photo!.licence); expect(credits).toContain(photo!.page); }
  });

  it('never repeat while there are others', async () => {
    answers = () => [1, 2, 3].map(index => ({ title: `same${n}-${index}`, index }));
    const { places } = await deckFromAnswer(deckText([1, 2, 3].map(i => ({ layout: 'bullets', title: `S${i}`, items: ['a'], picture: { search: words() } }))));
    expect(new Set(places.map(p => p.photo!.page)).size).toBe(3);
  });

  it('stand beside short lists and quotes, and are left out where there is no room', async () => {
    const { deck, places } = await deckFromAnswer(deckText([
      { layout: 'agenda', title: 'A', items: ['a', 'b', 'c'], picture: { search: words() } },
      { layout: 'quote', text: 'Q', by: 'Somebody', picture: { search: words() } },
      { layout: 'timeline', title: 'C', items: [{ when: '1', title: 'a' }, { when: '2', title: 'b' }], picture: { search: words() } },
    ]));
    expect(deck.slides.slice(0, 3).map(s => imagesOn(s).length)).toEqual([1, 1, 0]);
    expect(places).toHaveLength(2);
    expect(Object.keys(deck.assets)).toHaveLength(2);
  });

  it('are what somebody chose, or none', async () => {
    const [a, b] = [words(), words()], answer = deckText([{ layout: 'bullets', title: 'S1', items: ['a'], picture: { search: a } }, { layout: 'bullets', title: 'S2', items: ['a'], picture: { search: b } }]);
    const { places } = await deckFromAnswer(answer), other = (await findPhotos(a))[3];
    const again = await deckFromAnswer(answer, { picked: { [places[0].key]: other, [places[1].key]: null } });
    expect(again.places.map(p => p.photo?.title)).toEqual([other.title, undefined]);
    expect(again.deck.slides.map(s => imagesOn(s).length)).toEqual([1, 0, 0]);
    // Nothing waits for a picture that nobody wants.
    expect(again.issues.map(i => i.code)).toEqual(['photos']);
  });

  it('are not looked for when the person wants none', async () => {
    const { deck, places, issues } = await deckFromAnswer(deckText([{ layout: 'text', title: 'S', text: 'words', picture: { search: words() } }, { layout: 'picture', title: 'D', picture: { data: 'data:image/png;base64,AAAA', describe: 'own' } }]), { photos: false });
    expect([asked, places, issues]).toEqual([[], [], []]);
    expect(deck.slides.map(s => imagesOn(s).length)).toEqual([0, 1]);
  });

  it('inside groups are found, and left out with the others when nobody wants them', async () => {
    const box = { x: 100, y: 200, w: 300, h: 200 }, group = (key: string, parts: unknown) => ({ layout: 'free', title: key, elements: [{ [key]: parts }] });
    const deck = () => deckText([group('elements', [{ type: 'picture', search: words(), ...box }]), group('children', [{ type: 'picture', search: words(), ...box }]), group('children', { search: words(), ...box }), group('elements', [{ children: [{ search: words(), ...box }] }])]);
    const all = await deckFromAnswer(deck());
    expect(all.places.map(p => p.slide)).toEqual([1, 2, 3, 4]);
    const before = asked.length, none = await deckFromAnswer(deck(), { photos: false });
    expect([asked.length - before, none.places, Object.keys(none.deck.assets)]).toEqual([0, [], []]);
  });
  it('leave a place and say so when the library is out of reach', async () => {
    down = true;
    const { deck, issues, places } = await deckFromAnswer(deckText([{ layout: 'cover', title: 'S', picture: { search: words(), describe: 'A bee' } }, { layout: 'text', title: 'T', text: 'x', picture: { search: words(), describe: 'A cow' } }]));
    expect(deck.slides).toHaveLength(2);
    expect(issues.map(i => i.code)).toContain('photos-offline');
    expect(places.map(p => p.photo)).toEqual([undefined, undefined]);
  });

  it('are looked for by the description only when the library may understand it', async () => {
    const { places, issues } = await deckFromAnswer(deckText([{ layout: 'text', title: 'S', text: 'x', picture: { describe: 'ผึ้งบนดอกไม้' } }, { layout: 'text', title: 'T', text: 'x', picture: { describe: 'A red tractor in a field' } }]));
    expect(asked).toEqual(['red tractor field']);
    expect(places.map(p => !!p.photo)).toEqual([false, true]);
    expect(issues.map(i => i.code)).toEqual(['picture-wanted', 'photos']);
  });

  it('never load from an address an assistant gave', async () => {
    const { issues } = await deckFromAnswer(deckText([{ layout: 'text', title: 'S', text: 'x', picture: 'https://example.com/a.jpg' }, { layout: 'cards', title: 'T', items: [{ title: 'a', picture: { url: '//example.com/b.jpg' } }, { title: 'b' }] }]));
    expect(vi.mocked(fetch).mock.calls.filter(([url]) => String(url).includes('example.com'))).toEqual([]);
    expect(issues.map(i => [i.slide, i.code])).toEqual([[1, 'picture'], [2, 'picture']]);
  });
});

describe('answers and instructions', () => {
  const prompt = promptFor({ topic: 'bees', audience: '', count: 5, language: 'English', style: '', pictures: 'both' });
  it('are told apart when the instructions are pasted, alone or with the answer', async () => {
    await expect(deckFromAnswer(prompt)).rejects.toMatchObject({ code: 'instructions' });
    await expect(deckFromAnswer('hello')).rejects.toBeInstanceOf(NoSlides);
    expect((await deckFromAnswer(`${prompt}\nHere it is:\n${deckText([{ layout: 'text', title: 'Mine', text: 'x' }])}`)).deck.slides.map(s => s.name)).toEqual(['Mine']);
  });
  it('are told apart from the skill too', async () => {
    const [whole, page] = [skillText(), skillFiles()['SKILL.md']], mine = deckText([{ layout: 'text', title: 'Mine', text: 'x' }]);
    await expect(deckFromAnswer(whole)).rejects.toMatchObject({ code: 'instructions' });
    await expect(deckFromAnswer(page)).rejects.toMatchObject({ code: 'instructions' });
    expect((await deckFromAnswer(`${whole}\n${mine}`)).deck.slides.map(s => s.name)).toEqual(['Mine']);
  });
  it('carry the choice of pictures', () => {
    const ask = (pictures: 'both' | 'photos' | 'drawings' | 'none') => /^- Pictures: .*$/m.exec(promptFor({ topic: 'x', audience: '', count: 5, language: 'English', style: '', pictures }))![0];
    expect(new Set((['both', 'photos', 'drawings', 'none'] as const).map(ask)).size).toBe(4);
    expect(ask('none')).toContain('none');
  });
  it('take a style of the page over the one in the answer', async () => {
    const answer = deckText([{ layout: 'text', title: 'S', text: 'x' }], { style: 'midnight' }), bg = async (style?: string) => (await deckFromAnswer(answer, { style })).deck.theme.colors.bg;
    expect(await bg('chalk')).not.toBe(await bg());
    expect(await bg('')).toBe(await bg());
  });
  it('are known to go on with an earlier part', () => {
    expect([goesOn('{ "slides": [{ "layout": "text" }] }'), goesOn(deckText([])), goesOn('no')]).toEqual([true, false, false]);
  });
  it('that would make more slides than a deck may hold are refused', async () => {
    const items = Array.from({ length: 60 }, (_, i) => ({ title: `Point ${i}`, text: 'some words' }));
    await expect(deckFromAnswer(deckText(Array.from({ length: 100 }, (_, i) => ({ layout: 'cards', title: `S${i}`, items }))))).rejects.toMatchObject({ code: 'too-large' });
  });
});
