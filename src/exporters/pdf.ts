import { zlibSync } from 'fflate';
import type { Rect } from '../model/types';
import { multiply, type Mat } from '../model/transform';
import { rasterSize } from '../storage/raster';
import { lineWidth, type TextGlyph, type TextLine } from './textLayer';

/** 96 slide pixels are one inch, so a 1280 px slide becomes PowerPoint's 13.33 in page. */
const POINTS = 0.75;
/** Larger pages need a unit of their own. */
const MAX_SIDE = 14_400;

const ascii = new TextEncoder();
const num = (v: number, digits = 3): string => String(+v.toFixed(digits));
const hex = (v: number, digits: number): string => v.toString(16).padStart(digits, '0');
/** UTF-16, as PDF wants it */
const utf16 = (text: string): string => Array.from({ length: text.length }, (_, i) => hex(text.charCodeAt(i), 4)).join('');
/** An address may only hold plain characters. */
const address = (url: string): string => url.replace(/[^\x21-\x7e]+/g, s => Array.from(ascii.encode(s), b => `%${hex(b, 2).toUpperCase()}`).join('')).replace(/[\\()]/g, '\\$&');

/** One font without shapes. Every code stands for a grapheme cluster and has only a width. */
interface GhostFont { id: number; texts: string[]; widths: number[] }
const PER_FONT = 255;
/** Widths are rounded, in thousandths of the font size, so that a few empty shapes serve all codes. Each line is scaled to its real width anyway. */
const STEP = 50;

/**
 * Writes a PDF with one picture for each page, and over it the text, which cannot be seen but can be selected and found.
 * The text needs no font file: Type 3 fonts whose shapes are empty, with a table that says which characters a code means.
 */
export class PdfWriter {
  private parts: BlobPart[] = [];
  private length = 0;
  private offsets: number[] = [];
  private count = 0;
  private pages: number[] = [];
  private fonts: GhostFont[] = [];
  private codes = new Map<string, { font: number; code: number; width: number }>();
  private catalog = this.reserve();
  private tree = this.reserve();
  private fontList = this.reserve();
  private info = this.reserve();
  private unit: number;
  private size: { w: number; h: number };
  private title: string;

  constructor(size: { w: number; h: number }, title: string) {
    this.unit = Math.max(1, Math.ceil((Math.max(size.w, size.h) * POINTS) / MAX_SIDE));
    this.size = size;
    this.title = title;
    this.add('%PDF-1.7\n%\u00e2\u00e3\u00cf\u00d3\n');
  }

  /** `picture` is a JPEG. */
  async addPage(picture: Blob, text: TextLine[], links: { url: string; rect: Rect }[]): Promise<void> {
    const pixels = rasterSize(new Uint8Array(await picture.arrayBuffer()));
    if (!pixels) throw new Error('export-failed');
    const k = POINTS / this.unit, w = num(this.size.w * k), h = num(this.size.h * k);
    const image = this.stream(`/Type /XObject /Subtype /Image /Width ${pixels.w} /Height ${pixels.h} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode`, picture, picture.size);
    const content = this.flate(`q ${w} 0 0 ${h} 0 0 cm /P Do Q\n${text.length ? `BT 3 Tr\n${text.map(l => this.line(l, k)).join('')}ET\n` : ''}`);
    const notes = links.map(({ url, rect: r }) => {
      const box = [r.x * k, (this.size.h - r.y - r.h) * k, (r.x + r.w) * k, (this.size.h - r.y) * k].map(v => num(v)).join(' ');
      return `<< /Type /Annot /Subtype /Link /Rect [${box}] /Border [0 0 0] /A << /S /URI /URI (${address(url)}) >> >>`;
    });
    this.pages.push(this.object(`<< /Type /Page /Parent ${this.tree} 0 R /MediaBox [0 0 ${w} ${h}]${this.unit > 1 ? ` /UserUnit ${this.unit}` : ''} /Resources << /XObject << /P ${image} 0 R >> /Font ${this.fontList} 0 R >> /Contents ${content} 0 R${notes.length ? ` /Annots [${notes.join(' ')}]` : ''} >>`));
  }

  finish(): Blob {
    this.object(`<< ${this.fonts.map((f, i) => `/T${i} ${f.id} 0 R`).join(' ')} >>`, this.fontList);
    this.writeFonts();
    this.object(`<< /Type /Pages /Count ${this.pages.length} /Kids [${this.pages.map(id => `${id} 0 R`).join(' ')}] >>`, this.tree);
    this.object(`<< /Type /Catalog /Pages ${this.tree} 0 R >>`, this.catalog);
    const now = new Date().toISOString().replace(/\D/g, '').slice(0, 14);
    this.object(`<< /Title <feff${utf16(this.title)}> /Creator (Koo Mean Slide) /CreationDate (D:${now}Z) >>`, this.info);
    const start = this.length, rows = Array.from({ length: this.count }, (_, i) => `${String(this.offsets[i + 1]).padStart(10, '0')} 00000 n \n`);
    this.add(`xref\n0 ${this.count + 1}\n0000000000 65535 f \n${rows.join('')}trailer\n<< /Size ${this.count + 1} /Root ${this.catalog} 0 R /Info ${this.info} 0 R >>\nstartxref\n${start}\n%%EOF\n`);
    return new Blob(this.parts, { type: 'application/pdf' });
  }

  /* ---------------------------------------------------------------- text */

  private line(line: TextLine, k: number): string {
    const { size, spans } = line, page: Mat = [k, 0, 0, -k, 0, this.size.h * k];
    // Letters in a PDF grow upwards.
    let m = multiply(multiply(page, line.matrix), [1, 0, 0, -1, 0, 0]);
    // Words in a mirrored box are laid the right way round over their mirror image, or they would read backwards.
    if (m[0] * m[3] - m[1] * m[2] < 0) m = multiply(m, m[0] < 0 ? [-1, 0, 0, 1, lineWidth(line), 0] : [1, 0, 0, -1, 0, size * 0.7]);
    let out = `${m.slice(0, 4).map(v => num(v, 5)).join(' ')} ${num(m[4])} ${num(m[5])} Tm\n`, set = -1;
    for (const { glyphs, width } of spans) {
      const codes = glyphs.map(g => this.code(g)), natural = codes.reduce((n, c) => n + c.width, 0) * size / 1000;
      if (natural > 0) out += `${num((100 * width) / natural)} Tz\n`;
      for (let i = 0; i < codes.length;) {
        const { font } = codes[i];
        let bytes = '';
        for (; i < codes.length && codes[i].font === font; i++) bytes += hex(codes[i].code, 2);
        if (font !== set) out += `/T${set = font} ${num(size)} Tf\n`;
        out += `<${bytes}> Tj\n`;
      }
    }
    return out;
  }

  private code({ text, em }: TextGlyph) {
    let hit = this.codes.get(text);
    if (!hit) {
      let font = this.fonts[this.fonts.length - 1];
      if (!font || font.texts.length === PER_FONT) this.fonts.push(font = { id: this.reserve(), texts: [], widths: [] });
      const width = em > 0 ? Math.max(1, Math.round((em * 1000) / STEP)) * STEP : 0;
      this.codes.set(text, hit = { font: this.fonts.length - 1, code: font.texts.push(text), width });
      font.widths.push(width);
    }
    return hit;
  }

  private writeFonts(): void {
    const shapes = new Map<number, number>();
    for (const { widths } of this.fonts) for (const w of widths) {
      // Its box is all it has: viewers colour that when the text is selected.
      if (!shapes.has(w)) shapes.set(w, this.stream('', `${w} 0 0 -250 ${w} 900 d1`));
    }
    const names = [...shapes].map(([w, id]) => `/w${w} ${id} 0 R`).join(' ');
    // Preview and Safari read no text at all from a font that does not say how high it is.
    const about = this.object('<< /Type /FontDescriptor /FontName /Text /Flags 4 /ItalicAngle 0 /Ascent 900 /Descent -250 /CapHeight 700 /StemV 80 /FontBBox [0 -250 1000 900] >>');
    for (const { id, texts, widths } of this.fonts) {
      const rows = texts.map((t, i) => `<${hex(i + 1, 2)}> <${utf16(t)}>\n`);
      let map = '/CIDInit /ProcSet findresource begin\n12 dict begin\nbegincmap\n/CIDSystemInfo << /Registry (Adobe) /Ordering (UCS) /Supplement 0 >> def\n/CMapName /Adobe-Identity-UCS def\n/CMapType 2 def\n1 begincodespacerange\n<00> <ff>\nendcodespacerange\n';
      // No more than 100 at a time
      for (let i = 0; i < rows.length; i += 100) { const some = rows.slice(i, i + 100); map += `${some.length} beginbfchar\n${some.join('')}endbfchar\n`; }
      const unicode = this.flate(`${map}endcmap\nCMapName currentdict /CMap defineresource pop\nend\nend\n`);
      this.object(`<< /Type /Font /Subtype /Type3 /FontBBox [0 -250 1000 900] /FontMatrix [0.001 0 0 0.001 0 0] /Resources << >> /CharProcs << ${names} >> /Encoding << /Type /Encoding /Differences [1 ${widths.map(w => `/w${w}`).join(' ')}] >> /FirstChar 1 /LastChar ${texts.length} /Widths [${widths.join(' ')}] /ToUnicode ${unicode} 0 R /FontDescriptor ${about} 0 R >>`, id);
    }
  }

  /* ------------------------------------------------------------- objects */

  private reserve(): number { return ++this.count; }

  private add(part: string | Uint8Array<ArrayBuffer> | Blob): void {
    const bytes = typeof part === 'string' ? Uint8Array.from(part, c => c.charCodeAt(0)) : part;
    this.parts.push(bytes);
    this.length += bytes instanceof Blob ? bytes.size : bytes.length;
  }

  private object(body: string, id = this.reserve()): number {
    this.offsets[id] = this.length;
    this.add(`${id} 0 obj\n${body}\nendobj\n`);
    return id;
  }

  private stream(dict: string, data: string | Uint8Array<ArrayBuffer> | Blob, length = (data as string | Uint8Array).length): number {
    const id = this.reserve();
    this.offsets[id] = this.length;
    this.add(`${id} 0 obj\n<< ${dict} /Length ${length} >>\nstream\n`);
    this.add(data);
    this.add('\nendstream\nendobj\n');
    return id;
  }

  private flate(text: string): number { return this.stream('/Filter /FlateDecode', zlibSync(ascii.encode(text)) as Uint8Array<ArrayBuffer>); }
}
