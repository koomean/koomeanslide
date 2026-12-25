// @vitest-environment happy-dom
import { zipSync } from 'fflate';
import { describe, expect, it, vi } from 'vitest';
import type { GroupElement, LineElement, ShapeElement, TextElement } from '../src/model/types';
import { validateDeck } from '../src/model/validate';
import { importPptx } from '../src/importers/pptx';
import { ImportError } from '../src/importers/types';
import { buildPackage, EMU, fakeStore, fill, geom, one, para, PNG, read, sp, xfrm, zip } from './import-fixtures';

const solid = (color: string) => ({ type: 'solid', color });
const lines = (el: unknown) => (el as TextElement).text.paragraphs.map(p => p.runs.map(r => r.text).join(''));
const box = (body: string, bodyPr = '<a:bodyPr/>') => sp({ txBox: true, props: xfrm(0, 0, 400, 100), body: `${bodyPr}<a:lstStyle/>${body}` });

describe('text', () => {
  it('reads runs, sizes and styles, and stores the common style once', async () => {
    const { els: [el] } = await one(box(`<a:p><a:r><a:rPr sz="2400" b="1"/><a:t>Bold and long </a:t></a:r><a:r><a:rPr sz="2400" b="1" i="1" u="sng" spc="240" baseline="30000">${fill('FF0000')}</a:rPr><a:t>red</a:t></a:r></a:p>`)) as { els: TextElement[] };
    expect(el.type).toBe('text');
    expect(el.text.style).toMatchObject({ size: 32, weight: 700, font: '@body', color: '@text' });
    expect(el.text.paragraphs[0].runs).toEqual([
      { text: 'Bold and long ' }, { text: 'red', style: { italic: true, underline: true, color: '#ff0000', letterSpacing: 0.1, baseline: 'super' } },
    ]);
  });

  it('reads the box: insets, anchor, wrap and fit', async () => {
    const { els: [a, b] } = await one(box(para('x'), `<a:bodyPr lIns="${10 * EMU}" tIns="${20 * EMU}" rIns="${30 * EMU}" bIns="${40 * EMU}" anchor="ctr" wrap="none"><a:spAutoFit/></a:bodyPr>`) + box(para('x'), '<a:bodyPr anchor="b"><a:normAutofit fontScale="80000"/></a:bodyPr>')) as { els: TextElement[] };
    expect(a.text).toMatchObject({ padding: [20, 30, 40, 10], vAlign: 'middle', wrap: false, fit: 'height' });
    expect(b.text).toMatchObject({ vAlign: 'bottom', wrap: true, fit: 'shrink' });
    expect(b.text.padding[1]).toBeCloseTo(9.6, 5);
  });

  it('reads paragraphs, bullets, numbers and line breaks', async () => {
    const { els: [el] } = await one(box([
      para('one', '', '<a:pPr algn="ctr"><a:lnSpc><a:spcPct val="150000"/></a:lnSpc><a:spcBef><a:spcPts val="900"/></a:spcBef><a:buChar char="•"/></a:pPr>'),
      para('two', '', '<a:pPr lvl="2" algn="r"><a:spcBef><a:spcPts val="900"/></a:spcBef><a:buFont typeface="Wingdings"/><a:buChar char="ü"/></a:pPr>'),
      para('three', '', '<a:pPr><a:buAutoNum type="romanLcPeriod"/></a:pPr>'),
      '<a:p><a:r><a:t>a</a:t></a:r><a:br/><a:r><a:t>b</a:t></a:r></a:p>', '<a:p><a:endParaRPr sz="1200"/></a:p>',
    ].join(''))) as { els: TextElement[] };
    const p = el.text.paragraphs;
    expect(p[0]).toMatchObject({ align: 'center', lineHeight: 1.8, spaceBefore: 0, bullet: { type: 'char', char: '•' }, level: 0 });
    expect(p[1]).toMatchObject({ align: 'right', spaceBefore: 12, level: 2, bullet: { type: 'char', char: '✓' } });
    expect(p[2].bullet).toEqual({ type: 'number', format: 'i.' });
    expect(lines(el)).toEqual(['one', 'two', 'three', 'a\vb', '']);
  });

  it('gives Thai its complex-script font and never splits a cluster', async () => {
    const text = 'Hello น้ำกิ่ง (ผู้) world';
    const { els: [el], notes } = await one(box(para(text, '<a:latin typeface="Inter"/><a:cs typeface="Sarabun"/>'))) as { els: TextElement[]; notes: unknown[] };
    const { runs } = el.text.paragraphs[0];
    expect(runs.map(r => r.text)).toEqual(['Hello ', 'น้ำกิ่ง (ผู้) ', 'world']);
    expect(runs.map(r => r.style?.font ?? el.text.style.font)).toEqual(['Inter', 'Sarabun', 'Inter']);
    expect(notes).toEqual([]);
  });

  it('replaces fonts we do not host and says so once per slide', async () => {
    const { els: [el], notes } = await one(box(para('a', '<a:latin typeface="Impact"/>') + para('b', '<a:latin typeface="Impact"/>'))) as { els: TextElement[]; notes: { code: string; detail?: string }[] };
    expect(notes).toHaveLength(1);
    expect(notes[0]).toMatchObject({ code: 'font-replaced' });
    expect(notes[0].detail).toContain('Impact');
    expect(el.text.style.font).not.toBe('Impact');
  });

  it('reads outline, shadow, glow, warp and gradient text', async () => {
    const rPr = `<a:ln w="19050">${fill('112233')}</a:ln><a:gradFill><a:gsLst><a:gs pos="0"><a:srgbClr val="FF0000"/></a:gs><a:gs pos="100000"><a:srgbClr val="0000FF"/></a:gs></a:gsLst><a:lin ang="0"/></a:gradFill><a:effectLst><a:outerShdw blurRad="38100" dist="38100" dir="0"><a:srgbClr val="000000"/></a:outerShdw></a:effectLst>`;
    const { els: [el] } = await one(box(para('WordArt', rPr), '<a:bodyPr><a:prstTxWarp prst="textArchUp"/></a:bodyPr>')) as { els: TextElement[] };
    expect(el.text.effects).toMatchObject({ fill: { type: 'linear' }, outline: { color: '#112233', width: 2, hollow: false }, shadow: { dx: 4, dy: 0, blur: 4, color: '#000000' } });
    expect(el.text.curve).toEqual({ type: 'arc', amount: 50 });
  });

  it('turns a plain box for vertical text', async () => {
    const { els: [el] } = await one(sp({ txBox: true, props: xfrm(100, 100, 50, 200), body: `<a:bodyPr vert="vert270"/><a:lstStyle/>${para('up')}` }));
    expect(el).toMatchObject({ rotation: 270, w: 200, h: 50, x: 25, y: 175 });
  });

  it('fills in slide numbers', async () => {
    const field = box('<a:p><a:fld id="{1}" type="slidenum"><a:rPr/><a:t>‹#›</a:t></a:fld></a:p>');
    const { deck } = await read({ slides: [{ shapes: field }, { shapes: field }] });
    expect(deck.slides.map(s => lines(s.elements[0])[0])).toEqual(['1', '2']);
  });
});

describe('layouts and masters', () => {
  const master = {
    shapes: sp({ id: 2, name: 'M title', ph: '<p:ph type="title"/>', props: xfrm(10, 20, 600, 80), body: `<a:bodyPr anchor="ctr"/><a:lstStyle/>${para('Click')}` })
      + sp({ id: 3, name: 'M body', ph: '<p:ph type="body" idx="1"/>', props: xfrm(10, 120, 600, 400), body: para('Click') })
      + sp({ id: 4, name: 'Logo', props: `${xfrm(1200, 0, 80, 40)}${geom('rect')}${fill('ABCDEF')}` }),
    txStyles: `<p:titleStyle><a:lvl1pPr algn="ctr"><a:defRPr sz="4400"><a:solidFill><a:schemeClr val="tx2"/></a:solidFill><a:latin typeface="+mj-lt"/></a:defRPr></a:lvl1pPr></p:titleStyle><p:bodyStyle><a:lvl1pPr><a:buChar char="•"/><a:defRPr sz="2800"/></a:lvl1pPr><a:lvl2pPr><a:buChar char="–"/><a:defRPr sz="2400"/></a:lvl2pPr></p:bodyStyle>`,
  };
  const layout = {
    shapes: sp({ id: 2, name: 'L title', ph: '<p:ph type="title"/>', body: para('Click') }) + sp({ id: 3, name: 'L body', ph: '<p:ph idx="1"/>', props: xfrm(50, 150, 500, 300), body: `<a:bodyPr/><a:lstStyle><a:lvl1pPr><a:defRPr b="1"/></a:lvl1pPr></a:lstStyle>${para('Click')}` })
      + sp({ id: 9, name: 'Stripe', props: `${xfrm(0, 700, 1280, 20)}${geom('rect')}${fill('123456')}` }),
  };
  const slide = sp({ id: 2, name: 'Title', ph: '<p:ph type="title"/>', body: para('My title') }) + sp({ id: 3, name: 'Body', ph: '<p:ph idx="1"/>', body: para('First') + para('Second', '', '<a:pPr lvl="1"/>') }) + sp({ id: 4, name: 'Empty', ph: '<p:ph type="body" idx="7"/>', body: '<a:p/>' });

  it('inherits place and text style through layout and master', async () => {
    const { slide: made, els } = await one(slide, { master, layout });
    expect(els.map(e => [e.name, e.locked])).toEqual([['Logo', true], ['Stripe', true], ['Title', false], ['Body', false]]);
    expect(made.name).toBe('My title');
    const [title, body] = els.slice(2) as TextElement[];
    expect(title).toMatchObject({ x: 10, y: 20, w: 600, h: 80, text: { vAlign: 'middle', style: { font: '@heading', color: '@text2' }, paragraphs: [{ align: 'center' }] } });
    expect(title.text.style.size).toBeCloseTo(58.67, 2);
    expect(body).toMatchObject({ x: 50, y: 150, w: 500, h: 300 });
    expect(body.text.paragraphs.map(p => p.bullet)).toEqual([{ type: 'char', char: '•' }, { type: 'char', char: '–' }]);
    const size = (i: number) => body.text.paragraphs[i].runs[0].style?.size ?? body.text.style.size;
    expect([size(0), size(1)]).toEqual([37.33, 32]);
    expect(body.text.style.weight === 700 || body.text.paragraphs[0].runs[0].style?.weight === 700).toBe(true);
  });

  it('hides master shapes when asked and keeps them the same for morph', async () => {
    const { deck } = await read({ master, layout, slides: [{ shapes: slide }, { shapes: slide }, { attrs: 'showMasterSp="0"' }] });
    const [a, b, c] = deck.slides;
    expect(a.elements.map(e => e.morphKey)).toEqual(b.elements.map(e => e.morphKey));
    expect(a.elements.map(e => e.id)).not.toEqual(b.elements.map(e => e.id));
    expect(c.elements).toEqual([]);
  });

  it('finds the background on the slide, the layout or the master', async () => {
    const bg = (inner: string) => `<p:bg>${inner}</p:bg>`;
    const m = { bg: bg('<p:bgRef idx="1002"><a:schemeClr val="accent1"/></p:bgRef>') }, own = bg(`<p:bgPr>${fill('00FF00')}<a:effectLst/></p:bgPr>`);
    const a = await read({ master: m, slides: [{}, { bg: own }] });
    expect(a.deck.slides.map(s => s.background)).toEqual([solid('#660000'), solid('#00ff00')]);
    const b = await read({ master: m, layout: { bg: bg('<p:bgPr><a:solidFill><a:schemeClr val="bg2"/></a:solidFill></p:bgPr>') }, slides: [{}] });
    expect(b.slide.background).toEqual(solid('@bg2'));
    expect((await read({ slides: [{}] })).slide.background).toEqual(solid('@bg'));
  });

  it('follows a dark colour map', async () => {
    const map = '<p:clrMap bg1="dk1" tx1="lt1" bg2="dk2" tx2="lt2" accent1="accent1" accent2="accent2" accent3="accent3" accent4="accent4" accent5="accent5" accent6="accent6" hlink="hlink" folHlink="folHlink"/>';
    const { deck, els: [el] } = await one(box(para('x', '<a:solidFill><a:schemeClr val="tx1"/></a:solidFill>')), { master: { map } }) as { deck: { theme: { colors: object } }; els: TextElement[] };
    expect(deck.theme.colors).toMatchObject({ bg: '#111111', text: '#ffffff' });
    expect(el.text.style.color).toBe('@text');
  });
});

describe('slides', () => {
  it('reads notes, hidden slides, title and looping', async () => {
    const { deck } = await read({
      slides: [{ notes: '<a:bodyPr/><a:p><a:r><a:t>Say hello</a:t></a:r></a:p><a:p><a:r><a:t>สวัสดี</a:t></a:r></a:p>' }, { attrs: 'show="0"' }],
      parts: { 'docProps/core.xml': '<cp:coreProperties xmlns:cp="c" xmlns:dc="d"><dc:title>Quarterly</dc:title></cp:coreProperties>' },
    });
    expect(deck.slides[0].notes).toBe('Say hello\nสวัสดี');
    expect(deck.slides.map(s => s.hidden)).toEqual([false, true]);
    expect(deck.title).toBe('Quarterly');
  });

  it('reads transitions, with the newer form first', async () => {
    const t = (inner: string, attrs = '') => ({ after: `<p:transition ${attrs}>${inner}</p:transition>` });
    const morph = '<mc:AlternateContent><mc:Choice Requires="p159"><p:transition spd="slow" p14:dur="2000"><p159:morph option="byObject"/></p:transition></mc:Choice><mc:Fallback><p:transition spd="slow"><p:fade/></p:transition></mc:Fallback></mc:AlternateContent>';
    const { deck, notes } = await read({
      slides: [{ after: morph }, t('<p:push dir="u"/>', 'spd="fast" advTm="3000"'), t('<p:fade thruBlk="1"/>'), t('<p:split orient="vert" dir="in"/>'), t('<p14:prism dir="r"/>'), t('<p14:vortex dir="r"/>'), t('', 'advTm="500"'), {}, t('<p:pull dir="d"/>')],
    });
    const seen = deck.slides.map(s => s.transition);
    expect(seen.map(x => x.type)).toEqual(['morph', 'push', 'fadeBlack', 'split', 'cube', 'dissolve', 'none', 'none', 'uncover']);
    expect(seen[0].duration).toBe(2000);
    expect(seen[1]).toMatchObject({ direction: 'up', duration: 500, autoAdvance: 3000 });
    expect(seen[3].direction).toBe('in');
    expect(seen[6].autoAdvance).toBe(500);
    expect(seen[7].autoAdvance).toBeNull();
    expect(notes).toEqual([{ slide: 6, code: 'transition-replaced', detail: 'vortex' }]);
  });
});

describe('tables, charts and diagrams', () => {
  const frame = (uri: string, inner: string) => `<p:graphicFrame><p:nvGraphicFramePr><p:cNvPr id="6" name="Item"/><p:cNvGraphicFramePr/><p:nvPr/></p:nvGraphicFramePr>${xfrm(100, 100, 400, 100, '', 'p:xfrm')}<a:graphic><a:graphicData uri="${uri}">${inner}</a:graphicData></a:graphic></p:graphicFrame>`;
  const cell = (text: string, attrs = '', tcPr = '') => `<a:tc ${attrs}><a:txBody><a:bodyPr/><a:lstStyle/>${para(text)}</a:txBody><a:tcPr>${tcPr}</a:tcPr></a:tc>`;
  const table = (rows: string[], props = '') => frame('http://schemas.openxmlformats.org/drawingml/2006/table', `<a:tbl>${props}<a:tblGrid><a:gridCol w="${200 * EMU}"/><a:gridCol w="${200 * EMU}"/></a:tblGrid>${rows.map(r => `<a:tr h="${50 * EMU}">${r}</a:tr>`).join('')}</a:tbl>`);

  it('makes a group of cells with merged cells and their own borders', async () => {
    const line = `<a:lnB w="19050">${fill('FF0000')}</a:lnB>`;
    const { els: [t] } = await one(table([cell('wide', 'gridSpan="2"', line + fill('00FF00')) + cell('', 'hMerge="1"', line), cell('a') + cell('b')])) as { els: GroupElement[] };
    expect(t).toMatchObject({ type: 'group', name: 'Item', x: 100, y: 100, w: 400, h: 100 });
    const cells = t.children.filter(c => c.type === 'shape') as ShapeElement[], borders = t.children.filter(c => c.type === 'line') as LineElement[];
    expect(cells.map(c => [c.x, c.y, c.w, c.h, c.text!.paragraphs[0].runs[0].text])).toEqual([[0, 0, 400, 50, 'wide'], [0, 50, 200, 50, 'a'], [200, 50, 200, 50, 'b']]);
    expect(cells[0].fill).toEqual(solid('#00ff00'));
    expect(borders).toHaveLength(1);
    expect(borders[0]).toMatchObject({ x: 0, y: 50, w: 400, h: 0, stroke: { width: 2, paint: solid('#ff0000') } });
  });

  it('knows the default table style without a definition in the file', async () => {
    const props = '<a:tblPr firstRow="1" bandRow="1"><a:tableStyleId>{5C22544A-7EE6-4342-B048-85BDC9FD1C3A}</a:tableStyleId></a:tblPr>';
    const { els: [t] } = await one(table([cell('h1') + cell('h2'), cell('a') + cell('b'), cell('c') + cell('d')], props)) as { els: GroupElement[] };
    const cells = t.children.filter(c => c.type === 'shape') as ShapeElement[];
    expect(cells[0]).toMatchObject({ fill: solid('@accent1'), text: { style: { weight: 700, color: '@bg' } } });
    expect(cells[2].text!.style).toMatchObject({ weight: 400, color: '@text' });
    expect(cells[2].fill).not.toEqual(cells[4].fill);
  });

  const chart = (type: string, inner: string) => `<c:chartSpace xmlns:c="c" xmlns:a="a"><c:chart><c:plotArea><c:${type}>${inner}</c:${type}></c:plotArea><c:legend/></c:chart></c:chartSpace>`;
  const cache = (tag: string, kind: string, values: (string | number)[]) => `<c:${tag}><c:${kind}Ref><c:${kind}Cache><c:ptCount val="${values.length}"/>${values.map((v, i) => `<c:pt idx="${i}"><c:v>${v}</c:v></c:pt>`).join('')}</c:${kind}Cache></c:${kind}Ref></c:${tag}>`;
  const relsC = { slide: { rels: [{ id: 'rId8', type: 'chart', target: '../charts/chart1.xml' }] } };
  const chartFrame = frame('http://schemas.openxmlformats.org/drawingml/2006/chart', '<c:chart xmlns:c="c" r:id="rId8"/>');

  it('draws common charts from their numbers', async () => {
    const ser = (name: string, v: number[]) => `<c:ser>${cache('tx', 'str', [name])}${cache('cat', 'str', ['Q1', 'Q2'])}${cache('val', 'num', v)}</c:ser>`;
    const { els: [g], codes } = await one(chartFrame, { ...relsC, parts: { 'ppt/charts/chart1.xml': chart('barChart', `<c:barDir val="col"/><c:grouping val="clustered"/>${ser('A', [10, 20])}${ser('B', [5, 0])}`) } }) as { els: GroupElement[]; codes: string[] };
    expect(codes).toEqual(['chart-drawn']);
    const bars = g.children.filter(c => /^[AB] Q/.test(c.name));
    expect(bars.map(b => b.name)).toEqual(['A Q1', 'A Q2', 'B Q1']);
    expect(bars[1].h / bars[0].h).toBeCloseTo(2, 5);
    expect(bars[0].h / bars[2].h).toBeCloseTo(2, 5);
    const pie = await one(chartFrame, { ...relsC, parts: { 'ppt/charts/chart1.xml': chart('pieChart', ser('A', [1, 3])) } }) as { els: GroupElement[] };
    expect(pie.els[0].children.filter(c => c.type === 'shape' && c.geom.kind === 'path')).toHaveLength(2);
  });

  it('labels a chart it cannot draw', async () => {
    const { els: [el], notes } = await one(chartFrame, { ...relsC, parts: { 'ppt/charts/chart1.xml': chart('radarChart', '') } });
    expect(el).toMatchObject({ type: 'shape', x: 100, w: 400 });
    expect(lines(el)).toEqual(['Item']);
    expect(notes).toEqual([{ slide: 1, code: 'chart', detail: 'Item' }]);
  });

  it('reads the drawing that comes with SmartArt', async () => {
    const drawing = `<dsp:drawing xmlns:dsp="d" xmlns:a="a"><dsp:spTree><dsp:nvGrpSpPr/><dsp:grpSpPr/><dsp:sp modelId="{1}"><dsp:nvSpPr><dsp:cNvPr id="0" name=""/><dsp:cNvSpPr/></dsp:nvSpPr><dsp:spPr>${xfrm(20, 10, 100, 60)}${geom('rect')}${fill('336699')}</dsp:spPr><dsp:txBody><a:bodyPr/><a:lstStyle/>${para('Step')}</dsp:txBody>${xfrm(30, 10, 80, 60, '', 'dsp:txXfrm')}</dsp:sp></dsp:spTree></dsp:drawing>`;
    const data = '<dgm:dataModel xmlns:dgm="g"><dgm:extLst><a:ext xmlns:a="a" uri="u"><dsp:dataModelExt xmlns:dsp="d" relId="rId9"/></a:ext></dgm:extLst></dgm:dataModel>';
    const shapes = frame('http://schemas.openxmlformats.org/drawingml/2006/diagram', '<dgm:relIds xmlns:dgm="g" r:dm="rId7"/>');
    const slide = { rels: [{ id: 'rId7', type: 'diagramData', target: '../diagrams/data1.xml' }, { id: 'rId9', type: 'http://schemas.microsoft.com/office/2007/relationships/diagramDrawing', target: '../diagrams/drawing1.xml' }] };
    const { els: [g], codes } = await one(shapes, { slide, parts: { 'ppt/diagrams/data1.xml': data, 'ppt/diagrams/drawing1.xml': drawing } }) as { els: GroupElement[]; codes: string[] };
    expect(codes).toEqual([]);
    expect(g).toMatchObject({ type: 'group', x: 100, y: 100 });
    expect(g.children[0]).toMatchObject({ x: 20, y: 10, w: 100, h: 60, fill: solid('#336699') });
    expect((g.children[0] as TextElement).text.paragraphs[0].runs[0].text).toBe('Step');
    const lost = await one(shapes, { slide });
    expect(lost.codes).toEqual(['smartart']);
  });

  it('shows the picture of an embedded object', async () => {
    const ole = `<mc:AlternateContent><mc:Choice Requires="v"><p:oleObj spid="_x0000_s1026" name="Sheet"/></mc:Choice><mc:Fallback><p:oleObj name="Sheet"><p:embed/><p:pic><p:nvPicPr><p:cNvPr id="0" name=""/><p:cNvPicPr/><p:nvPr/></p:nvPicPr><p:blipFill><a:blip r:embed="rId3"/><a:stretch/></p:blipFill><p:spPr/></p:pic></p:oleObj></mc:Fallback></mc:AlternateContent>`;
    const { els: [el], codes } = await one(frame('http://schemas.openxmlformats.org/presentationml/2006/ole', ole), { slide: { rels: [{ id: 'rId3', type: 'image', target: '../media/i.png' }] }, parts: { 'ppt/media/i.png': PNG } });
    expect(el).toMatchObject({ type: 'image', x: 100, y: 100, w: 400, h: 100 });
    expect(codes).toEqual(['ole-object']);
  });
});

describe('files that are not what they seem', () => {
  const code = async (file: Blob) => { try { await importPptx(file, undefined, fakeStore()); return 'read'; } catch (e) { return e instanceof ImportError ? e.code : String(e); } };

  it('names what is wrong', async () => {
    const good = new Uint8Array(await buildPackage({ slides: [{}] }).arrayBuffer());
    expect(await code(new Blob(['hello']))).toBe('not-a-pptx');
    expect(await code(new Blob([new Uint8Array([0xd0, 0xcf, 0x11, 0xe0])]))).toBe('encrypted');
    expect(await code(zip({ 'word/document.xml': '<w/>' }))).toBe('not-a-pptx');
    expect(await code(new Blob([good.slice(0, good.length / 2)]))).toBe('damaged');
    expect(await code(buildPackage({ slides: [] }))).toBe('empty');
    expect(await code(buildPackage({ slides: [{}], parts: { 'ppt/presentation.xml': '<!DOCTYPE x [<!ENTITY a "b">]><p:presentation xmlns:p="p"/>' } }))).toBe('damaged');
  });

  it('keeps an empty slide in place of a damaged one', async () => {
    const { deck, notes } = await read({ slides: [{}, {}, {}], parts: { 'ppt/slides/slide2.xml': '<p:sld' } });
    expect(deck.slides).toHaveLength(3);
    expect(notes).toMatchObject([{ slide: 2, code: 'slide-skipped' }]);
  });

  it('stops at the element limit instead of failing', async () => {
    const shape = sp({ props: `${xfrm(0, 0, 1, 1)}${geom('rect')}${fill('000000')}` });
    const { els, codes, deck } = await one(shape.repeat(2100));
    expect(els).toHaveLength(2000);
    expect(codes).toEqual(['elements-limit']);
    expect(() => validateDeck(structuredClone(deck))).not.toThrow();
  });

  it('counts groups and what is in them towards that limit', async () => {
    const shape = sp({ props: `${xfrm(0, 0, 1, 1)}${geom('rect')}${fill('000000')}` }), group = `<p:grpSp><p:nvGrpSpPr><p:cNvPr id="3" name="G"/><p:cNvGrpSpPr/><p:nvPr/></p:nvGrpSpPr><p:grpSpPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="9" cy="9"/><a:chOff x="0" y="0"/><a:chExt cx="9" cy="9"/></a:xfrm></p:grpSpPr>${shape.repeat(3)}</p:grpSp>`;
    const { els, codes, deck } = await one(group.repeat(600));
    expect(codes).toEqual(['elements-limit']);
    expect(els.length).toBeGreaterThan(450);
    expect(els.reduce((n, e) => n + 1 + (e as GroupElement).children.length, 0)).toBeLessThanOrEqual(2000);
    expect(() => validateDeck(structuredClone(deck))).not.toThrow();
  });

  it('leaves out a slide with millions of tags, whatever its file size, and opens the rest', async () => {
    const parsed: number[] = [], real = DOMParser.prototype.parseFromString;
    const spy = vi.spyOn(DOMParser.prototype, 'parseFromString').mockImplementation(function (this: DOMParser, text, type) { parsed.push(text.length); return real.call(this, text, type); });
    const heavy = (inner: string) => `<p:sld xmlns:p="p" xmlns:a="a">${inner}</p:sld>`;
    try {
      const { deck, notes } = await read({ slides: [{}, {}, {}, {}, {}], parts: {
        'ppt/slides/slide2.xml': heavy('<a/>'.repeat(4_100_000)), 'ppt/slides/slide3.xml': heavy(`<a ${Array.from({ length: 11_000 }, (_, i) => `b${i}=""`).join(' ')}/>`),
        'ppt/slides/slide4.xml': heavy('<!-- -->'.repeat(11_000)), 'ppt/slides/slide5.xml': `<!--${' '.repeat(5000)}--><!DOCTYPE p [<!ENTITY a "b">]>${heavy('&a;')}`,
      } });
      expect(deck.slides).toHaveLength(5);
      expect(notes.map(n => [n.slide, n.code])).toEqual([2, 3, 4, 5].map(n => [n, 'slide-skipped']));
      expect(Math.max(...parsed)).toBeLessThan(20_000);
    } finally { spy.mockRestore(); }
  });

  const relations = (...list: [id: string, type: string, target: string][]) => `<Relationships>${list.map(([id, type, target]) => `<Relationship Id="${id}" Type="x/${type}" Target="${target}"/>`).join('')}</Relationships>`;
  const framed = (kind: string, inner: string) => `<p:graphicFrame><p:nvGraphicFramePr><p:cNvPr id="4" name="${kind}"/></p:nvGraphicFramePr>${xfrm(0, 0, 90, 90, '', 'p:xfrm')}<a:graphic><a:graphicData uri="http://x/${kind}">${inner}</a:graphicData></a:graphic></p:graphicFrame>`;

  it('does not follow SmartArt into itself', async () => {
    const art = framed('diagram', '<dgm:relIds xmlns:dgm="g" r:dm="m"/>');
    const { els, codes } = await one(art.repeat(2), { slide: { rels: [{ id: 'm', type: 'diagramData', target: '../d/data1.xml' }, { id: 'd', type: 'diagramDrawing', target: '../d/drawing1.xml' }] }, parts: {
      'ppt/d/data1.xml': '<dgm:dataModel xmlns:dgm="g"/>', 'ppt/d/_rels/drawing1.xml.rels': relations(['m', 'diagramData', 'data1.xml'], ['d', 'diagramDrawing', 'drawing1.xml']),
      'ppt/d/drawing1.xml': `<dsp:drawing xmlns:dsp="d" xmlns:a="a" xmlns:p="p" xmlns:r="r"><dsp:spTree>${art.repeat(3)}</dsp:spTree></dsp:drawing>`,
    } });
    expect(els.map(e => (e as GroupElement).children.length)).toEqual([3, 3]);
    expect(codes).toEqual(['smartart']);
  });

  it('stops when a small file asks for the same large part again and again', async () => {
    const parsed: number[] = [], real = DOMParser.prototype.parseFromString;
    const spy = vi.spyOn(DOMParser.prototype, 'parseFromString').mockImplementation(function (this: DOMParser, text, type) { parsed.push(text.length); return real.call(this, text.length > 1e6 ? '<c/>' : text, type); });
    const slide = { shapes: framed('chart', '<c:chart xmlns:c="c" r:id="c"/>').repeat(500), rels: [{ id: 'c', type: 'chart', target: '../c.xml' }] };
    try {
      const file = buildPackage({ slides: [slide], parts: { 'ppt/c.xml': `<c>${' '.repeat(60_000_000)}</c>` } });
      expect(file.size).toBeLessThan(100_000);
      expect(await code(file)).toBe('too-large');
      expect(parsed.filter(n => n > 1e6).length).toBeLessThan(30);
    } finally { spy.mockRestore(); }
  });

  it('counts what every slide takes from a shared layout, and lets an ordinary one serve 500 slides', async () => {
    const using = (tags: number) => buildPackage({ slides: Array.from({ length: 500 }, () => ({})), layout: { shapes: `<p:x>${'<a/>'.repeat(tags)}</p:x>` } });
    expect(await code(using(2000))).toBe('read');
    expect(await code(using(200_000))).toBe('too-large');
  });

  it('is not fooled by entries that give a false size', async () => {
    // Stored without compression, and listed 200 times. The list says that each holds nothing.
    const data = new Uint8Array(zipSync({ 'a.xml': [new Uint8Array(3_000_000), { level: 0 }] })), view = new DataView(data.buffer);
    const list = view.getUint32(data.length - 6, true), entry = data.slice(list, data.length - 22), end = data.slice(-22);
    new DataView(entry.buffer).setUint32(24, 0, true);
    new DataView(end.buffer).setUint16(8, 200, true);
    new DataView(end.buffer).setUint16(10, 200, true);
    expect(await code(new Blob([data.slice(0, list), ...Array.from({ length: 200 }, () => entry), end]))).toBe('too-large');
  });

  it('reads a slide once, however often it is listed', async () => {
    const list = Array.from({ length: 100 }, (_, i) => `<p:sldId id="${300 + i}" r:id="${i === 50 ? 'rId3' : 'rId2'}"/>`).join('');
    const file = zip({
      '_rels/.rels': `<Relationships><Relationship Id="r" Type="x/officeDocument" Target="ppt/presentation.xml"/></Relationships>`,
      'ppt/presentation.xml': `<p:presentation xmlns:p="p" xmlns:r="r"><p:sldIdLst>${list}</p:sldIdLst></p:presentation>`,
      'ppt/_rels/presentation.xml.rels': '<Relationships><Relationship Id="rId2" Type="x/slide" Target="slides/a.xml"/><Relationship Id="rId3" Type="x/slide" Target="slides/b.xml"/></Relationships>',
      'ppt/slides/a.xml': '<p:sld xmlns:p="p"/>', 'ppt/slides/b.xml': '<p:sld xmlns:p="p" show="0"/>',
    });
    expect((await importPptx(file, undefined, fakeStore())).deck.slides.map(s => s.hidden)).toEqual([false, true]);
  });

  it('stops when it is told to', async () => {
    const stop = new AbortController(), seen: number[] = [], file = buildPackage({ slides: Array.from({ length: 9 }, () => ({})) });
    const work = importPptx(file, f => { seen.push(f); if (f > 0.2) stop.abort(); }, { ...fakeStore(), signal: stop.signal });
    await expect(work).rejects.toMatchObject({ name: 'AbortError' });
    expect(seen).toHaveLength(3);
  });

  it('reports progress up to one', async () => {
    const seen: number[] = [];
    await importPptx(buildPackage({ slides: [{}, {}] }), f => seen.push(f), fakeStore());
    expect(seen).toEqual([0, 0.5, 1]);
  });
});
