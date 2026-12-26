import { Window } from 'happy-dom';
import { beforeAll, describe, expect, it, vi } from 'vitest';
import { textToParagraphs } from '../src/editor/canvas/text/paste';
import { cleanText } from '../src/importers/pdf/thai';
import { cssRules, plainCss } from '../src/storage/css';
import { beginDrawing, gotStuck } from '../src/storage/drawing';
import { AssetError } from '../src/storage/errors';
import { readFont } from '../src/storage/fontfile';
import { rasterSize } from '../src/storage/raster';
import { sanitizeSvg } from '../src/storage/svg';

beforeAll(() => {
  const win = new Window();
  vi.stubGlobal('DOMParser', win.DOMParser);
  vi.stubGlobal('XMLSerializer', win.XMLSerializer);
});

const svg = (inner: string, attrs = 'width="400" height="400"') => `<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" ${attrs}>${inner}</svg>`;
const times = (n: number, part: (i: number) => string) => Array.from({ length: n }, (_, i) => part(i)).join('');
const verdict = (source: string): string => { try { return sanitizeSvg(source).changed ? 'changed' : 'kept'; } catch (e) { return e instanceof AssetError ? e.code : String(e); } };
const milliseconds = (work: () => unknown): number => { const start = performance.now(); work(); return performance.now() - start; };

/** Every level refers to the one below it ten times. */
const nested: Record<string, (levels: number) => string> = {
  use: n => svg(`<rect id="a0" width="1" height="1"/>${times(n, i => `<g id="a${i + 1}">${`<use href="#a${i}"/>`.repeat(10)}</g>`)}`),
  'use of a symbol': n => svg(`<symbol id="a0"><rect width="1" height="1"/></symbol>${times(n, i => `<symbol id="a${i + 1}">${`<use xlink:href="#a${i}"/>`.repeat(10)}</symbol>`)}<use href="#a${n}"/>`),
  'use of an id in percent signs': n => svg(`<rect id="a-0" width="1" height="1"/>${times(n, i => `<g id="a-${i + 1}">${`<use href="#a%2D${i}"/>`.repeat(10)}</g>`)}`),
  pattern: n => svg(`<pattern id="a0"><rect width="3" height="3"/></pattern>${times(n, i => `<pattern id="a${i + 1}">${`<rect width="9" height="9" fill="url(#a${i})"/>`.repeat(10)}</pattern>`)}<rect width="9" height="9" fill="url(#a${n})"/>`),
  'pattern in a style sheet': n => svg(`<style>${times(n + 1, i => `.p${i}{fill:url("#a${i}")}`)}</style><pattern id="a0"><rect/></pattern>${times(n, i => `<pattern id="a${i + 1}">${`<rect class="p${i}"/>`.repeat(10)}</pattern>`)}<rect class="p${n}"/>`),
  'pattern behind escapes': n => svg(`<pattern id="a0"><rect/></pattern>${times(n, i => `<pattern id="a${i + 1}">${`<rect style="fill:u\\72l(#a${i})"/>`.repeat(10)}</pattern>`)}<rect style="fill:url(#a${n})"/>`),
  mask: n => svg(`<mask id="a0"><rect/></mask>${times(n, i => `<mask id="a${i + 1}">${`<rect mask="url(#a${i})"/>`.repeat(10)}</mask>`)}<rect mask="url(#a${n})"/>`),
  'clip path': n => svg(`<clipPath id="a0"><rect/></clipPath>${times(n, i => `<clipPath id="a${i + 1}">${`<rect clip-path="url(#a${i})"/>`.repeat(10)}</clipPath>`)}<rect clip-path="url(#a${n})"/>`),
  marker: n => svg(`<marker id="a0"><rect/></marker>${times(n, i => `<marker id="a${i + 1}"><path d="M0 0${'L1 1'.repeat(60)}" marker-mid="url(#a${i})"/></marker>`)}<path d="M0 0${'L1 1'.repeat(60)}" marker-mid="url(#a${n})"/>`),
  'picture in a filter': n => svg(`<rect id="a0"/>${times(n, i => `<filter id="f${i}">${`<feImage href="#a${i}"/>`.repeat(10)}</filter><rect id="a${i + 1}" filter="url(#f${i})"/>`)}`),
};

describe('pictures that would hold up the browser', () => {
  it.each(Object.keys(nested))('are refused: nested %s', kind => {
    expect(verdict(nested[kind](8))).toBe('too-complex');
    expect(verdict(nested[kind](1))).toBe('kept');
  });

  it.each([
    ['masks side by side', svg(`<mask id="m"><rect/></mask>${'<rect mask="url(#m)"/>'.repeat(8000)}`)],
    ['one text of a book', svg(`<text>${'word '.repeat(40_000)}</text>`)],
    ['a sheet that matches everything over and over', svg(`<style>${'* * *{fill:red}'.repeat(15_000)}</style>${'<g/>'.repeat(8000)}`)],
    ['circles of references', svg(times(40, i => `<g id="a${i}">${times(4, j => `<use href="#a${(i + j) % 40}"/>`)}</g>`))],
    ['lines of countless dashes', svg(`<path id="a" d="M0 0L400 400" stroke-dasharray=".00001"/>${'<use href="#a"/>'.repeat(20)}`)],
    ['dashes that a copy brings along', svg(`<path id="a" d="M0 0L400 400"/>${'<use href="#a" stroke-dasharray=".00001"/>'.repeat(20)}`)],
    ['dashes from a sheet', svg(`<style>g{stroke-dasharray:1e-5}</style><g>${'<circle r="200"/>'.repeat(20)}</g>`)],
    ['dashes that come with an animation', svg('<path d="M0 0L400 400"><animate attributeName="stroke-dasharray" values="5;.00001"/></path>'.repeat(20))],
    ['a short line that is called endless', svg('<path pathLength="1e9" d="M0 0L4 4" stroke-dasharray="1"/>'.repeat(20))],
    ['dashes on shapes sized by a style', svg('<rect style="width:9e5px;height:9e5px;stroke-dasharray:.01"/>'.repeat(20))],
    ['dashes on shapes sized in percent', svg('<rect width="100%" height="100%" stroke-dasharray=".0001"/>'.repeat(20), 'viewBox="0 0 800 800"')],
    ['dashes on shapes that an animation stretches', svg('<circle r="1" stroke-dasharray=".001"><set attributeName="r" to="9999"/></circle>'.repeat(20))],
    ['dashes around letters', svg(`<text stroke-dasharray=".001">${'letters '.repeat(200)}</text>`)],
    ['dashes around a part of a text', svg(`<text>one <tspan stroke-dasharray=".001">${'letters '.repeat(200)}</tspan></text>`)],
    ['outlines that an animation elsewhere widens', svg(`<filter id="f"><feMorphology id="m" radius="0"/></filter><set href="#m" attributeName="radius" to="300"/>${'<rect width="400" height="400" filter="url(#f)"/>'.repeat(4)}`)],
    ['outlines that a scale widens', svg(`<filter id="f"><feMorphology radius="2"/></filter><g transform="scale(200)">${'<rect width="2" height="2" filter="url(#f)"/>'.repeat(4)}</g>`)],
    ['outlines behind a view box that means nothing', svg(`<filter id="f" viewBox="0 0 1e9 1e9"><feMorphology radius="200"/></filter>${'<rect viewBox="0 0 1e9 1e9" width="400" height="400" filter="url(#f)"/>'.repeat(4)}`)],
    ['outlines that a computed scale widens', svg(`<filter id="f"><feMorphology radius="2"/></filter><g style="transform:scale(calc(2*100))">${'<rect width="2" height="2" filter="url(#f)"/>'.repeat(4)}</g>`)],
    ['outlines that a matrix widens', svg(`<filter id="f"><feMorphology radius="2"/></filter><g style="transform:matrix3d(1,0,0,0,0,200,0,0,0,0,1,0,0,0,0,1)">${'<rect width="2" height="2" filter="url(#f)"/>'.repeat(4)}</g>`)],
    ['outlines in a small picture beside a large view box', `<svg xmlns="http://www.w3.org/2000/svg" width="10" height="10"><symbol viewBox="0 0 90000 90000"/><filter id="f"><feMorphology radius="4"/></filter>${'<rect width="10" height="10" filter="url(#f)"/>'.repeat(4)}</svg>`],
    ['outlines widened by a style at every level', svg(`<style>g{transform:scale(6)}</style><filter id="f"><feMorphology radius="2"/></filter><g><g><g>${'<rect width="2" height="2" filter="url(#f)"/>'.repeat(4)}</g></g></g>`)],
    ['outlines widened by copies of copies', svg(`<filter id="f"><feMorphology radius="2"/></filter><g id="a" transform="scale(6)">${'<rect width="2" height="2" filter="url(#f)"/>'.repeat(4)}</g><g id="b" transform="scale(6)"><use href="#a"/></g><g transform="scale(6)"><use href="#b"/></g>`)],
    ['outlines widened by filters that show each other', svg(`<filter id="f"><feMorphology radius="2"/></filter><g id="a" transform="scale(6)">${'<rect width="2" height="2" filter="url(#f)"/>'.repeat(4)}</g><filter id="p"><feImage href="#a"/></filter><g id="b" transform="scale(6)"><rect width="9" height="9" filter="url(#p)"/></g><filter id="q"><feImage href="#b"/></filter><g transform="scale(6)"><rect width="9" height="9" filter="url(#q)"/></g>`)],
    ['blurs beside a variable', svg(`<g style="--a:1;filter:${'blur(9px) '.repeat(200)}"/>`.repeat(25))],
    ['wide outlines in a small drawing', svg(`<filter id="f"><feMorphology radius="2"/></filter>${'<rect width="8" height="8" filter="url(#f)"/>'.repeat(4)}`, 'viewBox="0 0 8 8"')],
    ['wide outlines measured by the shape', svg(`<filter id="f" primitiveUnits="objectBoundingBox"><feMorphology radius=".3"/></filter>${'<rect width="8" height="8" filter="url(#f)"/>'.repeat(4)}`)],
    ...['a', '\u00e9', 'x\u00e9', '\u{1f600}', '\\e9 '].map((name): [string, string] => [`blurs in variables that double, named --${name}`, svg(`<style>:root{--${name}0:blur(2px);${times(12, i => `--${name}${i + 1}:var(--${name}${i}) var(--${name}${i});`)}}.b{filter:var(--${name}12)}</style><g class="b"/>`)]),
    ['blurs in variables that double behind a semicolon in brackets', svg(`<style>:root{--a0:blur(2px);${times(12, i => `--a${i + 1}:var(--a${i},[;]) var(--a${i});`)}}.b{filter:var(--none,[;]) var(--a12)}</style><g class="b"/>`)],
    ...['var(--a#,--x:) var(--a#)', 'var(--a#,{;--y:1}) var(--a#)', 'var( --a#) VAR(--a#)'].map((value): [string, string] => [`blurs in variables that double as ${value}`, svg(`<style>:root{--a0:blur(2px);${times(12, i => `--a${i + 1}:${value.replaceAll('#', String(i))};`)}}.b{filter:var(--a12)}</style><g class="b"/>`)]),
    ...['a{x:({})} --x,:root', 'a{x:({})} -->:root'].map((head): [string, string] => [`blurs in variables that double after ${head}`, svg(`<style>${head.replace('>', '&gt;')}{--a0:blur(2px);${times(12, i => `--a${i + 1}:var(--a${i}) var(--a${i});`)}}.b{filter:var(--a12)}</style><g class="b"/>`)]),
    ['blurs in variables that double, used by an attribute', svg(`<style>:root{--a0:blur(2px);${times(12, i => `--a${i + 1}:var(--a${i}) var(--a${i});`)}}</style><g filter="var(--a12)"/>`)],
    ['blurs in the first value of a variable', svg(`<style>@property --a0{syntax:"*";inherits:true;initial-value:blur(2px)}:root{${times(12, i => `--a${i + 1}:var(--a${i}) var(--a${i});`)}}.b{filter:var(--a12)}</style><g class="b"/>`)],
    ['blurs in variables, set by an animation', svg(`<style>:root{--a0:blur(2px);${times(12, i => `--a${i + 1}:var(--a${i}) var(--a${i});`)}}</style><g><set attributeName="filter" to="var(--a12)"/></g>`)],
    ['blurs in variables that grow with every group inside another', svg(`<style>:root{--x:blur(2px)}.a{--y:var(--x) var(--x)}.b{--x:var(--y) var(--y)}.c{filter:var(--x)}</style>${'<g class="a"><g class="b">'.repeat(8)}<path class="c" d="M0 0h9"/>${'</g></g>'.repeat(8)}`)],
    ['blurs in functions of a style sheet', svg(`<style>@function --f0(){result:blur(2px)}${times(12, i => `@function --f${i + 1}(){result:--f${i}() --f${i}()}`)}.b{filter:--f12()}</style><g class="b"/>`)],
    ['blurs in an attribute that a style sheet reads', svg(`<style>.b{filter:${'attr(data-x type(*)) '.repeat(300)}}</style><g class="b" data-x="${'blur(2px) '.repeat(300)}"/>`)],
    ['blurs that parts take over from their group', svg(`<style>.b{filter:${'blur(2px) '.repeat(50)}}.b path{filter:inherit}</style><g class="b">${'<path d="M0 0h9"/>'.repeat(300)}</g>`)],
    ['filters in variables that double', svg(`<style>:root{--a0:url(#f);${times(12, i => `--a${i + 1}:var(--a${i}) var(--a${i});`)}}.b{filter:var(--a12)}</style><filter id="f"><feGaussianBlur stdDeviation="2"/></filter><g class="b"/>`)],
    ['a variable with many filters, used many times', svg(`<style>:root{--a:${'url(#f) '.repeat(50)}}.b{filter:${'var(--a) '.repeat(50)}}</style><filter id="f"><feGaussianBlur stdDeviation="2"/></filter><g class="b"/>`)],
    ['masks in variables that double', svg(`<style>:root{--a0:url(#m);${times(12, i => `--a${i + 1}:var(--a${i}),var(--a${i});`)}}.b{mask:var(--a12)}</style><mask id="m"><rect width="9" height="9"/></mask><g class="b"/>`)],
    ...['\u1680', '\u00a0'].map((mark): [string, string] => [`blurs in variables with ${mark.codePointAt(0)} in their names`, svg(`<style>:root{--${mark}0:blur(2px);${times(12, i => `--${mark}${i + 1}:var(--${mark}${i}) var(--${mark}${i});`)}}.b{filter:var(--${mark}12)}</style><g class="b"/>`)]),
    ['a filter that every part passes on', svg(`<g style="filter:blur(2px) blur(2px)">${'<g filter="\\69nherit">'.repeat(30)}${'</g>'.repeat(30)}</g>`)],
    ['a filter passed on by an animation', svg(`<g filter="blur(2px)"><g><set attributeName="filter" to="inherit"/><path d="M0 0h9"/></g></g>`)],
    ['a filter passed on by a variable that is missing', svg(`<style>g{filter:blur(2px)}g g{filter:var(--none,inherit)}</style><g><g/></g>`)],
    ...['<g fill="url(#p)">#</g>', '<g style="stroke:url(#p)"><g>#</g></g>', '<defs><g id="all">#</g></defs><use href="#all" fill="url(#p)"/>', '<defs><g id="all">#</g></defs><g fill="url(#p)"><use href="#all"/></g>', '<g marker-mid="url(#p)">#</g>'].map((around): [string, string] => [`what a group hands to all its shapes: ${around}`, svg(`<${around.includes('marker') ? 'marker' : 'pattern'} id="p">${times(900, i => `<rect x="${i}"/>`)}</${around.includes('marker') ? 'marker' : 'pattern'}>${around.replace('#</', `${'<path d="M0 0h9v9"/>'.repeat(3000)}</`)}`)]),
    ['everything passed on by a variable that is missing', svg(`<style>g{filter:blur(2px)}g g{all:var(--none,inherit)}</style><g><g/></g>`)],
    ['variables that take from the group around them', svg(`<style>:root{--x:blur(2px)}g{--x:inherit(--x) inherit(--x)}path{filter:var(--x)}</style>${'<g>'.repeat(16)}<path d="M0 0h9"/>${'</g>'.repeat(16)}`)],
    ['a pattern inside the group that uses it, met first by another shape', svg(`<g fill="url(#p)"><pattern id="p">${times(900, i => `<rect x="${i}"/>`)}</pattern>${'<path d="M0 0h9v9"/>'.repeat(3000)}</g><path fill="url(#p)" d="M0 0h9"/>`)],
    ['a pattern met by another shape before the group that uses it', svg(`<path fill="url(#p)" d="M0 0h9"/><g fill="url(#p)"><pattern id="p">${times(900, i => `<rect x="${i}"/>`)}</pattern>${'<path d="M0 0h9v9"/>'.repeat(3000)}</g>`)],
    ['a pattern on every part of a text', svg(`<pattern id="p">${times(900, i => `<rect x="${i}"/>`)}</pattern><text fill="url(#p)">${'<tspan>a</tspan>'.repeat(3000)}</text>`)],
    ['a pattern that costs much at one shape, inside the group that uses it', svg(`<g fill="url(#p)"><pattern id="p"><path d="M0 0${'h1v1'.repeat(3000)}"/></pattern>${'<rect width="9" height="9"/>'.repeat(3400)}</g>`)],
    ['patterns made of each other, in a group that uses one', svg(`<g fill="url(#b)"><pattern id="a">${times(900, i => `<rect x="${i}"/>`)}</pattern><pattern id="b"><rect fill="url(#a)"/></pattern><path fill="url(#a)" d="M0 0h9"/>${'<path d="M0 0h9v9"/>'.repeat(3000)}</g>`)],
    ['a pattern on every link of a text', svg(`<pattern id="p">${times(900, i => `<rect x="${i}"/>`)}</pattern><text fill="url(#p)">${'<a>a</a>'.repeat(3000)}</text>`)],
    ['blurs in variables of rules inside rules', svg(`<style>.b{color:red;g{--a0:blur(2px);${times(12, i => `--a${i + 1}:var(--a${i}) var(--a${i});`)}filter:var(--a12)}}</style><g class="b"><g/></g>`)],
    ['blurs in variables that double', svg(`<style>:root{--a0:blur(2px);${times(12, i => `--a${i + 1}:var(--a${i}) var(--a${i});`)}}.b{filter:var(--a12)}</style><g class="b"/>`)],
    ['filters that look far around', svg(`<filter id="f"><feConvolveMatrix order="60"/><feMorphology radius="200"/></filter>${'<rect width="400" height="400" filter="url(#f)"/>'.repeat(5)}`)],
    ['patterns in the steps of an animation', nested['pattern in a style sheet'](8).replace('.p7{', '@keyframes k{from{').replace(/(from\{fill:url\("#a7"\)\})/, '$1}.p7{animation:k 1s}')],
  ])('are refused: %s', (_name, source) => expect(verdict(source)).toBe('too-complex'));

  it('are refused before they are read when short names in them swell', () => {
    const real = globalThis.DOMParser;
    vi.stubGlobal('DOMParser', class { parseFromString() { throw new Error('read'); } });
    const names = (value: string) => `<!DOCTYPE svg PUBLIC "-//W3C//DTD SVG 1.1//EN" "x" [<!ENTITY ns_svg "http://www.w3.org/2000/svg"><!ENTITY ns_ai "${value}">]>${svg('<text>&ns_ai;</text>')}`;
    try {
      expect(verdict(names('http://ns.adobe.com/AdobeIllustrator/10.0/'))).toBe('Error: read');
      expect(verdict(names('x'.repeat(50_000)))).toBe('damaged');
    } finally { vi.stubGlobal('DOMParser', real); }
  });

  it('are not mixed up with rich drawings', () => {
    const shadow = (i: number) => `<filter id="f${i}"><feFlood flood-opacity="0" result="a"/><feColorMatrix in="SourceAlpha" values="0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 127 0"/><feOffset dy="4"/><feGaussianBlur stdDeviation="2"/><feBlend in2="a"/><feBlend in="SourceGraphic"/></filter>`;
    const drawings = {
      icon: svg('<path stroke="currentColor" d="M5 12h14M12 5l7 7-7 7"/>', 'width="24" height="24" viewBox="0 0 24 24"'),
      figma: svg(`<g clip-path="url(#c)">${times(200, i => `<mask id="m${i}" maskUnits="userSpaceOnUse"><path fill="#fff" d="M0 0h9v9z"/></mask><g mask="url(#m${i})"><g filter="url(#f${i})"><rect width="9" height="9" fill="url(#p)"/></g></g>`)}</g><defs>${times(200, shadow)}<pattern id="p"><use xlink:href="#i" transform="scale(.1)"/></pattern><clipPath id="c"><rect width="9" height="9"/></clipPath><image id="i" href="data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAAAAAA6fptVAAAACklEQVR4nGP4DwABAQEAsTj2FAAAAABJRU5ErkJggg=="/></defs>`),
      illustrator: svg(`<style>.st0{fill:#fff}.st1{opacity:.5;clip-path:url(#s)}</style><defs><rect id="r"/></defs><clipPath id="s"><use xlink:href="#r"/></clipPath>${'<g class="st1"><path class="st0" d="M0 0h1"/><path class="st0" d="M0 0h1"/></g>'.repeat(500)}`),
      inkscape: svg(`<defs><marker id="Arrow" style="overflow:visible"><path d="M0 0L5-5"/></marker><symbol id="tree"><path d="M0 0h1"/><path d="M0 0h1"/></symbol></defs>${'<path style="fill:none;stroke:#000;marker-end:url(#Arrow)" d="M0 0C1 1 2 2 3 3"/><use xlink:href="#tree"/>'.repeat(1000)}`),
      arrows: svg(`<marker id="Arrow"><path d="M0 0L5-5"/></marker>${`<path marker-end="url(#Arrow)" d="M0 0${'l1 1'.repeat(2000)}"/>`.repeat(300)}`),
      map: svg(times(30_000, i => `<path d="M${i} 0l5 3-2 6z"/>`)),
      'dashed roads': svg(`<style>.road{fill:none;stroke-dasharray:4 2}</style>${`<path class="road" d="M12 700${'L640 310'.repeat(20)}"/>`.repeat(1500)}<path d="M0 0L9 9" pathLength="1" stroke-dasharray="1"/>`),
      'shadows with a spread': svg(times(12, i => `<filter id="s${i}"><feMorphology radius="4" operator="dilate" in="SourceAlpha"/><feGaussianBlur stdDeviation="8"/></filter><rect x="${i * 30}" width="200" height="90" filter="url(#s${i})"/>`)),
      'an outline beside many small scales': svg(`<filter id="f"><feMorphology radius="1" operator="dilate"/></filter><g transform="matrix(1.25 0 0 -1.25 0 400)">${'<g transform="scale(1.3)"><path d="M0 0h9"/></g>'.repeat(200)}<path filter="url(#f)" d="M0 0h9v9z"/></g>`),
      'a pattern for a few shapes': svg(`<pattern id="p" width="9" height="9"><circle r="2"/></pattern><g fill="url(#p)">${'<rect width="90" height="90"/>'.repeat(40)}</g>`),
      'one blur in a variable': svg(`<style>:root{--soft:blur(4px);--ink:#123}.a{filter:var(--soft);fill:var(--ink)}</style>${'<path class="a" d="M0 0h9"/>'.repeat(300)}`),
    };
    // Colours in variables, and soft shadows, one of them in a variable too.
    const inks = svg(`<style>:root{--ink:#123;--line:#456;--sun:#fc3;--soft:drop-shadow(0 2px 3px #0004)}.card{filter:drop-shadow(0 1px 2px var(--line))}.top{filter:var(--soft)}${times(40, i => `.c${i}{fill:var(--ink);stroke:var(--sun)}`)}</style>${times(120, i => `<g class="${i % 9 ? 'card' : 'top'}"><rect class="c${i % 40}" width="9" height="9"/><circle r="4"/></g>`)}`);
    expect(verdict(inks), 'variables').toBe('kept');
    for (const [name, source] of Object.entries(drawings)) expect(verdict(source), name).toBe('kept');
  });

  it('are measured in a moment, whatever their style sheets repeat', () => {
    for (const css of [`a{${'-'.repeat(200_000)}}`, `a{x:${'filter:'.repeat(40_000)}}`, `a{${'--a'.repeat(60_000)}}`, `a{--${'\u00a0'.repeat(200_000)}}`, `a{${'filter '.repeat(40_000)}}`, `a{${'--a:('.repeat(40_000)}}`, `a{${' '.repeat(100_000)}--a:${'{}'.repeat(50_000)}}`, `a{filter:${' '.repeat(200_000)}x}`, `a{${'mask'.repeat(50_000)}}`, `a{${'mask-'.repeat(40_000)}}`, `a{${'mask-a '.repeat(30_000)}:x}`]) {
      const from = performance.now();
      verdict(svg(`<style>${css}</style><rect width="9" height="9" style="${css.slice(2, -1)}"/>`));
      expect(performance.now() - from, css.slice(0, 12)).toBeLessThan(700);
    }
  });

  it('get a mark that outlives a frozen page', () => {
    const kept = new Map<string, string>();
    vi.stubGlobal('localStorage', { getItem: (k: string) => kept.get(k) ?? null, setItem: (k: string, v: string) => kept.set(k, v), removeItem: (k: string) => kept.delete(k) });
    const done = beginDrawing('good'), mark = kept.get('ks-drawing')!;
    expect(gotStuck('good')).toBe(false);
    done();
    expect(kept.size).toBe(0);
    kept.set('ks-drawing', mark);   // what the next visit finds when the page never got to done()
    expect(gotStuck('good')).toBe(true);
    expect(gotStuck('other')).toBe(false);
    kept.set('ks-drawing', '{broken');
    expect(gotStuck('good')).toBe(false);
  });
});

/* Browsers act on each of these, which was tried in Chrome and Safari. `refer` says how one level leads to the next. */
describe('what a picture hides', () => {
  const levels = (refer: (i: number) => string, attrs: (i: number) => string = i => `class="p${i}"`, more = '', id = (i: number) => `a${i}`) => (n: number) => svg(
    `<style>${times(n, refer)}</style>${more}<pattern id="${id(0)}"><path d="M0 0h1"/></pattern>${times(n, i => `<pattern id="${id(i + 1)}">${`<rect ${attrs(i)} width="9" height="9"/>`.repeat(10)}</pattern>`)}<rect fill="url('#${encodeURIComponent(id(n))}')"/>`);
  const plain = (before: string, after = '') => levels(i => `${before}.p${i}{fill:url(#a${i})}${after}`);
  it.each<[string, (n: number) => string]>([
    ['behind an escaped letter that opens a comment', plain('g{fill:ur\\l(#/*)}', '/**/')],
    ['behind a line end in a string', plain('g{x:"&#13;" /*"}', '/**/')],
    ['behind the start of an HTML comment', plain('&lt;!--url(/*)*/', '/**/')],
    ['behind the text of an element in the sheet', n => plain('')(n).replace('<style>', '<style><g>/*</g>').replace('</style>', '<g>*/</g></style>')],
    ['behind braces in brackets', levels(i => `.p${i}{[}];fill:url(#a${i})}`)],
    ['in the first value of a variable', levels(i => `@property --x${i}{syntax:"*";inherits:false;initial-value:url(#a${i})}.p${i}{fill:var(--x${i})}`)],
    ['under an id that many share', levels(i => `#r${i}{fill:url(#a${i})}`, i => `id="r${i}"`)],
    ['under a class with a hard space', levels(i => `.p\u00a0${i}{fill:url(#a${i})}`, i => `class="p\u00a0${i}"`)],
    ['under an id with a bracket', levels(i => `.p${i}{fill:url("#a)${i}")}`, undefined, '', i => `a)${i}`)],
    ['behind an id that looks like the address', levels(i => `.p${i}{fill:url(#a%29${i})}`, undefined, times(9, i => `<g id="a%29${i}"/>`), i => `a)${i}`)],
  ])('is counted: %s', (_name, picture) => {
    expect(verdict(picture(8))).toBe('too-complex');
    expect(verdict(picture(1))).not.toBe('too-complex');
  });

  it('is counted when an animation changes the class', () => {
    const at = (n: number) => svg(`<style>${times(n, i => `.p${i}{fill:url(#a${i})}`)}</style><pattern id="a0"><path d="M0 0"/></pattern>${times(n, i => `<pattern id="a${i + 1}">${`<rect><set attributeName="class" to="p${i}"/></rect>`.repeat(10)}</pattern>`)}<rect fill="url(#a${n})"/>`);
    expect(verdict(at(8))).toBe('too-complex');
    expect(verdict(at(1))).toBe('kept');
  });

  it('does not keep an address outside', () => {
    for (const css of ['a{fill:ur\\l(#/*);x:url(https://evil.test/a)/**/}', 'a{x:xurl(/*)"*/" /*";fill:url(https://evil.test/a)/* */}', '/* url(https://evil.test/a) */', 'a{fill:\\75 \\72 \\6c (https://evil.test/a)}', '@import "https://evil.test/a";', 'a{fill:url(\\)https://evil.test/a)}']) {
      for (const source of [svg(`<style>${css}</style><rect/>`), svg(`<rect style='${css.replace(/^a\{|\}$/g, '')}'/>`)]) expect(sanitizeSvg(source).text, css).not.toMatch(/(url\s*\(|import)[^;}]*evil/i);
    }
  });
});

describe('reading hostile text', () => {
  // The old patterns took between seconds and hours for these.
  it.each([
    ['a long width', svg('', `width="${'1'.repeat(400_000)}x" height="1"`)],
    ['comments that never end', svg(`<style>${'/*a'.repeat(150_000)}</style>`)],
    ['addresses that never end', svg(`<style>${'url('.repeat(150_000)}</style>`)],
    ['spaces in an address', svg(`<style>url(${' '.repeat(400_000)}x</style>`)],
    ['quotes and escapes', svg(`<style>${'"\\'.repeat(150_000)}</style>`)],
  ])('takes no longer than its length: %s', (_name, source) => {
    expect(milliseconds(() => verdict(source))).toBeLessThan(1500);
  });

  it('sees through what style sheets allow', () => {
    expect(plainCss('a{fill:u\\72l( "#x" )}/* } url(y) */')).toEqual({ text: 'a{fill:url(0)}', urls: ['#x'] });
    // Only a whole name url opens an address. After any other one, this is a comment, a string and then the rule for .p.
    for (const name of ['xurl', '#url', '-url']) expect(plainCss(`g{x:${name}(/*)"*/" /*"}.p{fill:url(#a)}/* */`)).toEqual({ text: `g{x:${name}(""}.p{fill:url(0)}`, urls: ['#a'] });
    expect(plainCss('a{content:"}\\"{ /*"}b{}').text).toBe('a{content:""}b{}');
    expect(cssRules('@media all{.a,#b{fill:url(#c)}} g{opacity:.5')).toEqual([{ selectors: ['.a', '#b'], body: 'fill:url(#c);' }, { selectors: ['g'], body: 'opacity:.5;' }]);
    expect(cssRules('.a{&:hover{fill:url(#c)}}')!.map(r => r.selectors)).toEqual([['*'], ['.a']]);
  });

  it('reads the family of a crafted font at once', () => {
    const font = new TextEncoder().encode('wOF2' + ' '.repeat(60));
    for (const name of [`${'variablefont'.repeat(400)}\nx.woff2`, `${'[]'.repeat(400)}\nx.woff2`, `${'-'.repeat(30_000)}x.woff2`]) {
      expect(milliseconds(() => readFont(font, name))).toBeLessThan(500);
    }
    expect(readFont(font, 'Some_Family-SemiBold Italic.woff2').family).toBe('Some Family');
  });
});

describe('the readers of other files', () => {
  it('take no longer than the text is long', () => {
    expect(milliseconds(() => cleanText('\u0E48'.repeat(100_000)))).toBeLessThan(1000);
    expect(cleanText('\u0E19\u0E49\u0E33 \u0E01\u0E48\u0E34')).toBe('\u0E19\u0E49\u0E33 \u0E01\u0E34\u0E48');
    expect(milliseconds(() => textToParagraphs(`${'\n'.repeat(100_000)}x`))).toBeLessThan(1000);
    expect(textToParagraphs('a\n\nb\n\n').length).toBe(3);
  });
});

describe('rasterSize', () => {
  it('reads the size of each kind from its header', () => {
    const at = (length: number, parts: [number, string | number[]][]) => { const b = new Uint8Array(length); for (const [i, p] of parts) b.set(typeof p === 'string' ? new TextEncoder().encode(p) : p, i); return b; };
    expect(rasterSize(at(33, [[0, [0x89]], [1, 'PNG'], [12, 'IHDR'], [16, [0, 0, 1, 0, 0, 0, 0, 9]]]))).toEqual({ w: 256, h: 9 });
    expect(rasterSize(at(13, [[0, 'GIF89a'], [6, [3, 0, 1, 1]]]))).toEqual({ w: 3, h: 257 });
    expect(rasterSize(at(30, [[0, [0xff, 0xd8, 0xff, 0xe0, 0, 4, 0, 0, 0xff, 0xc2, 0, 11, 8, 1, 0, 2, 0]]]))).toEqual({ w: 512, h: 256 });
    expect(rasterSize(at(30, [[0, 'RIFF'], [8, 'WEBPVP8X'], [24, [1, 1, 0, 9]]]))).toEqual({ w: 258, h: 10 });
    expect(rasterSize(at(60, [[4, 'ftypavif'], [30, 'ispe'], [40, [2, 0, 0, 0, 0, 7]]]))).toEqual({ w: 512, h: 7 });
    expect(rasterSize(new Uint8Array([0xff, 0xd8]))).toBeUndefined();
  });

  it('finds the size that browsers use in files that are not in order', () => {
    const frame = [0xff, 0xc0, 0, 11, 8, 0xff, 0xff, 0xff, 0xff, 1, 1, 0x11, 0], jpeg = (...junk: number[]) => rasterSize(new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0, 4, 0, 0, ...junk, ...frame]));
    for (const junk of [[], [0, 0, 7], [0xff, 0xe5, 0, 1], [0xff, 0, 0xff, 0xff]]) expect(jpeg(...junk), junk.join()).toEqual({ w: 65535, h: 65535 });
    expect(rasterSize(new Uint8Array([...new TextEncoder().encode('GIF89a'), 1, 0, 1, 0, 0, 0, 0, 0x21, 0xf9, 1, 9, 0, 0x2c, 0, 0, 0, 0, 0xff, 0xff, 0xff, 0xff, 0]))).toEqual({ w: 65535, h: 65535 });
  });
});
