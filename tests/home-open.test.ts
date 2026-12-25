import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { extensionOf, groupNotes, guidance, kindOf, notesAsText, PROBLEM_CODES, problemOf, slideRanges, titleOf } from '../src/home/openText';
import { IMPORT_NOTE_CODES, ImportError, type ImportErrorCode } from '../src/importers/types';
import { DeckError, type DeckErrorCode } from '../src/model/validate';
import { AssetError, StorageFullError, type AssetErrorCode } from '../src/storage/errors';
import { setLang } from '../src/ui/i18n';

const THAI = /[฀-๿]/;
beforeAll(() => {
  vi.stubGlobal('localStorage', { getItem: () => null, setItem: () => {} });
  vi.stubGlobal('document', { documentElement: { lang: '' } });
});
afterEach(() => setLang('en'));

describe('the kind of a file', () => {
  it('follows its ending', async () => {
    const kinds = { 'a.kslide': 'kslide', 'งาน.PPTX': 'pptx', 'b.ppsx': 'pptx', 'c.pdf': 'pdf', 'd.ppt': 'ppt', 'e.key': 'key', 'f.odp': 'odp', 'g.gslides': 'gslides', 'h.heic': 'other' };
    for (const [name, kind] of Object.entries(kinds)) expect(await kindOf(new File(['x'], name))).toBe(kind);
  });
  it('is read from the first bytes when the ending says nothing', async () => {
    expect(await kindOf(new File(['%PDF-1.7\n'], 'download'))).toBe('pdf');
    expect(await kindOf(new File(['PK\u0003\u0004....[Content_Types].xml'], 'download.bin'))).toBe('pptx');
    expect(await kindOf(new File(['PK\u0003\u0004....deck.json'], 'download'))).toBe('kslide');
    expect(await kindOf(new File([new Uint8Array([0xd0, 0xcf, 0x11, 0xe0])], 'slides'))).toBe('ppt');
    expect(await kindOf(new File([], 'empty'))).toBe('other');
  });
  it('leaves a clean title', () => {
    expect(titleOf('รายงาน_กลุ่ม 3.pptx')).toBe('รายงาน กลุ่ม 3');
    expect(titleOf('v1.2 final.pdf')).toBe('v1.2 final');
    expect(extensionOf('no-ending')).toBe('');
  });
});

describe('problems', () => {
  // The unions are spelled out, so a new code fails to compile here until it has words.
  const imports: Record<ImportErrorCode, 1> = { 'not-a-pptx': 1, 'not-a-pdf': 1, encrypted: 1, 'too-large': 1, damaged: 1, empty: 1 };
  const decks: Record<DeckErrorCode, 1> = { 'not-a-deck': 1, 'newer-version': 1, damaged: 1, 'too-large': 1, 'too-deep': 1, unsafe: 1 };
  const assets: Record<AssetErrorCode, 1> = { 'unsupported-type': 1, damaged: 1, 'too-large': 1, 'too-complex': 1 };
  const errors = [
    ...Object.keys(imports).map(c => new ImportError(c as ImportErrorCode)), ...Object.keys(decks).map(c => new DeckError(c as DeckErrorCode)),
    ...Object.keys(assets).map(c => new AssetError(c as AssetErrorCode)), new StorageFullError(),
  ];
  it('have words of their own for every error code', () => {
    const general = problemOf(new Error('x'), 'a.pptx');
    for (const error of errors) {
      expect(PROBLEM_CODES).toContain(error.code);
      const { title, body } = problemOf(error, 'a.pptx');
      expect(title).not.toBe(general.title);
      expect(body).toContain('a.pptx');
      setLang('th');
      expect(problemOf(error, 'a.pptx').title).toMatch(THAI);
      expect(problemOf(error, 'a.pptx').body).toMatch(THAI);
      setLang('en');
    }
  });
  it('survive anything that is thrown', () => {
    for (const thrown of [null, undefined, 'text', { code: 7 }, { code: 'constructor' }]) expect(problemOf(thrown, 'b.pdf').title).toBeTruthy();
  });
  it('keep a file name with replacement signs as it is', () => {
    expect(problemOf(new ImportError('damaged'), "a$&b$'.pptx").body).toContain("a$&b$'.pptx");
  });
  it('explain how to convert files of other apps', () => {
    for (const kind of ['ppt', 'key', 'odp', 'gslides'] as const) expect(guidance(kind, 'x')!.body).toContain('.pptx');
    expect(guidance('pptx', 'x')).toBeNull();
  });
});

describe('import notes', () => {
  it('have words for every code in both languages', () => {
    for (const code of IMPORT_NOTE_CODES) {
      const unknown = groupNotes([{ slide: 1, code: 'something-new' }], 3)[0].lines[0].text, [group] = groupNotes([{ slide: 1, code }], 3);
      expect(group.lines[0].text).not.toBe(unknown);
      setLang('th');
      const [thai] = groupNotes([{ slide: 1, code }], 3);
      expect(thai.title).toMatch(THAI);
      expect(thai.lines[0].text).toMatch(THAI);
      setLang('en');
    }
  });
  it('are gathered by kind, with names once and slides as ranges', () => {
    const groups = groupNotes([
      { slide: 0, code: 'font-replaced', detail: 'Angsana New → Trirong' }, { slide: 2, code: 'chart-drawn' }, { slide: 3, code: 'chart-drawn' }, { slide: 4, code: 'chart-drawn' }, { slide: 4, code: 'chart-drawn' },
      { slide: 1, code: 'font-replaced', detail: 'Angsana New → Trirong' }, { slide: 5, code: 'media' },
    ], 6);
    expect(groups.map(g => g.lines.map(l => l.code))).toEqual([['font-replaced'], ['media'], ['chart-drawn']]);
    expect(groups[0].lines[0].details).toEqual(['Angsana New → Trirong']);
    expect(groups[1].lines[0].where).toBe('Slide 5');
    expect(groups[2].lines[0].where).toBe('Slides 2–4');
    expect(notesAsText('Deck', groups)).toContain('Slides 2–4');
  });
  it('say so when all slides are concerned', () => {
    expect(groupNotes([1, 2, 3].map(slide => ({ slide, code: 'text-link' })), 3)[0].lines[0].where).toBe('All slides');
    expect(groupNotes([{ slide: 1, code: 'text-link' }], 1)[0].lines[0].where).toBe('Slide 1');
  });
  it('shorten long lists of slides', () => {
    expect(slideRanges([3, 1, 2, 7, 9, 10])).toBe('1–3, 7, 9, 10');
    expect(slideRanges([1, 3, 5, 7, 9, 11], 3)).toBe('1, 3, 5 and 3 more');
    expect(slideRanges([])).toBe('');
  });
});
