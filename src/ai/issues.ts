import type { Label } from '../ui/i18n';
import type { Issue } from './read';

/** What each remark means for the person, and what the assistant has to do about it. Remarks without `fix` are only news. */
export const ISSUES: Record<Issue['code'], { text: Label; fix?: string }> = {
  cut: { text: { en: 'The answer stops in the middle. Ask the AI for the rest and paste it below this one', th: 'คำตอบขาดกลางคัน ขอส่วนที่เหลือจาก AI แล้ววางต่อท้าย' }, fix: 'your answer broke off here. Send the rest as { "slides": [ … ] }, starting with this slide again.' },
  'no-content': { text: { en: 'Empty slides were left out', th: 'ตัดสไลด์ที่ไม่มีเนื้อหาออก' }, fix: 'this slide had no content, so it was left out.' },
  chart: { text: { en: 'A chart had no numbers in it', th: 'กราฟไม่มีตัวเลข' }, fix: 'the chart had no plain numbers. Give "chart" with "labels" and "values".' },
  'chart-value': { text: { en: 'Some values in a chart are not plain numbers in one unit, so the chart may be wrong or have gaps', th: 'ค่าบางตัวในกราฟไม่ใช่ตัวเลขล้วนหรือคนละหน่วยกัน กราฟจึงอาจผิดหรือขาดบางช่วง' }, fix: 'these chart values are not plain numbers in one unit. Give plain numbers, all in the same unit, and name it in "unit".' },
  'left-out': { text: { en: 'A chart or table was too large, so a part of it was left out', th: 'กราฟหรือตารางใหญ่เกินไป จึงตัดบางส่วนออก' }, fix: 'the chart or table was too large, so this part was left out. Give less, or divide it into several slides.' },
  quiz: { text: { en: 'A quiz does not say which choice is right', th: 'คำถามไม่ได้บอกว่าข้อไหนถูก' }, fix: 'it is not clear which choice is right. Give "answer" as the number of the right one, counted from 1.' },
  'unknown-field': { text: { en: 'Some of the content is not on the slides, because the AI put it where this app does not look', th: 'เนื้อหาบางส่วนไม่ได้อยู่บนสไลด์ เพราะ AI ใส่ไว้ในช่องที่แอปไม่รู้จัก' }, fix: 'the app does not know these fields here, so what they say is missing. Put it into the fields that the layout has.' },
  example: { text: { en: 'A single slide outside the whole set was taken for an example and left out', th: 'มีสไลด์เดี่ยวอยู่นอกชุดสไลด์ แอปถือว่าเป็นตัวอย่างจึงไม่ได้ใส่' } },
  table: { text: { en: 'A table had no rows in it', th: 'ตารางไม่มีข้อมูล' }, fix: 'the table had no rows. Give "table" with "head" and "rows".' },
  picture: { text: { en: 'A picture could not be read. Links to pictures on the web do not work', th: 'อ่านรูปไม่ได้ ลิงก์รูปจากเว็บใช้ไม่ได้' }, fix: 'the picture could not be read. Give complete SVG code in "svg", or only "describe". No links.' },
  icon: { text: { en: 'Unknown icons were left out', th: 'ตัดไอคอนที่ไม่รู้จักออก' }, fix: 'there is no such icon. Use a Lucide icon name.' },
  element: { text: { en: 'Something placed on the slide could not be drawn', th: 'มีชิ้นส่วนบนสไลด์ที่วาดไม่ได้' }, fix: 'an element could not be drawn. Check its fields.' },
  overlap: { text: { en: 'Words that the AI placed itself lie on each other or leave the slide', th: 'ข้อความที่ AI วางเองทับกันหรือล้นสไลด์' }, fix: 'this text lies on another one or leaves the slide. Move it, make it narrower or use fewer words.' },
  'picture-wanted': { text: { en: 'A photo is waiting for you to add it. In the editor, select its box and add a picture', th: 'รอให้คุณใส่รูปเอง ในหน้าแก้ไขให้เลือกกรอบแล้วเพิ่มรูป' } },
  photos: { text: { en: 'The photos come from the free library Wikimedia Commons, and the last slide names who made them. Look whether they fit before you present', th: 'รูปถ่ายมาจากคลังภาพฟรี Wikimedia Commons สไลด์สุดท้ายบอกชื่อผู้ถ่ายไว้แล้ว ดูก่อนนำเสนอว่ารูปตรงกับเนื้อหา' } },
  'photos-offline': { text: { en: 'The picture library could not be reached, so some photos are missing. Go online and look for them again', th: 'เชื่อมต่อคลังภาพไม่ได้ จึงยังขาดรูปถ่ายบางรูป ต่ออินเทอร์เน็ตแล้วหารูปอีกครั้ง' } },
  long: { text: { en: 'A slide holds more words than fit on it', th: 'มีสไลด์ที่ข้อความยาวเกินกว่าจะใส่ได้พอดี' }, fix: 'this slide has far more words than fit. Say it shorter, or divide it into several slides.' },
  split: { text: { en: 'Long slides were divided, so the text stays readable', th: 'แบ่งสไลด์ที่ยาวออก เพื่อให้ตัวหนังสือยังอ่านง่าย' } },
};

/** A message to paste into the chat, for the things the assistant can put right. Empty when there are none. */
export function fixMessage(issues: readonly Issue[]): string {
  const lines = issues.flatMap(({ slide, code, detail }) => { const { fix } = ISSUES[code]; return fix ? [`- Slide ${slide}${detail ? ` ("${detail.slice(0, 80)}")` : ''}: ${fix}`] : []; });
  if (!lines.length) return '';
  const rest = issues.some(i => i.code === 'cut');
  return `The app read your file, but found this:\n${lines.join('\n')}\n\n${rest ? 'Send only what is missing, in the same format.' : 'Correct it and send the complete file again, in the same format.'}`;
}
