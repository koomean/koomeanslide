import type { Slide } from '../model/types';
import type { Photo } from './photos';
import { across, type Sheet } from './sheet';
import type { Style } from './styles';

export interface Credit { slides: number[]; photo: Photo }

const ON_ONE = 26;
/** Free licences ask that the maker of a photo is named where it is shown. The names lead to the page of the photo. */
export function creditSlides(credits: Credit[], sheet: () => Sheet, style: Style, thai: boolean): Slide[] {
  const parts = Array.from({ length: Math.ceil(credits.length / ON_ONE) }, (_, i) => credits.slice(i * ON_ONE, (i + 1) * ON_ONE));
  return parts.map(part => {
    const s = sheet(), { back, ink, soft, mark, room } = style.draw(s, 'page', 0), title = thai ? 'ที่มาของรูปภาพ' : 'Picture credits';
    const head = s.say(title, room.x, room.y, room.w, { font: '@heading', size: 38, weight: style.weight, color: ink, lh: 1.28 });
    const under = s.say(thai ? 'รูปถ่ายจาก Wikimedia Commons คลังภาพที่ใช้ได้ฟรี' : 'Photos from Wikimedia Commons, the free media library', room.x, room.y + head.h + 4, room.w, { size: 19, color: soft });
    const top = room.y + head.h + under.h + 28, cols = part.length > 8 ? across(room, 2, 48) : [room], half = Math.ceil(part.length / cols.length), each = Math.min(52, (room.y + room.h - top) / half);
    const rows = part.map(({ slides, photo }) => ({ at: slides.join(', '), url: photo.page, words: [photo.title, photo.by, photo.licence].filter(Boolean).join(' · ') })), numbers = Math.max(...rows.map(r => s.width(r.at, { size: 18, weight: 700 }))) + 16;
    const size = s.fit(rows.map(r => ({ words: r.words, w: cols[0].w - numbers, h: each - 4 })), { lh: 1.25 }, 19, 12);
    rows.forEach((r, i) => {
      const c = cols[Math.floor(i / half)], y = top + (i % half) * each;
      s.say(r.at, c.x, y, numbers, { size: Math.min(18, size), weight: 700, color: s.legible(mark, '@bg'), lh: 1.25 });
      s.say(r.words, c.x + numbers, y, c.w - numbers, { size, color: ink, lh: 1.25 }, each - 4).link = { type: 'url', url: r.url };
    });
    return s.slide({ back, name: title, notes: rows.map(r => `${r.at}: ${r.words}\n${r.url}`).join('\n') });
  });
}
