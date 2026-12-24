// @vitest-environment happy-dom
import { describe, expect, it } from 'vitest';
import type { GroupElement, ImageElement, LineElement, ShapeElement, TextElement } from '../src/model/types';
import { pathBounds, signedArea } from '../src/geometry/cubic';
import { toPathGeometry } from '../src/geometry/edit';
import { elementOutline } from '../src/geometry/outline';
import { SHAPES } from '../src/render/shapes';
import { readPresetGeometry } from '../src/importers/pptx/presets';
import { parseXml } from '../src/importers/pptx/xml';
import PptxGenJS from 'pptxgenjs';
import { EMU, fill, geom, one, para, PNG, read, sp, xfrm } from './import-fixtures';

const solid = (color: string) => ({ type: 'solid', color });

describe('shapes', () => {
  it('reads place, turn, flip, fill, outline and opacity', async () => {
    const { els: [el], codes } = await one(sp({
      name: 'Box', props: `${xfrm(100, 50, 200, 100, 'rot="2700000" flipH="1"')}${geom('rect')}<a:solidFill><a:srgbClr val="FF8800"><a:alpha val="50000"/></a:srgbClr></a:solidFill><a:ln w="38100" cap="rnd">${fill('112233')}<a:prstDash val="dashDot"/></a:ln>`,
    }));
    expect(codes).toEqual([]);
    expect(el).toMatchObject({
      type: 'shape', name: 'Box', x: 100, y: 50, w: 200, h: 100, rotation: 45, flipX: true, fill: solid('#ff880080'),
      stroke: { paint: solid('#112233'), width: 4, dash: 'dashdot', cap: 'round' },
    });
  });

  it('scales any slide size to 1280 wide', async () => {
    const { deck, els: [el] } = await one(sp({ props: `<a:xfrm><a:off x="914400" y="0"/><a:ext cx="914400" cy="914400"/></a:xfrm>${geom('ellipse')}${fill('000000')}` }), { size: [9_144_000, 6_858_000] });
    expect(deck.size).toEqual({ w: 1280, h: 960 });
    expect(el).toMatchObject({ x: 128, y: 0, w: 128, h: 128 });
  });

  it('keeps theme colours as references and applies colour changes', async () => {
    const color = (inner: string) => sp({ props: `${xfrm(0, 0, 10, 10)}${geom('rect')}<a:solidFill>${inner}</a:solidFill>` });
    const { deck, els } = await one([
      '<a:schemeClr val="accent2"/>', '<a:schemeClr val="bg1"><a:lumMod val="50000"/></a:schemeClr>', '<a:schemeClr val="tx1"/>', '<a:hslClr hue="7200000" sat="100000" lum="50000"/>', '<a:prstClr val="red"/>',
    ].map(color).join(''));
    expect(deck.theme.colors).toMatchObject({ bg: '#ffffff', text: '#111111', accent1: '#cc0000', accent2: '#00aa00' });
    const fills = els.map(e => ((e as ShapeElement).fill as { color: string }).color);
    expect(fills).toEqual(['@accent2', '#808080', '@text', '#00ff00', '#ff0000']);
  });

  it('follows the theme style of a shape', async () => {
    const style = '<p:style><a:lnRef idx="2"><a:schemeClr val="accent1"/></a:lnRef><a:fillRef idx="2"><a:schemeClr val="accent2"/></a:fillRef><a:effectRef idx="3"><a:schemeClr val="accent1"/></a:effectRef><a:fontRef idx="major"><a:schemeClr val="lt1"/></a:fontRef></p:style>';
    const { els: [el] } = await one(sp({ props: xfrm(0, 0, 100, 100) + geom('ellipse'), style, body: para('Hi') }), {
      presentation: `<p:defaultTextStyle><a:lvl1pPr><a:defRPr sz="1800"><a:solidFill><a:schemeClr val="tx1"/></a:solidFill><a:latin typeface="+mn-lt"/></a:defRPr></a:lvl1pPr></p:defaultTextStyle>`,
    }) as { els: ShapeElement[] };
    expect(el.fill).toMatchObject({ type: 'linear', angle: 90, stops: [{ color: '@accent2' }, { color: '#000000' }] });
    expect(el.stroke).toMatchObject({ paint: solid('@accent1') });
    expect(el.stroke!.width).toBeCloseTo(4 / 3, 5);
    expect(el.shadow).toMatchObject({ dx: 0, dy: 2, blur: 6, color: '#000000a1' });
    // The style's font colour beats the presentation default.
    expect(el.text!.style).toMatchObject({ color: '@bg', font: '@heading' });
  });

  it('has an outline for the presets of PowerPoint', () => {
    const known = new Map(SHAPES.map(s => [s.id, new Set(s.adj.map(a => a.key))]));
    const names = Object.values(new PptxGenJS().ShapeType as unknown as Record<string, string>);
    const missing: string[] = [];
    for (const prst of names) {
      const made = readPresetGeometry(parseXml(geom(prst).replace('<a:prstGeom', '<a:prstGeom xmlns:a="a"'))!, 200, 100);
      if (!made) { missing.push(prst); continue; }
      if (made.geom.kind === 'preset') {
        const keys = known.get(made.geom.preset);
        expect(keys, prst).toBeDefined();
        for (const [k, v] of Object.entries(made.geom.adj)) { expect(keys!.has(k), `${prst}.${k}`).toBe(true); expect(Number.isFinite(v), `${prst}.${k}`).toBe(true); }
      }
      const b = pathBounds(toPathGeometry(made.geom, 200, 100).subpaths)!;
      expect([b.x, b.y, b.w, b.h].every(Number.isFinite), prst).toBe(true);
    }
    expect(names.length).toBeGreaterThan(150);
    // The last few are drawn as a rectangle, with a note.
    expect(missing.filter(m => !/^chart|Tabs$|ArrowCallout$|^folderCorner$|^line|^custGeom$/.test(m))).toEqual([]);
  });

  it('converts preset adjustments', async () => {
    const { els } = await one([
      geom('roundRect', '<a:gd name="adj" fmla="val 25000"/>'), geom('triangle', '<a:gd name="adj" fmla="val 0"/>'), geom('pie', '<a:gd name="adj1" fmla="val 0"/><a:gd name="adj2" fmla="val 5400000"/>'),
    ].map((g, i) => sp({ id: i + 2, props: `${xfrm(0, 0, 100, 100)}${g}${fill('000000')}` })).join(''));
    const area = els.map(e => Math.abs(elementOutline(e).reduce((n, s) => n + signedArea(s), 0)));
    expect(area[0]).toBeCloseTo(10_000 - (4 - Math.PI) * 25 * 25, -1);
    expect(area[1]).toBeCloseTo(5000, 0);
    expect(area[2]).toBeCloseTo((Math.PI * 2500) / 4, -1);
  });

  it('reads custom geometry with guides, arcs and several paths', async () => {
    const custom = `<a:custGeom><a:avLst/><a:gdLst><a:gd name="half" fmla="*/ w 1 2"/></a:gdLst><a:rect l="half" t="0" r="r" b="b"/><a:pathLst>
      <a:path><a:moveTo><a:pt x="l" y="t"/></a:moveTo><a:lnTo><a:pt x="half" y="t"/></a:lnTo><a:lnTo><a:pt x="half" y="b"/></a:lnTo><a:lnTo><a:pt x="l" y="b"/></a:lnTo><a:close/></a:path>
      <a:path w="100" h="100"><a:moveTo><a:pt x="100" y="50"/></a:moveTo><a:arcTo wR="25" hR="25" stAng="0" swAng="21600000"/><a:close/></a:path></a:pathLst></a:custGeom>`;
    const { els: [el], codes } = await one(sp({ props: `${xfrm(0, 0, 200, 100)}${custom}${fill('000000')}`, body: `<a:bodyPr lIns="0" tIns="0" rIns="0" bIns="0"/>${para('x')}` })) as { els: ShapeElement[]; codes: string[] };
    expect(codes).toEqual([]);
    expect(el.geom).toMatchObject({ kind: 'path' });
    const [box, circle] = elementOutline(el);
    expect(pathBounds([box])).toEqual({ x: 0, y: 0, w: 100, h: 100 });
    expect(pathBounds([circle])!.w).toBeCloseTo(100, 1);
    expect(pathBounds([circle])!.x).toBeCloseTo(100, 1);
    expect(el.text!.padding).toEqual([0, 0, 0, 100]);
  });

  it('never mirrors text: the outline is mirrored instead', async () => {
    const g = geom('rtTriangle');
    const { els } = await one([
      sp({ props: `${xfrm(0, 0, 100, 100, 'flipH="1"')}${g}${fill('000000')}`, body: para('a') }), sp({ id: 3, props: `${xfrm(0, 0, 100, 100, 'flipV="1"')}${geom('rect')}${fill('000000')}`, body: para('b') }),
      sp({ id: 4, props: `${xfrm(0, 0, 100, 100, 'flipH="1"')}${g}${fill('000000')}` }),
    ].join(''));
    expect(els[0]).toMatchObject({ flipX: false, rotation: 0, geom: { kind: 'path' } });
    expect(els[1]).toMatchObject({ flipY: false, rotation: 180 });
    expect(els[2]).toMatchObject({ flipX: true });
    const corner = (i: number) => elementOutline(els[i])[0].nodes.map(n => `${Math.round(n.x)},${Math.round(n.y)}`).sort();
    expect(corner(0)).toEqual(corner(2));
  });
});

describe('lines', () => {
  const cxn = (prst: string, box: string, ln = '') => `<p:cxnSp><p:nvCxnSpPr><p:cNvPr id="9" name="Line"/><p:cNvCxnSpPr/><p:nvPr/></p:nvCxnSpPr><p:spPr>${box}${prst}<a:ln w="19050">${fill('000000')}${ln}</a:ln></p:spPr></p:cxnSp>`;

  it('gives connectors their real end points and heads', async () => {
    const { els } = await one([
      cxn(geom('straightConnector1'), xfrm(10, 20, 100, 50, 'flipV="1"'), '<a:headEnd type="oval"/><a:tailEnd type="triangle"/>'),
      cxn(geom('bentConnector3'), xfrm(0, 0, 200, 100)),
      cxn(geom('curvedConnector3', '<a:gd name="adj1" fmla="val 50000"/>'), xfrm(0, 0, 200, 100)),
      cxn(geom('bentConnector3', '<a:gd name="adj1" fmla="val 20000"/>'), xfrm(0, 0, 200, 100)),
      cxn(geom('line'), xfrm(5, 5, 100, 0)),
    ].join('')) as { els: LineElement[] };
    expect(els[0]).toMatchObject({ type: 'line', kind: 'straight', x: 10, y: 20, w: 100, h: 50, a: { x: 0, y: 50 }, b: { x: 100, y: 0 }, startHead: 'circle', endHead: 'triangle' });
    expect(els[1]).toMatchObject({ type: 'line', kind: 'elbow', a: { x: 0, y: 0 }, b: { x: 200, y: 100 } });
    expect(els[2]).toMatchObject({ kind: 'curve', c1: { x: 200, y: 0 }, c2: { x: 0, y: 100 } });
    expect(els[3]).toMatchObject({ type: 'shape', geom: { kind: 'path', subpaths: [{ closed: false, nodes: [{ x: 0, y: 0 }, { x: 40, y: 0 }, { x: 40, y: 100 }, { x: 200, y: 100 }] }] } });
    expect(els[4]).toMatchObject({ type: 'line', w: 100, h: 0 });
  });
});

describe('groups', () => {
  it('maps nested child coordinates and flips', async () => {
    const child = sp({ id: 5, name: 'Child', props: `<a:xfrm><a:off x="1000" y="1000"/><a:ext cx="500" cy="500"/></a:xfrm>${geom('rect')}<a:grpFill/>` });
    const inner = `<p:grpSp><p:nvGrpSpPr><p:cNvPr id="4" name="Inner"/><p:cNvGrpSpPr/><p:nvPr/></p:nvGrpSpPr><p:grpSpPr><a:xfrm flipH="1"><a:off x="1000" y="1000"/><a:ext cx="1000" cy="1000"/><a:chOff x="1000" y="1000"/><a:chExt cx="1000" cy="1000"/></a:xfrm></p:grpSpPr>${child}</p:grpSp>`;
    const outer = `<p:grpSp><p:nvGrpSpPr><p:cNvPr id="3" name="Outer"/><p:cNvGrpSpPr/><p:nvPr/></p:nvGrpSpPr><p:grpSpPr><a:xfrm rot="5400000"><a:off x="${100 * EMU}" y="${100 * EMU}"/><a:ext cx="${200 * EMU}" cy="${100 * EMU}"/><a:chOff x="0" y="0"/><a:chExt cx="2000" cy="2000"/></a:xfrm>${fill('ABCDEF')}</p:grpSpPr>${inner}</p:grpSp>`;
    const { els: [g] } = await one(outer) as { els: GroupElement[] };
    expect(g).toMatchObject({ type: 'group', name: 'Outer', x: 100, y: 100, w: 200, h: 100, rotation: 90 });
    const mid = g.children[0] as GroupElement;
    expect(mid).toMatchObject({ x: 100, y: 50, w: 100, h: 50, flipX: true });
    expect(mid.children[0]).toMatchObject({ name: 'Child', x: 0, y: 0, w: 50, h: 25, fill: solid('#abcdef') });
  });

  it('swaps the stretch for children lying on their side', async () => {
    const child = sp({ props: `<a:xfrm rot="5400000"><a:off x="25" y="25"/><a:ext cx="50" cy="50"/></a:xfrm>${geom('rect')}${fill('000000')}` });
    const { els: [g] } = await one(`<p:grpSp><p:nvGrpSpPr><p:cNvPr id="3" name="G"/><p:cNvGrpSpPr/><p:nvPr/></p:nvGrpSpPr><p:grpSpPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="${200 * EMU}" cy="${100 * EMU}"/><a:chOff x="0" y="0"/><a:chExt cx="100" cy="100"/></a:xfrm></p:grpSpPr>${child}</p:grpSp>`) as { els: GroupElement[] };
    expect(g.children[0]).toMatchObject({ rotation: 90, w: 50, h: 100, x: 75, y: 0 });
  });

  it('flattens groups nested deeper than a deck allows', async () => {
    let xml = sp({ props: `${xfrm(0, 0, 100, 100)}${geom('rect')}${fill('000000')}` });
    for (let i = 0; i < 14; i++) xml = `<p:grpSp><p:nvGrpSpPr><p:cNvPr id="${20 + i}" name="G${i}"/><p:cNvGrpSpPr/><p:nvPr/></p:nvGrpSpPr><p:grpSpPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="${100 * EMU}" cy="${100 * EMU}"/><a:chOff x="0" y="0"/><a:chExt cx="${100 * EMU}" cy="${100 * EMU}"/></a:xfrm></p:grpSpPr>${xml}</p:grpSp>`;
    const { els: [g] } = await one(xml);
    expect(pathBounds(elementOutline(g))).toEqual({ x: 0, y: 0, w: 100, h: 100 });
  });
});

describe('pictures', () => {
  const media = { parts: { 'ppt/media/image1.png': PNG, 'ppt/media/image2.emf': new Uint8Array([1, 0, 0, 0]), 'ppt/media/bad.png': PNG } };
  const relsOf = (target: string) => ({ slide: { rels: [{ id: 'rId5', type: 'image', target }] }, ...media });
  const pic = (inner: string, props = geom('rect')) => `<p:pic><p:nvPicPr><p:cNvPr id="7" name="Photo" descr="A cat"/><p:cNvPicPr/><p:nvPr/></p:nvPicPr><p:blipFill>${inner}</p:blipFill><p:spPr>${xfrm(0, 0, 300, 200)}${props}</p:spPr></p:pic>`;

  it('reads crop, mask, colour changes and alt text, and stores the file once', async () => {
    const shape = pic('<a:blip r:embed="rId5"><a:alphaModFix amt="40000"/><a:grayscl/><a:lum bright="20000" contrast="-10000"/></a:blip><a:srcRect l="10000" t="20000" r="30000" b="-10000"/><a:stretch><a:fillRect/></a:stretch>', geom('ellipse'));
    const { els, stored, deck } = await one(shape + shape, relsOf('../media/image1.png')) as { els: ImageElement[]; stored: unknown[]; deck: { assets: object } };
    expect(stored).toEqual([{ name: 'image1.png', type: 'image/png', size: PNG.length }]);
    expect(Object.keys(deck.assets)).toEqual([els[0].assetId]);
    expect(els[0]).toMatchObject({ type: 'image', alt: 'A cat', opacity: 0.4, mask: { preset: 'ellipse' }, filters: { grayscale: 1, brightness: 1.2, contrast: 0.9 } });
    expect(els[0].crop.x).toBeCloseTo(0.1, 9);
    expect(els[0].crop.y).toBeCloseTo(0.2, 9);
    expect(els[0].crop.w).toBeCloseTo(0.6, 9);
    expect(els[0].crop.h).toBeCloseTo(0.9, 9);
    expect(els[0].morphKey).not.toBe(els[1].morphKey);
  });

  it('shows a labelled place holder for what cannot be shown', async () => {
    const blip = '<a:blip r:embed="rId5"/><a:stretch/>';
    for (const [target, code, detail] of [['../media/image2.emf', 'picture-unsupported', 'EMF'], ['../media/bad.png', 'picture-unsupported', 'PNG'], ['../media/none.png', 'picture-missing', 'PNG']]) {
      const { els: [el], notes } = await one(pic(blip), relsOf(target));
      expect(el).toMatchObject({ type: 'shape', w: 300, h: 200, alt: 'A cat' });
      expect(notes).toEqual([{ slide: 1, code, detail }]);
    }
  });

  it('never follows a picture to the web', async () => {
    const { codes, stored } = await one(pic('<a:blip r:link="rId5"/><a:stretch/>'), { slide: { rels: [{ id: 'rId5', type: 'image', target: 'https://example.com/spy.png', external: true }] } });
    expect(codes).toContain('picture-linked');
    expect(stored).toEqual([]);
  });

  it('turns a picture fill without text into a picture, and keeps it as a fill with text', async () => {
    const props = `${xfrm(0, 0, 100, 100)}${geom('ellipse')}<a:blipFill><a:blip r:embed="rId5"/><a:stretch><a:fillRect l="-50000" r="-50000"/></a:stretch></a:blipFill>`;
    const { els } = await one(sp({ props }) + sp({ id: 3, props, body: para('x') }), relsOf('../media/image1.png')) as unknown as { els: [ImageElement, ShapeElement] };
    expect(els[0]).toMatchObject({ type: 'image', crop: { x: 0.25, y: 0, w: 0.5, h: 1 } });
    expect(els[1]).toMatchObject({ type: 'shape', fill: { type: 'image' } });
  });
});

describe('links', () => {
  const click = (inner: string) => sp({ props: `${xfrm(0, 0, 10, 10)}${geom('rect')}${fill('000000')}`, cNvPr: `<a:hlinkClick ${inner}/>` });

  it('keeps web, mail and slide links and drops the rest', async () => {
    const shapes = [click('r:id="w"'), click('r:id="m"'), click('r:id="j"'), click('r:id="s" action="ppaction://hlinksldjump"'), click('r:id="" action="ppaction://hlinkshowjump?jump=nextslide"'), click('r:id="f"')].join('');
    const { deck } = await read({
      slides: [{
        shapes, rels: [
          { id: 'w', type: 'hyperlink', target: 'https://example.com/a', external: true }, { id: 'm', type: 'hyperlink', target: 'mailto:a@example.com', external: true },
          { id: 'j', type: 'hyperlink', target: 'javascript:alert(1)', external: true }, { id: 'f', type: 'hyperlink', target: 'file:///etc/passwd', external: true }, { id: 's', type: 'slide', target: 'slide2.xml' },
        ],
      }, {}],
    });
    expect(deck.slides[0].elements.map(e => e.link)).toEqual([
      { type: 'url', url: 'https://example.com/a' }, { type: 'url', url: 'mailto:a@example.com' }, undefined, { type: 'slide', slideId: deck.slides[1].id }, { type: 'action', action: 'next' }, undefined,
    ]);
  });
});

it('skips a shape it cannot read and keeps the others', async () => {
  const good = (id: number) => sp({ id, name: `Good ${id}`, txBox: true, props: xfrm(0, 0, 100, 20), body: para('ok') });
  const { els } = await one(`${good(2)}<p:sp/><p:sp><p:spPr><a:xfrm><a:off/><a:ext cx="x"/></a:xfrm></p:spPr></p:sp>${good(3)}`);
  expect(els.map(e => e.name)).toEqual(['Good 2', 'Good 3']);
  expect((els[0] as TextElement).type).toBe('text');
});
