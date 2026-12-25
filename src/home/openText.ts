import type { ImportNote, ImportNoteCode } from '../importers';
import { ISSUES } from '../ai/issues';
import type { Issue } from '../ai/read';
import { t, tl, type Label } from '../ui/i18n';

/* --------------------------------------------------------------- what kind */

export type FileKind = 'kslide' | 'pptx' | 'pdf' | 'ppt' | 'key' | 'odp' | 'gslides' | 'other';
const EXTENSIONS: Record<string, FileKind> = {
  kslide: 'kslide', pptx: 'pptx', ppsx: 'pptx', potx: 'pptx', pptm: 'pptx', pdf: 'pdf', ppt: 'ppt', pps: 'ppt', pot: 'ppt', key: 'key', odp: 'odp', gslides: 'gslides',
};
export const extensionOf = (name: string): string => /\.([a-z0-9]+)$/i.exec(name)?.[1].toLowerCase() ?? '';
/** The name without its ending, for a deck that carries no title of its own. */
export const titleOf = (name: string): string => name.replace(/\.[a-z0-9]{1,8}$/i, '').replace(/[_]+/g, ' ').trim();

/** Goes by the ending first. Files whose ending was lost or changed are recognised by how they begin. */
export async function kindOf(file: File): Promise<FileKind> {
  const known = EXTENSIONS[extensionOf(file.name)];
  if (known) return known;
  const head = new Uint8Array(await file.slice(0, 4096).arrayBuffer().catch(() => new ArrayBuffer(0)));
  const text = new TextDecoder('latin1').decode(head);
  if (text.includes('%PDF-')) return 'pdf';
  if (text.startsWith('PK')) return /\[Content_Types\]\.xml|ppt\//.test(text) ? 'pptx' : 'kslide';
  if (text.startsWith('\u00D0\u00CF\u0011\u00E0')) return 'ppt';
  if (/"(slides|layout)"\s*:|"kslide/.test(text)) return 'kslide'; // written by an assistant and saved under another name
  return 'other';
}

/* ---------------------------------------------------------------- problems */

export interface Problem { title: string; body: string }

/** How to turn a file of another app into one that can be opened here. */
export function guidance(kind: FileKind, name: string): Problem | null {
  switch (kind) {
    case 'ppt': return { title: t('Save it as .pptx first', 'บันทึกเป็น .pptx ก่อน'), body: t('“{name}” uses PowerPoint’s old format. Open it in PowerPoint, choose File > Save As, pick PowerPoint Presentation (.pptx), then open the new file here.', '“{name}” เป็นรูปแบบเก่าของ PowerPoint เปิดไฟล์ใน PowerPoint เลือก ไฟล์ > บันทึกเป็น แล้วเลือก งานนำเสนอ PowerPoint (.pptx) จากนั้นนำไฟล์ใหม่มาเปิดที่นี่', { name }) };
    case 'key': return { title: t('Export it from Keynote first', 'ส่งออกจาก Keynote ก่อน'), body: t('Keynote files can only be read by Keynote. Open “{name}” there, choose File > Export To > PowerPoint, then open the .pptx file here.', 'ไฟล์ Keynote เปิดได้ใน Keynote เท่านั้น เปิด “{name}” แล้วเลือก ไฟล์ > ส่งออกเป็น > PowerPoint จากนั้นนำไฟล์ .pptx มาเปิดที่นี่', { name }) };
    case 'odp': return { title: t('Save it as .pptx first', 'บันทึกเป็น .pptx ก่อน'), body: t('Open “{name}” in LibreOffice, choose File > Save As, pick PowerPoint (.pptx), then open the new file here.', 'เปิด “{name}” ใน LibreOffice เลือก ไฟล์ > บันทึกเป็น แล้วเลือก PowerPoint (.pptx) จากนั้นนำไฟล์ใหม่มาเปิดที่นี่', { name }) };
    case 'gslides': return { title: t('Download the slides first', 'ดาวน์โหลดสไลด์ก่อน'), body: t('“{name}” is only a link to Google Slides. Open it there, choose File > Download > Microsoft PowerPoint (.pptx), then open that file here.', '“{name}” เป็นเพียงลิงก์ไปยัง Google สไลด์ เปิดที่นั่น เลือก ไฟล์ > ดาวน์โหลด > Microsoft PowerPoint (.pptx) แล้วนำไฟล์นั้นมาเปิดที่นี่', { name }) };
    case 'other': return { title: t('This type of file cannot be opened', 'เปิดไฟล์ชนิดนี้ไม่ได้'), body: t('“{name}” is not a presentation. Choose a .kslide, .pptx or .pdf file. Pictures can be added inside a presentation.', '“{name}” ไม่ใช่งานนำเสนอ เลือกไฟล์ .kslide, .pptx หรือ .pdf ส่วนรูปภาพให้เพิ่มจากในงานนำเสนอ', { name }) };
    default: return null;
  }
}

const PROBLEMS: Record<string, [Label, Label]> = {
  'not-a-pptx': [{ en: 'This is not a PowerPoint file', th: 'ไฟล์นี้ไม่ใช่ไฟล์ PowerPoint' }, { en: '“{name}” ends in .pptx but has something else inside. Save it again as .pptx in PowerPoint, then try again.', th: '“{name}” ลงท้ายด้วย .pptx แต่ข้างในเป็นอย่างอื่น บันทึกเป็น .pptx อีกครั้งใน PowerPoint แล้วลองใหม่' }],
  'not-a-pdf': [{ en: 'This is not a PDF', th: 'ไฟล์นี้ไม่ใช่ PDF' }, { en: '“{name}” ends in .pdf but has something else inside. Export it as a PDF again, then try again.', th: '“{name}” ลงท้ายด้วย .pdf แต่ข้างในเป็นอย่างอื่น ส่งออกเป็น PDF อีกครั้งแล้วลองใหม่' }],
  encrypted: [{ en: 'This file is locked', th: 'ไฟล์นี้ถูกล็อก' }, { en: '“{name}” needs a password. Remove the password in the app that made it, then open it here.', th: '“{name}” ต้องใช้รหัสผ่าน เอารหัสผ่านออกในแอปที่สร้างไฟล์ แล้วนำมาเปิดที่นี่' }],
  empty: [{ en: 'There are no slides in it', th: 'ไม่มีสไลด์ในไฟล์นี้' }, { en: '“{name}” opened, but it has no slides or pages. Check that it is the right file.', th: 'เปิด “{name}” ได้ แต่ไม่มีสไลด์หรือหน้าใด ๆ ตรวจดูว่าเป็นไฟล์ที่ต้องการหรือไม่' }],
  'too-large': [{ en: 'This file is too large', th: 'ไฟล์นี้ใหญ่เกินไป' }, { en: '“{name}” holds more than this app can open. Make its pictures smaller or split it into two files, then try again.', th: '“{name}” มีข้อมูลมากเกินกว่าที่แอปนี้จะเปิดได้ ลดขนาดรูปหรือแบ่งเป็นสองไฟล์ แล้วลองใหม่' }],
  damaged: [{ en: 'This file is damaged', th: 'ไฟล์นี้เสียหาย' }, { en: 'Part of “{name}” is missing or broken. Download or copy it again, then try again.', th: 'ข้อมูลบางส่วนของ “{name}” หายหรือเสียหาย ดาวน์โหลดหรือคัดลอกไฟล์อีกครั้งแล้วลองใหม่' }],
  'not-a-deck': [{ en: 'This is not a Koo Mean Slide file', th: 'ไฟล์นี้ไม่ใช่ไฟล์ Koo Mean Slide' }, { en: '“{name}” has no presentation inside. Choose a file that was downloaded from this app.', th: 'ไม่มีงานนำเสนออยู่ใน “{name}” เลือกไฟล์ที่ดาวน์โหลดจากแอปนี้' }],
  'newer-version': [{ en: 'This file needs a newer version', th: 'ไฟล์นี้ต้องใช้เวอร์ชันที่ใหม่กว่า' }, { en: '“{name}” was made with a newer version of Koo Mean Slide. Reload this page to update, then open it again.', th: '“{name}” สร้างด้วย Koo Mean Slide เวอร์ชันที่ใหม่กว่า โหลดหน้านี้ใหม่เพื่ออัปเดต แล้วเปิดอีกครั้ง' }],
  'too-deep': [{ en: 'Its groups are nested too deeply', th: 'กลุ่มซ้อนกันลึกเกินไป' }, { en: '“{name}” has groups inside groups beyond what this app can show. Ungroup some of them in the app that made it, then try again.', th: '“{name}” มีกลุ่มซ้อนในกลุ่มมากเกินกว่าที่แอปนี้จะแสดงได้ ยกเลิกกลุ่มบางส่วนในแอปที่สร้างไฟล์ แล้วลองใหม่' }],
  unsafe: [{ en: 'This file was not opened', th: 'ไม่ได้เปิดไฟล์นี้' }, { en: '“{name}” contains something that a real presentation never has, so it was stopped. Ask the sender for a new copy.', th: 'ใน “{name}” มีสิ่งที่งานนำเสนอจริงไม่มี จึงหยุดไว้ก่อน ขอไฟล์ใหม่จากผู้ส่ง' }],
  'unsupported-type': [{ en: 'A picture in it cannot be read', th: 'อ่านรูปในไฟล์นี้ไม่ได้' }, { en: '“{name}” holds a picture or font of a type this browser does not know. Try another browser, or replace that picture and save the file again.', th: '“{name}” มีรูปหรือฟอนต์ชนิดที่เบราว์เซอร์นี้ไม่รู้จัก ลองใช้เบราว์เซอร์อื่น หรือเปลี่ยนรูปนั้นแล้วบันทึกไฟล์ใหม่' }],
  'too-complex': [{ en: 'A picture in it is too complex', th: 'รูปในไฟล์นี้ซับซ้อนเกินไป' }, { en: '“{name}” holds a drawing with so many parts that it would hold up the browser. Simplify it or save it as PNG, then try again.', th: '“{name}” มีภาพวาดที่มีชิ้นส่วนมากจนทำให้เบราว์เซอร์ค้างได้ ลดรายละเอียดหรือบันทึกเป็น PNG แล้วลองใหม่' }],
  quota: [{ en: 'This device is full', th: 'พื้นที่ในเครื่องเต็ม' }, { en: '“{name}” could not be saved. Delete presentations you no longer need, empty the bin, then try again.', th: 'บันทึก “{name}” ไม่ได้ ลบงานที่ไม่ใช้แล้วและล้างถังขยะ จากนั้นลองใหม่' }],
  unavailable: [{ en: 'This browser does not allow saving', th: 'เบราว์เซอร์นี้ไม่อนุญาตให้บันทึก' }, { en: '“{name}” could not be saved here. Leave private browsing or allow this site to store data, then try again.', th: 'บันทึก “{name}” ไม่ได้ ออกจากโหมดไม่ระบุตัวตนหรืออนุญาตให้เว็บนี้เก็บข้อมูล แล้วลองใหม่' }],
};
export const PROBLEM_CODES = Object.keys(PROBLEMS);

/** Says what went wrong and what to do, for anything that opening a file can throw. */
export function problemOf(error: unknown, name: string): Problem {
  const code = (error as { code?: unknown } | null)?.code, known = typeof code === 'string' && Object.hasOwn(PROBLEMS, code) ? PROBLEMS[code] : undefined;
  if (known) return { title: tl(known[0]), body: t(known[1].en, known[1].th, { name }) };
  // A failed chunk or worker download looks the same as any other error, and being offline is the usual reason.
  if (typeof navigator !== 'undefined' && navigator.onLine === false) return { title: t('You are offline', 'ไม่ได้เชื่อมต่ออินเทอร์เน็ต'), body: t('The part of the app that opens this type of file has not been downloaded yet. Connect once, then try again.', 'ส่วนของแอปที่ใช้เปิดไฟล์ชนิดนี้ยังไม่ได้ดาวน์โหลด เชื่อมต่ออินเทอร์เน็ตสักครั้งแล้วลองใหม่') };
  return { title: t('This file could not be opened', 'เปิดไฟล์นี้ไม่ได้'), body: t('Something went wrong while reading “{name}”. Try again. If it keeps happening, save the file again in the app that made it.', 'เกิดปัญหาระหว่างอ่าน “{name}” ลองอีกครั้ง ถ้ายังเปิดไม่ได้ ให้บันทึกไฟล์ใหม่จากแอปที่สร้าง', { name }) };
}

/* ------------------------------------------------------------ import notes */

type Part = 'text' | 'pictures' | 'shapes' | 'motion' | 'objects' | 'slides';
const PARTS: Record<Part, Label> = {
  slides: { en: 'Slides', th: 'สไลด์' }, text: { en: 'Text and fonts', th: 'ข้อความและฟอนต์' }, pictures: { en: 'Pictures and media', th: 'รูปภาพและสื่อ' },
  objects: { en: 'Charts and objects', th: 'แผนภูมิและวัตถุ' }, shapes: { en: 'Shapes and effects', th: 'รูปทรงและเอฟเฟกต์' }, motion: { en: 'Animation', th: 'แอนิเมชัน' },
};
const NOTES: Record<ImportNoteCode, [part: Part, en: string, th: string]> = {
  'font-replaced': ['text', 'Fonts that are not available here were replaced with similar ones', 'ฟอนต์ที่ไม่มีที่นี่ถูกแทนด้วยฟอนต์ที่ใกล้เคียง'],
  'embedded-font': ['text', 'Fonts stored inside the file could not be used. You can upload them in the editor', 'ใช้ฟอนต์ที่ฝังมาในไฟล์ไม่ได้ อัปโหลดเองได้ในหน้าแก้ไข'],
  'text-vertical': ['text', 'Vertical text now runs across', 'ข้อความแนวตั้งเปลี่ยนเป็นแนวนอน'],
  'text-columns': ['text', 'Text in columns became a single column', 'ข้อความหลายคอลัมน์กลายเป็นคอลัมน์เดียว'],
  'text-link': ['text', 'Links on single words were removed. Links on whole objects are kept', 'ลิงก์บนคำบางคำถูกตัดออก ส่วนลิงก์บนวัตถุทั้งชิ้นยังอยู่'],
  'text-warp': ['text', 'WordArt shapes were straightened or turned into a similar curve', 'ข้อความอักษรศิลป์ถูกทำให้ตรงหรือเปลี่ยนเป็นเส้นโค้งที่ใกล้เคียง'],
  'bullet-picture': ['text', 'Picture bullets became round bullets', 'สัญลักษณ์แสดงหัวข้อแบบรูปภาพเปลี่ยนเป็นจุดกลม'],
  'picture-unsupported': ['pictures', 'Pictures of a type that browsers cannot show were left out', 'รูปชนิดที่เบราว์เซอร์แสดงไม่ได้ถูกตัดออก'],
  'picture-complex': ['pictures', 'Pictures that are damaged or would hold up the browser were left out. Save them as PNG and add them again', 'รูปที่ไฟล์เสียหรือซับซ้อนจนทำให้เบราว์เซอร์ค้างถูกตัดออก บันทึกเป็น PNG แล้วเพิ่มใหม่ได้'],
  'picture-missing': ['pictures', 'Pictures were missing from the file', 'มีรูปที่หายไปจากไฟล์'],
  'picture-linked': ['pictures', 'Pictures stored elsewhere were left out, because only a link was in the file', 'รูปที่เก็บไว้ที่อื่นถูกตัดออก เพราะในไฟล์มีเพียงลิงก์'],
  'picture-effect': ['pictures', 'Colour or artistic effects on pictures were left out', 'เอฟเฟกต์สีหรือเอฟเฟกต์ศิลปะบนรูปถูกตัดออก'],
  media: ['pictures', 'Sound and video became still pictures', 'เสียงและวิดีโอกลายเป็นภาพนิ่ง'],
  chart: ['objects', 'Charts could not be read and were left out', 'อ่านแผนภูมิไม่ได้จึงตัดออก'],
  'chart-drawn': ['objects', 'Charts became shapes. You can restyle them, but not edit their data', 'แผนภูมิกลายเป็นรูปทรง ปรับหน้าตาได้ แต่แก้ข้อมูลไม่ได้'],
  smartart: ['objects', 'SmartArt became plain shapes or was left out', 'SmartArt กลายเป็นรูปทรงธรรมดาหรือถูกตัดออก'],
  'ole-object': ['objects', 'Objects from other apps, such as spreadsheets, became pictures or were left out', 'วัตถุจากแอปอื่น เช่น ตารางคำนวณ กลายเป็นรูปภาพหรือถูกตัดออก'],
  'content-unsupported': ['objects', 'Some content has no match here and was left out', 'เนื้อหาบางอย่างไม่มีสิ่งเทียบเท่าที่นี่จึงตัดออก'],
  'item-skipped': ['objects', 'Items that could not be read were left out', 'รายการที่อ่านไม่ได้ถูกตัดออก'],
  'pattern-fill': ['shapes', 'Pattern fills became plain colours', 'พื้นแบบลวดลายเปลี่ยนเป็นสีพื้น'],
  'effect-simplified': ['shapes', 'Some shadows, glows and 3D effects were simplified', 'เงา แสงเรือง และเอฟเฟกต์ 3 มิติบางอย่างถูกทำให้เรียบง่ายขึ้น'],
  'line-style': ['shapes', 'Compound or unusual lines became plain lines', 'เส้นแบบซ้อนหรือแบบพิเศษเปลี่ยนเป็นเส้นธรรมดา'],
  'shape-simplified': ['shapes', 'Some shapes were replaced with simpler ones', 'รูปทรงบางแบบถูกแทนด้วยแบบที่เรียบง่ายกว่า'],
  'animation-replaced': ['motion', 'Animations were replaced with the closest effect here', 'แอนิเมชันถูกแทนด้วยเอฟเฟกต์ที่ใกล้เคียงที่สุดที่นี่'],
  'animation-skipped': ['motion', 'Animations without a match were removed', 'แอนิเมชันที่ไม่มีสิ่งเทียบเท่าถูกตัดออก'],
  'paragraph-build': ['motion', 'Text that appeared in parts may now appear in a different order or all at once', 'ข้อความที่ค่อย ๆ ขึ้นทีละส่วนอาจขึ้นในลำดับอื่นหรือขึ้นพร้อมกัน'],
  'transition-replaced': ['motion', 'Slide transitions were replaced with the closest one here', 'การเปลี่ยนสไลด์ถูกแทนด้วยแบบที่ใกล้เคียงที่สุดที่นี่'],
  'slide-skipped': ['slides', 'Slides that could not be read were left out', 'สไลด์ที่อ่านไม่ได้ถูกตัดออก'],
  'slides-limit': ['slides', 'Only the first 500 slides were opened', 'เปิดได้เฉพาะ 500 สไลด์แรก'],
  'elements-limit': ['slides', 'Slides with a very large number of objects were cut short', 'สไลด์ที่มีวัตถุจำนวนมากถูกตัดให้น้อยลง'],
  'vector-background': ['slides', 'Drawings with too much detail to edit became the background picture', 'ภาพลายเส้นที่ละเอียดเกินกว่าจะแก้ไขได้กลายเป็นภาพพื้นหลัง'],
  'page-as-picture': ['slides', 'Pages with nothing to edit, such as scans, became pictures', 'หน้าที่ไม่มีอะไรให้แก้ไข เช่น หน้าที่สแกนมา กลายเป็นรูปภาพ'],
};
const ORDER: Part[] = ['slides', 'text', 'pictures', 'objects', 'shapes', 'motion'];

/** 1, 2, 3, 7 reads as "1–3, 7". Long lists end with how many more there are. */
export function slideRanges(slides: readonly number[], most = 8): string {
  const sorted = [...new Set(slides)].sort((a, b) => a - b), ranges: [number, number][] = [];
  for (const n of sorted) { const last = ranges.at(-1); if (last && n === last[1] + 1) last[1] = n; else ranges.push([n, n]); }
  const text = ranges.slice(0, most).map(([a, b]) => (a === b ? `${a}` : b === a + 1 ? `${a}, ${b}` : `${a}–${b}`)).join(', '), rest = ranges.slice(most).reduce((n, [a, b]) => n + b - a + 1, 0);
  return rest ? t('{text} and {rest} more', '{text} และอีก {rest} สไลด์', { text, rest }) : text;
}

export interface NoteLine { code: string; text: string; details: string[]; where: string }
export interface NoteGroup { title: string; lines: NoteLine[] }

/** One line for each kind of change, with the names it concerns and the slides it is on. */
export function groupNotes(notes: readonly ImportNote[], total: number): NoteGroup[] {
  const byCode = new Map<string, ImportNote[]>();
  for (const note of notes) { const list = byCode.get(note.code); if (list) list.push(note); else byCode.set(note.code, [note]); }
  const groups = new Map<Part, NoteLine[]>();
  for (const [code, list] of byCode) {
    const [part, en, th] = NOTES[code as ImportNoteCode] ?? (Object.hasOwn(ISSUES, code) ? ['slides', ISSUES[code as Issue['code']].text.en, ISSUES[code as Issue['code']].text.th] as const : ['objects', 'Something in the file was simplified', 'มีบางอย่างในไฟล์ถูกทำให้เรียบง่ายขึ้น'] as const);
    const slides = [...new Set(list.map(n => n.slide).filter(n => n > 0))];
    const where = !slides.length ? '' : total > 1 && slides.length === total ? t('All slides', 'ทุกสไลด์') : slides.length === 1 ? t('Slide {n}', 'สไลด์ {n}', { n: slides[0] }) : t('Slides {n}', 'สไลด์ {n}', { n: slideRanges(slides) });
    const line: NoteLine = { code, text: t(en, th), details: [...new Set(list.flatMap(n => (n.detail ? [n.detail] : [])))], where };
    groups.set(part, [...(groups.get(part) ?? []), line]);
  }
  return ORDER.flatMap(part => { const lines = groups.get(part); return lines ? [{ title: tl(PARTS[part]), lines }] : []; });
}

/** The list as plain text, to keep or to send to whoever made the file. */
export const notesAsText = (title: string, groups: NoteGroup[]): string =>
  [title, ...groups.flatMap(g => ['', g.title, ...g.lines.map(l => `- ${l.text}${l.details.length ? ` (${l.details.join('; ')})` : ''}${l.where ? `. ${l.where}` : ''}`)])].join('\n');
