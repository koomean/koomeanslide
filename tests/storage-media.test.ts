import { readFileSync } from 'node:fs';
import { Window } from 'happy-dom';
import { beforeAll, describe, expect, it, vi } from 'vitest';
import { AssetUrls } from '../src/storage/assets';
import { copyTitle } from '../src/storage/db';
import { AssetError } from '../src/storage/errors';
import { readFont } from '../src/storage/fontfile';
import { sniffImage } from '../src/storage/images';
import { decodeSvg, sanitizeSvg } from '../src/storage/svg';

beforeAll(() => {
  const win = new Window();
  vi.stubGlobal('DOMParser', win.DOMParser);
  vi.stubGlobal('XMLSerializer', win.XMLSerializer);
});

const bytes = (...parts: (string | number[])[]): Uint8Array =>
  new Uint8Array(parts.flatMap(p => (typeof p === 'string' ? [...new TextEncoder().encode(p)] : p)));
const wrap = (inner: string, attrs = 'width="10" height="20"') => `<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" ${attrs}>${inner}</svg>`;

describe('sniffImage', () => {
  it('goes by the bytes', () => {
    expect(sniffImage(bytes([0x89], 'PNG\r\n', [0x1a, 0x0a]))).toBe('image/png');
    expect(sniffImage(bytes([0xff, 0xd8, 0xff, 0xdb]))).toBe('image/jpeg');
    expect(sniffImage(bytes('GIF89a'))).toBe('image/gif');
    expect(sniffImage(bytes('RIFF', [1, 0, 0, 0], 'WEBPVP8 '))).toBe('image/webp');
    expect(sniffImage(bytes([0, 0, 0, 24], 'ftypavif', [0, 0, 0, 0], 'mif1miaf'))).toBe('image/avif');
    expect(sniffImage(bytes([0, 0, 0, 24], 'ftypheic', [0, 0, 0, 0], 'mif1heic'))).toBe('image/heic');
    expect(sniffImage(bytes([0, 0, 0, 24], 'ftypisom', [0, 0, 0, 0], 'mp42'))).toBeUndefined();
  });
  it('finds SVG after a declaration, comments and a DOCTYPE, but not inside HTML', () => {
    expect(sniffImage(bytes('\ufeff <?xml version="1.0"?>\n<!-- a --><!DOCTYPE svg [<!ENTITY a "b">]>\n<svg xmlns="x">'))).toBe('image/svg+xml');
    expect(sniffImage(bytes(`<!--${'x'.repeat(6000)}--><svg >`))).toBe('image/svg+xml');
    for (const text of ['<html><svg></svg></html>', '<svgx>', 'svg', '', '%PDF-1.7', '<script>']) expect(sniffImage(bytes(text)), text).toBeUndefined();
  });
});

describe('sanitizeSvg', () => {
  it('keeps clean pictures byte for byte', () => {
    const source = `<?xml version="1.0"?>\n<!-- made by hand -->\n${wrap('<style>.a{fill:url(#g)}</style><use xlink:href="#a"/><image href="data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAAAAAA6fptVAAAACklEQVR4nGP4DwABAQEAsTj2FAAAAABJRU5ErkJggg=="/>')}\n`;
    expect(sanitizeSvg(source)).toEqual({ text: source, w: 10, h: 20, changed: false });
  });

  it.each([
    ['script', '<script>alert(1)</script>'], ['handler', '<rect onclick="a()"/>'], ['foreignObject', '<foreignObject><p>x</p></foreignObject>'],
    ['external image', '<image href="https://x.test/a.png"/>'], ['external use', '<use xlink:href="other.svg#a"/>'], ['script link', '<a href="javascript:alert(1)"><rect/></a>'],
    ['nested svg data', '<image href="data:image/svg+xml;base64,AA=="/>'], ['animated link', '<a><animate attributeName="href" to="https://x.test"/></a>'],
    ['css url', '<rect style="fill:url(https://x.test/a)"/>'], ['escaped css url', '<rect style="fill:u\\72l(https://x.test/a)"/>'], ['paint server', '<rect fill="url(https://x.test/a#b)"/>'],
    ['css import', '<style>@import "https://x.test/a.css"; .a{fill:red}</style>'], ['sheet url', '<style>.a{fill:url("//x.test/a")}</style>'],
  ])('removes %s', (_name, inner) => {
    const out = sanitizeSvg(wrap(`${inner}<circle r="3"/>`));
    expect(out.changed).toBe(true);
    expect(out.text).not.toMatch(/script|onclick|foreignObject|x\.test|other\.svg|svg\+xml|@import|to="https/i);
    expect(out.text).toContain('circle');
    expect(sanitizeSvg(out.text)).toEqual({ ...out, changed: false });
  });

  it('measures by size, then by viewBox, and writes the size down', () => {
    expect(sanitizeSvg(wrap('', 'width="1in" height="72pt"'))).toMatchObject({ w: 96, h: 96, changed: false });
    const out = sanitizeSvg(wrap('', 'viewBox="0 0 300 150" width="100%"'));
    expect(out).toMatchObject({ w: 300, h: 150, changed: true });
    expect(out.text).toMatch(/width="300"/);
    expect(sanitizeSvg(wrap('', 'viewBox="0 0 4 2" width="100"'))).toMatchObject({ w: 100, h: 50 });
  });

  it('reads files in other encodings and writes them anew in UTF-8', () => {
    const source = `<?xml version="1.0" encoding="windows-874"?>${wrap('<text>\u0e01</text>')}`, raw = Uint8Array.from(source, c => (c === '\u0e01' ? 0xa1 : c.charCodeAt(0)));
    const text = decodeSvg(raw), clean = sanitizeSvg(text);
    expect(clean.changed).toBe(true);
    expect(clean.text).toContain('\u0e01');
    expect(clean.text).not.toContain('windows-874');
    expect(decodeSvg(bytes('<?xml version="1.0" encoding="no-such"?><svg/>'))).toContain('<svg/>');
    // Saved as UTF-8 by programs that name the encoding they use in memory.
    for (const name of ['utf-16', 'UTF-16LE', 'unicode', 'ISO-10646-UCS-2']) expect(decodeSvg(bytes(`<?xml version="1.0" encoding="${name}"?><svg/>`))).toContain('<svg/>');
  });
  it('refuses what is not SVG', () => {
    for (const bad of ['<html/>', '<svg/>', '', wrap('').replace('</svg>', '')]) expect(() => sanitizeSvg(bad), bad).toThrow(AssetError);
  });
});

describe('readFont', () => {
  const file = (name: string) => new Uint8Array(readFileSync(new URL(`../node_modules/@fontsource/${name}`, import.meta.url)));
  it('reads the name table of a WOFF font', () => {
    expect(readFont(file('kanit/files/kanit-thai-700-italic.woff'), 'whatever.woff')).toEqual({ mime: 'font/woff', family: 'Kanit', weight: 700, italic: true });
    expect(readFont(file('prompt/files/prompt-latin-500-normal.woff'), 'x.woff')).toMatchObject({ family: 'Prompt', weight: 500, italic: false });
  });
  it('goes by the file name for WOFF2', () => {
    const woff2 = file('kanit/files/kanit-thai-700-italic.woff2');
    expect(readFont(woff2, 'NotoSansThai-SemiBoldItalic.woff2')).toEqual({ mime: 'font/woff2', family: 'Noto Sans Thai', weight: 600, italic: true });
    expect(readFont(woff2, "bad'name;.woff2").family).toBe('bad name');
    expect(readFont(woff2, 'Bold.woff2').family).toBe('Bold');
  });
  it('refuses other files and survives cut ones', () => {
    expect(() => readFont(bytes('<svg/>'), 'x.ttf')).toThrow(AssetError);
    const cut = file('kanit/files/kanit-thai-700-italic.woff').slice(0, 200);
    try { readFont(cut, 'x.woff'); } catch (e) { expect(e).toBeInstanceOf(AssetError); }
  });
});

describe('AssetUrls', () => {
  it('answers at once, loads behind, and can be used again after dispose', async () => {
    const made = vi.spyOn(URL, 'createObjectURL').mockImplementation(() => `blob:${made.mock.calls.length}`), freed = vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => {});
    const onLoad = vi.fn(), getBlob = vi.fn(async (id: string) => (id === 'gone' ? undefined : new Blob([id])));
    const urls = new AssetUrls({ getBlob, onLoad });
    expect(urls.url('a')).toBeUndefined();
    expect(urls.url('a')).toBeUndefined();
    await urls.preload(['a', 'gone']);
    expect(urls.url('a')).toBe('blob:1');
    expect(onLoad).toHaveBeenCalledTimes(1);
    expect(getBlob).toHaveBeenCalledTimes(2);
    urls.url('gone');
    expect(getBlob).toHaveBeenCalledTimes(2);
    const late = urls.preload(['b']);
    urls.dispose();
    await late;
    expect(freed).toHaveBeenCalledWith('blob:1');
    expect(made).toHaveBeenCalledTimes(1);
    await urls.preload(['b']);
    expect(urls.url('b')).toBe('blob:2');
    vi.restoreAllMocks();
  });
});

it('copyTitle counts up', () => {
  expect(copyTitle('แผน')).toBe('แผน (2)');
  expect(copyTitle('Plan (2)')).toBe('Plan (3)');
  expect(copyTitle('')).toBe('(2)');
});
