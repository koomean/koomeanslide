/* Builds small PowerPoint packages by hand, so tests can state exactly what is in the file. */
import { encodePng } from '../src/importers/pdf/png';
import { strToU8, zipSync } from 'fflate';
import { importPptx } from '../src/importers/pptx';
import type { AssetMeta, Slide, SlideElement } from '../src/model/types';

/* happy-dom drops r:id when the element also has a plain id before it, as every p:sldId does. Browsers keep both.
   Putting the prefixed attribute first avoids that. */
class Parser extends DOMParser {
  override parseFromString(source: string, type: DOMParserSupportedType): Document {
    return super.parseFromString(source.replace(/(<[\w:]+)(\s[^<>]*?)\s(r:id="[^"]*")/g, '$1 $3$2'), type);
  }
}
globalThis.DOMParser = Parser;

const NS = 'xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main" xmlns:mc="http://schemas.openxmlformats.org/markup-compatibility/2006" xmlns:p14="http://schemas.microsoft.com/office/powerpoint/2010/main" xmlns:p15="http://schemas.microsoft.com/office/powerpoint/2012/main" xmlns:p159="http://schemas.microsoft.com/office/powerpoint/2015/09/main"';
const REL = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';
const HEAD = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>';

export interface RelSpec { id: string; type: string; target: string; external?: boolean }
const rels = (list: RelSpec[]) => `${HEAD}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${list
  .map(r => `<Relationship Id="${r.id}" Type="${r.type.includes('/') ? r.type : `${REL}/${r.type}`}" Target="${r.target}"${r.external ? ' TargetMode="External"' : ''}/>`).join('')}</Relationships>`;

export const tree = (shapes: string) => `<p:spTree><p:nvGrpSpPr><p:cNvPr id="1" name=""/><p:cNvGrpSpPr/><p:nvPr/></p:nvGrpSpPr><p:grpSpPr/>${shapes}</p:spTree>`;

export interface SlideSpec { shapes?: string; bg?: string; after?: string; attrs?: string; rels?: RelSpec[]; notes?: string }
export interface PackageSpec {
  slides: SlideSpec[];
  layout?: { shapes?: string; bg?: string; attrs?: string; rels?: RelSpec[] };
  master?: { shapes?: string; bg?: string; txStyles?: string; map?: string };
  colors?: string; fonts?: string; formats?: string;
  size?: [number, number];
  presentation?: string;
  parts?: Record<string, string | Uint8Array>;
}

const COLORS = '<a:dk1><a:srgbClr val="111111"/></a:dk1><a:lt1><a:srgbClr val="FFFFFF"/></a:lt1><a:dk2><a:srgbClr val="222244"/></a:dk2><a:lt2><a:srgbClr val="EEEEEE"/></a:lt2>'
  + '<a:accent1><a:srgbClr val="CC0000"/></a:accent1><a:accent2><a:srgbClr val="00AA00"/></a:accent2><a:accent3><a:srgbClr val="0000CC"/></a:accent3><a:accent4><a:srgbClr val="CCAA00"/></a:accent4>'
  + '<a:accent5><a:srgbClr val="00AAAA"/></a:accent5><a:accent6><a:srgbClr val="AA00AA"/></a:accent6><a:hlink><a:srgbClr val="0000FF"/></a:hlink><a:folHlink><a:srgbClr val="800080"/></a:folHlink>';
const FONTS = '<a:majorFont><a:latin typeface="Montserrat"/><a:ea typeface=""/><a:cs typeface=""/></a:majorFont><a:minorFont><a:latin typeface="Inter"/><a:ea typeface=""/><a:cs typeface=""/></a:minorFont>';
const PH = '<a:solidFill><a:schemeClr val="phClr"/></a:solidFill>';
const FORMATS = `<a:fillStyleLst>${PH}<a:gradFill><a:gsLst><a:gs pos="0"><a:schemeClr val="phClr"/></a:gs><a:gs pos="100000"><a:srgbClr val="000000"/></a:gs></a:gsLst><a:lin ang="5400000"/></a:gradFill>${PH}</a:fillStyleLst>`
  + `<a:lnStyleLst><a:ln w="6350">${PH}</a:ln><a:ln w="12700">${PH}</a:ln><a:ln w="19050">${PH}</a:ln></a:lnStyleLst>`
  + `<a:effectStyleLst><a:effectStyle><a:effectLst/></a:effectStyle><a:effectStyle><a:effectLst/></a:effectStyle><a:effectStyle><a:effectLst><a:outerShdw blurRad="57150" dist="19050" dir="5400000"><a:srgbClr val="000000"><a:alpha val="63000"/></a:srgbClr></a:outerShdw></a:effectLst></a:effectStyle></a:effectStyleLst>`
  + `<a:bgFillStyleLst>${PH}<a:solidFill><a:schemeClr val="phClr"><a:lumMod val="50000"/></a:schemeClr></a:solidFill>${PH}</a:bgFillStyleLst>`;

export function buildPackage(spec: PackageSpec): Blob {
  const [cx, cy] = spec.size ?? [12_192_000, 6_858_000];
  const { layout = {}, master = {} } = spec;
  const files: Record<string, string | Uint8Array> = {
    '[Content_Types].xml': `${HEAD}<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"/>`,
    '_rels/.rels': rels([{ id: 'rId1', type: 'officeDocument', target: 'ppt/presentation.xml' }]),
    'ppt/presentation.xml': `${HEAD}<p:presentation ${NS}><p:sldIdLst>${spec.slides.map((_, i) => `<p:sldId id="${256 + i}" r:id="rId${i + 1}"/>`).join('')}</p:sldIdLst><p:sldSz cx="${cx}" cy="${cy}"/>${spec.presentation ?? ''}</p:presentation>`,
    'ppt/_rels/presentation.xml.rels': rels(spec.slides.map((_, i) => ({ id: `rId${i + 1}`, type: 'slide', target: `slides/slide${i + 1}.xml` }))),
    'ppt/theme/theme1.xml': `${HEAD}<a:theme ${NS} name="Test theme"><a:themeElements><a:clrScheme name="c">${spec.colors ?? COLORS}</a:clrScheme><a:fontScheme name="f">${spec.fonts ?? FONTS}</a:fontScheme><a:fmtScheme name="s">${spec.formats ?? FORMATS}</a:fmtScheme></a:themeElements></a:theme>`,
    'ppt/slideMasters/slideMaster1.xml': `${HEAD}<p:sldMaster ${NS}><p:cSld>${master.bg ?? ''}${tree(master.shapes ?? '')}</p:cSld>${master.map ?? '<p:clrMap bg1="lt1" tx1="dk1" bg2="lt2" tx2="dk2" accent1="accent1" accent2="accent2" accent3="accent3" accent4="accent4" accent5="accent5" accent6="accent6" hlink="hlink" folHlink="folHlink"/>'}<p:txStyles>${master.txStyles ?? ''}</p:txStyles></p:sldMaster>`,
    'ppt/slideMasters/_rels/slideMaster1.xml.rels': rels([{ id: 'rId1', type: 'theme', target: '../theme/theme1.xml' }]),
    'ppt/slideLayouts/slideLayout1.xml': `${HEAD}<p:sldLayout ${NS} ${layout.attrs ?? ''}><p:cSld>${layout.bg ?? ''}${tree(layout.shapes ?? '')}</p:cSld></p:sldLayout>`,
    'ppt/slideLayouts/_rels/slideLayout1.xml.rels': rels([{ id: 'rId1', type: 'slideMaster', target: '../slideMasters/slideMaster1.xml' }, ...layout.rels ?? []]),
  };
  spec.slides.forEach((s, i) => {
    files[`ppt/slides/slide${i + 1}.xml`] = `${HEAD}<p:sld ${NS} ${s.attrs ?? ''}><p:cSld>${s.bg ?? ''}${tree(s.shapes ?? '')}</p:cSld>${s.after ?? ''}</p:sld>`;
    files[`ppt/slides/_rels/slide${i + 1}.xml.rels`] = rels([
      { id: 'rIdL', type: 'slideLayout', target: '../slideLayouts/slideLayout1.xml' }, ...(s.notes ? [{ id: 'rIdN', type: 'notesSlide', target: `../notesSlides/notesSlide${i + 1}.xml` }] : []), ...s.rels ?? [],
    ]);
    if (s.notes) files[`ppt/notesSlides/notesSlide${i + 1}.xml`] = `${HEAD}<p:notes ${NS}><p:cSld>${tree(`<p:sp><p:nvSpPr><p:cNvPr id="2" name="n"/><p:cNvSpPr/><p:nvPr><p:ph type="body" idx="1"/></p:nvPr></p:nvSpPr><p:spPr/><p:txBody>${s.notes}</p:txBody></p:sp>`)}</p:cSld></p:notes>`;
  });
  Object.assign(files, spec.parts);
  return zip(files);
}

export const zip = (files: Record<string, string | Uint8Array>): Blob =>
  new Blob([zipSync(Object.fromEntries(Object.entries(files).map(([k, v]) => [k, typeof v === 'string' ? strToU8(v) : v])), { level: 1 }).slice()]);

/* ------------------------------------------------------------ XML pieces */

export const EMU = 9525; // one slide px on a 16:9 slide
export const xfrm = (x: number, y: number, w: number, h: number, attrs = '', name = 'a:xfrm') =>
  `<${name} ${attrs}><a:off x="${Math.round(x * EMU)}" y="${Math.round(y * EMU)}"/><a:ext cx="${Math.round(w * EMU)}" cy="${Math.round(h * EMU)}"/></${name}>`;
export const fill = (hex: string) => `<a:solidFill><a:srgbClr val="${hex}"/></a:solidFill>`;
export const para = (text: string, rPr = '', pPr = '') => `<a:p>${pPr}<a:r><a:rPr lang="en-US" ${rPr.startsWith('<') ? `>${rPr}</a:rPr>` : `${rPr}/>`}<a:t>${text}</a:t></a:r></a:p>`;

export interface ShapeSpec { id?: number; name?: string; props?: string; ph?: string; body?: string; style?: string; txBox?: boolean; cNvPr?: string; tag?: string }
export const sp = (s: ShapeSpec) => `<p:${s.tag ?? 'sp'}><p:nvSpPr><p:cNvPr id="${s.id ?? 2}" name="${s.name ?? 'Shape'}">${s.cNvPr ?? ''}</p:cNvPr><p:cNvSpPr${s.txBox ? ' txBox="1"' : ''}/><p:nvPr>${s.ph ?? ''}</p:nvPr></p:nvSpPr><p:spPr>${s.props ?? ''}</p:spPr>${s.style ?? ''}${s.body ? `<p:txBody>${s.body.startsWith('<a:bodyPr') ? s.body : `<a:bodyPr/><a:lstStyle/>${s.body}`}</p:txBody>` : ''}</p:${s.tag ?? 'sp'}>`;
export const geom = (prst: string, av = '') => `<a:prstGeom prst="${prst}"><a:avLst>${av}</a:avLst></a:prstGeom>`;

/* --------------------------------------------------------------- running */

/** Remembers what was stored. Anything whose name starts with "bad" is refused. */
export function fakeStore() {
  const stored: { name?: string; type: string; size: number }[] = [];
  const addImage = async (file: Blob, name?: string): Promise<AssetMeta> => {
    if (name?.startsWith('bad')) throw new Error('unsupported');
    stored.push({ name, type: file.type, size: file.size });
    const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', await file.arrayBuffer()));
    return { id: [...digest].map(b => b.toString(16).padStart(2, '0')).join(''), kind: 'image', mime: file.type, name: name ?? '', size: file.size, w: 100, h: 50 };
  };
  return { stored, addImage };
}

export async function read(spec: PackageSpec) {
  const store = fakeStore();
  const { deck, notes } = await importPptx(buildPackage(spec), undefined, { addImage: store.addImage });
  return { deck, notes, stored: store.stored, slide: deck.slides[0] as Slide, els: deck.slides[0].elements as SlideElement[], codes: notes.map(n => n.code) };
}

export const one = async (shapes: string, more: Partial<PackageSpec> & { slide?: SlideSpec } = {}) => read({ ...more, slides: [{ ...more.slide, shapes }] });

/** 2 x 1 px PNG */
export const PNG = encodePng(new Uint8Array([255, 0, 0, 0, 0, 255]), 2, 1, 3);
