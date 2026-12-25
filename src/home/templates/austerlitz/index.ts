import type { Deck, Slide } from '../../../model/types';
import { deckOf, dice, lin, LOOP, MORPH, Page, rad, t, ink } from '../kit';
import { mapped, Field, WHOLE, type Camera } from './army';
import { cover, losses } from './frame';
import { Hud } from './hud';
import { ALLIED, FRENCH, names, terrain, theme } from './map';

/** The centre, close up: the heights fill the slide and the panel stays clear of the fighting. */
const HEIGHTS: Camera = { x: 650, y: 300, atX: 600, atY: 350, k: 1.9, unit: 1.6 };

function armies(): Field {
  const f = new Field();
  f.raise('lannes', 5, FRENCH, 'foot', [398, 152], 0); f.raise('murat', 5, FRENCH, 'horse', [346, 172], 0, 24); f.raise('bernadotte', 4, FRENCH, 'foot', [366, 262], 0); f.raise('guard', 5, FRENCH, ['guard', 'guard', 'guard', 'horse', 'guard'], [262, 246], 0);
  f.raise('vandamme', 4, FRENCH, 'foot', [408, 284], 0); f.raise('sthilaire', 4, FRENCH, 'foot', [386, 356], 0); f.raise('legrand', 4, FRENCH, 'foot', [384, 508], 0, 46); f.raise('davout', 5, FRENCH, ['horse', 'foot', 'foot', 'foot', 'foot'], [72, 640], 0, 22);
  f.raise('bagration', 5, ALLIED, ['horse', 'foot', 'foot', 'foot', 'horse'], [784, 128], 180); f.raise('constantine', 4, ALLIED, ['guard', 'guard', 'guard', 'horse'], [884, 206], 180); f.raise('liechtenstein', 5, ALLIED, 'horse', [752, 428], 180);
  f.raise('kollowrat', 5, ALLIED, 'foot', [716, 322], 180); f.raise('przyb', 4, ALLIED, 'foot', [648, 400], 180); f.raise('langeron', 4, ALLIED, 'foot', [644, 492], 180); f.raise('dokhturov', 5, ALLIED, 'foot', [696, 548], 180, 22); f.raise('kienmayer', 3, ALLIED, 'horse', [612, 588], 180);
  return f;
}

function ground(p: Page, cam: Camera): void { mapped(p, cam, 'ground', terrain); }
function labels(p: Page, cam: Camera): void { mapped(p, cam, 'names', names); }

const FOG = [[452, 120, 120, 60], [410, 210, 130, 74], [470, 262, 120, 66], [404, 330, 140, 84], [470, 390, 110, 70], [404, 452, 128, 74], [462, 520, 124, 72], [412, 592, 132, 70], [500, 650, 140, 52]] as const;

function morning(f: Field): Slide {
  const p = new Page(theme);
  ground(p, WHOLE); f.deploy(p, WHOLE);
  const fog = FOG.map(([x, y, rx, ry], i) => {
    const bank = p.dot(x, y, rx, rad(0.5, 0.5, 0.5, [0, '#fdfefef5'], [0.5, '#fafcfcd0'], [1, '#f6f9f900']), {}, undefined, ry);
    p.keys(bank, { x: [[0, 0], [0.5, i % 2 ? 26 : -24, 'sineInOut'], [1, 0, 'sineInOut']] }, { ms: 7000 + i * 600, repeat: LOOP });
    return bank;
  });
  labels(p, WHOLE);
  const hud = new Hud(p, 7 * 60, t('Fog in the valley', 'หมอกเต็มหุบเขา'), t('The Allies hold the heights. They see a weak French right wing, and Napoleon wants them to.', 'สัมพันธมิตรอยู่บนที่สูง มองเห็นปีกขวาฝรั่งเศสที่บอบบาง ตรงตามที่นโปเลียนต้องการ'));

  // First click: the Allied left walks down into the trap while everyone else shifts.
  f.arrow([[640, 470], [580, 500], [540, 540], [486, 552]], ALLIED, { on: 'click' });
  const down = p.animations.at(-1)!, a = { on: down };
  hud.phase(down, { until: 8 * 60 + 30, ms: 9000, title: t('The Allies take the bait', 'สัมพันธมิตรติดกับ'), text: t('Four columns leave the heights for Telnitz and Sokolnitz. The French right gives ground slowly, and Davout arrives after a forced march.', 'กำลังสี่ขบวนทิ้งที่สูงลงไปเทลนิทซ์กับโซโคลนิทซ์ ปีกขวาฝรั่งเศสค่อย ๆ ถอย แล้วดาวูก็มาถึงหลังเร่งเดินทัพ') });
  f.march('kienmayer', { ...a, to: [474, 618], face: 180, ms: 5200 }); f.march('dokhturov', { ...a, to: [488, 548], face: 180, via: [[590, 572]], ms: 7200, delay: 300, gap: 21 });
  f.march('langeron', { ...a, to: [474, 470], face: 180, via: [[560, 500]], ms: 7000, delay: 700, gap: 21 }); f.march('przyb', { ...a, to: [500, 392], face: 180, via: [[570, 420]], ms: 7000, delay: 1200, gap: 21 });
  f.march('liechtenstein', { ...a, to: [742, 206], face: 180, via: [[796, 300]], ms: 8200, delay: 400 }); f.march('kollowrat', { ...a, to: [690, 316], face: 180, ms: 6000, delay: 1800 });
  f.march('legrand', { ...a, to: [350, 482], face: 180, ms: 5200, delay: 2400, gap: 30 }); f.march('davout', { ...a, to: [358, 596], face: 0, via: [[214, 632]], ms: 8000, delay: 200, gap: 21 });
  f.march('lannes', { ...a, to: [470, 140], face: 0, ms: 6500, delay: 1000 }); f.march('murat', { ...a, to: [420, 170], face: 0, ms: 6500, delay: 1400, gap: 24 }); f.march('bagration', { ...a, to: [704, 132], face: 180, ms: 6500, delay: 900 });
  f.march('constantine', { ...a, to: [822, 214], face: 180, ms: 7000, delay: 1500 });
  f.clash([446, 584], { ...a, delay: 5200, shake: ['kienmayer'] }); f.clash([424, 480], { ...a, delay: 6200, shake: ['legrand', 'langeron'] });

  // Second click: the fog lifts and Soult climbs into the gap.
  const lift = f.calm('click'), b = { on: lift };
  fog.forEach((bank, i) => { p.leave(bank, 'fadeOut', { ...b, ms: 3600, delay: i * 130 }); });
  hud.phase(lift, { until: 9 * 60 + 30, ms: 9000, title: t('The sun of Austerlitz', 'ตะวันแห่งเอาสเทอร์ลิทซ์'), text: t('The fog lifts. Soult’s two divisions come out of it and climb the heights that the Allies have just left.', 'หมอกจาง สองกองพลของซูลต์โผล่ออกมาและขึ้นที่สูงที่สัมพันธมิตรเพิ่งทิ้งไป') });
  f.arrow([[436, 282], [490, 262], [540, 262], [602, 276]], FRENCH, { ...b, delay: 900 }); f.arrow([[424, 356], [480, 352], [520, 376], [588, 388]], FRENCH, { ...b, delay: 1300 });
  f.march('vandamme', { ...b, to: [624, 274], face: 0, via: [[510, 262]], ms: 7600, delay: 700 }); f.march('sthilaire', { ...b, to: [614, 386], face: 0, via: [[500, 356]], ms: 7600, delay: 1100 });
  f.march('kollowrat', { ...b, to: [672, 326], face: 180, ms: 4200, delay: 3400, gap: 26 }); f.march('bernadotte', { ...b, to: [494, 236], face: 0, ms: 7000, delay: 1600 }); f.march('guard', { ...b, to: [392, 252], face: 0, ms: 7600, delay: 900 });
  f.march('lannes', { ...b, to: [574, 134], face: 0, ms: 7000, delay: 500 }); f.march('murat', { ...b, to: [534, 184], face: 0, ms: 7200, delay: 800, gap: 24 }); f.march('bagration', { ...b, to: [634, 132], face: 180, ms: 6000, delay: 700 });
  f.march('liechtenstein', { ...b, to: [646, 214], face: 180, ms: 6000, delay: 1000, gap: 20 }); f.march('constantine', { ...b, to: [772, 226], face: 180, ms: 7000, delay: 1200 });
  f.march('langeron', { ...b, to: [452, 486], face: 180, ms: 5000, delay: 500, gap: 21 }); f.march('przyb', { ...b, to: [456, 408], face: 180, ms: 6000, delay: 300, gap: 21 }); f.march('dokhturov', { ...b, to: [464, 562], face: 180, ms: 5000, delay: 800, gap: 21 });
  f.march('legrand', { ...b, to: [372, 470], face: 0, ms: 4600, delay: 2600, gap: 30 }); f.march('davout', { ...b, to: [398, 590], face: 0, ms: 5000, delay: 1600, gap: 21 });
  f.clash([604, 138], { ...b, delay: 5600, shake: ['lannes'] }); f.clash([646, 326], { ...b, delay: 6900, shake: ['kollowrat'] }); f.clash([430, 576], { ...b, delay: 5200, shake: ['dokhturov', 'davout'] }); f.clash([412, 470], { ...b, delay: 5800, shake: ['langeron'] });
  return p.slide({
    transition: { type: 'blur', duration: 1600 },
    notes: t('7:00. About 73,000 French face about 85,000 Russians and Austrians. The night before, Napoleon had pulled his men back from the Pratzen heights and left his right wing thin on purpose.\n\nFirst click: Buxhöwden leads the Allied left down toward Telnitz and Sokolnitz. Watch how the heights empty.\n\nSecond click: Soult had told Napoleon that he could be on the heights in under twenty minutes. The fog hid his two divisions until they were on the slope.', '7.00 น. ฝรั่งเศสราว 73,000 นาย เผชิญรัสเซียและออสเตรียราว 85,000 นาย คืนก่อนหน้านั้น นโปเลียนถอนกำลังออกจากที่ราบสูงพราทเซิน และจงใจทิ้งปีกขวาให้บาง\n\nคลิกแรก: บุกซ์เฮอเวเดินนำปีกซ้ายสัมพันธมิตรลงไปหาเทลนิทซ์กับโซโคลนิทซ์ ชวนดูว่าที่สูงค่อย ๆ ว่างลง\n\nคลิกที่สอง: ซูลต์บอกนโปเลียนไว้ว่าขึ้นถึงที่สูงได้ในไม่ถึงยี่สิบนาที หมอกบังสองกองพลของเขาไว้จนขึ้นมาถึงเนิน'),
  });
}

function centre(f: Field): Slide {
  const p = new Page(theme);
  ground(p, HEIGHTS); f.deploy(p, HEIGHTS); labels(p, HEIGHTS);
  const hud = new Hud(p, 9 * 60 + 30, t('On the heights', 'บนที่ราบสูง'), t('Kutuzov turns his last column around. Whoever holds this ground holds the battle.', 'คูตูซอฟหันขบวนสุดท้ายกลับมาสู้ ใครยึดที่ตรงนี้ได้ ก็คุมทั้งสนามรบ'));

  // Third click: a counterattack, then the push that decides it.
  const first = f.march('kollowrat', { on: 'click', to: [648, 328], face: 180, ms: 2600, gap: 27 }), a = { on: first };
  hud.phase(first, { until: 11 * 60, ms: 9500, title: t('Two hours of bayonets', 'สองชั่วโมงของดาบปลายปืน'), text: t('The Allies charge uphill and nearly break through. The French line bends, holds, and pushes them off the crest.', 'สัมพันธมิตรบุกขึ้นเนินจนเกือบทะลุ แนวฝรั่งเศสแอ่นลง ตั้งหลักได้ แล้วดันกลับจนพ้นสันเนิน') });
  f.march('vandamme', { ...a, to: [606, 272], face: 0, ms: 2400, delay: 700, gap: 24 }); f.march('sthilaire', { ...a, to: [596, 392], face: 0, ms: 2400, delay: 900, gap: 24 });
  f.clash([626, 330], { ...a, delay: 2100, size: 1.2, shake: ['kollowrat', 'vandamme', 'sthilaire'] }); f.clash([630, 268], { ...a, delay: 2600 }); f.clash([624, 392], { ...a, delay: 3000 });
  f.march('kollowrat', { ...a, to: [776, 344], face: 180, ms: 4200, delay: 5000, gap: 31 }); f.march('vandamme', { ...a, to: [676, 268], face: 0, ms: 4000, delay: 5200 }); f.march('sthilaire', { ...a, to: [668, 392], face: 0, ms: 4000, delay: 5400 });
  f.march('bernadotte', { ...a, to: [588, 214], face: 0, ms: 6000, delay: 3000 }); f.march('guard', { ...a, to: [520, 296], face: 0, ms: 7000, delay: 2000 });

  // Fourth click: guard against guard, and the centre gives way.
  const charge = f.march('constantine', { on: 'click', to: [716, 262], face: 180, ms: 2600, gap: 25 }), b = { on: charge };
  f.calm(charge);
  hud.phase(charge, { until: 14 * 60, ms: 10000, title: t('Guard against Guard', 'องครักษ์ปะทะองครักษ์'), text: t('The Tsar’s Guard cavalry breaks one French battalion. Napoleon sends in his own. By two o’clock the Allied army is cut in half.', 'ทหารม้ารักษาพระองค์ของซาร์ตีฝรั่งเศสแตกหนึ่งกองพัน นโปเลียนส่งกองทหารรักษาพระองค์เข้าสู้ พอบ่ายสอง กองทัพสัมพันธมิตรก็ขาดเป็นสองท่อน') });
  f.march('vandamme', { ...b, to: [656, 280], face: 0, ms: 1800, delay: 1500, gap: 24 }); f.clash([688, 264], { ...b, delay: 2000, size: 1.35, shake: ['vandamme', 'constantine'] });
  f.arrow([[540, 290], [610, 316], [680, 330], [762, 318]], FRENCH, { ...b, delay: 2600 });
  f.march('guard', { ...b, to: [712, 318], face: 0, via: [[610, 312]], ms: 4600, delay: 2400 }); f.march('bernadotte', { ...b, to: [724, 216], face: 0, ms: 5400, delay: 2800 });
  f.march('constantine', { ...b, to: [884, 256], face: 180, ms: 4400, delay: 5400, gap: 28 }); f.march('kollowrat', { ...b, to: [820, 350], face: 180, ms: 5000, delay: 4600, gap: 25 }); f.march('liechtenstein', { ...b, to: [812, 186], face: 180, ms: 5000, delay: 4800 });
  f.march('guard', { ...b, to: [786, 292], face: 0, ms: 3000, delay: 7000 }); f.march('sthilaire', { ...b, to: [690, 420], face: 60, ms: 4000, delay: 5400 });
  f.clash([760, 336], { ...b, delay: 5200 });
  return p.slide({
    transition: MORPH(2200),
    notes: t('The camera moves in on the centre.\n\nFirst click: Kollowrat and Miloradovich, with Kutuzov wounded beside them, throw their column at St-Hilaire and Vandamme. The fighting lasts about two hours.\n\nSecond click: Grand Duke Constantine leads the Russian Imperial Guard. A French battalion of the 4th Line loses its eagle. Bernadotte’s men and Napoleon’s Guard cavalry close the gap, and there are no Allied reserves left.', 'กล้องเลื่อนเข้าหากลางสนามรบ\n\nคลิกแรก: คอลโลวรัทกับมิโลราโดวิช โดยมีคูตูซอฟที่บาดเจ็บอยู่ข้าง ๆ ส่งขบวนเข้าปะทะแซงต์-อีแลร์กับวองดาม รบกันราวสองชั่วโมง\n\nคลิกที่สอง: แกรนด์ดยุกคอนสแตนตินนำกองทหารรักษาพระองค์รัสเซียเข้าตี กองพันหนึ่งของกรมที่ 4 ฝรั่งเศสเสียธงอินทรี ทหารของแบร์นาดอตกับทหารม้ารักษาพระองค์ของนโปเลียนเข้าอุดช่องว่าง ส่วนสัมพันธมิตรไม่เหลือกองหนุนแล้ว'),
  });
}

function trap(f: Field): Slide {
  const p = new Page(theme);
  ground(p, WHOLE); f.deploy(p, WHOLE); labels(p, WHOLE);
  const dusk = p.rect(-10, -10, 1300, 740, lin(90, '#1f3f86', '#7d5590'), { opacity: 0.22 });
  const hud = new Hud(p, 14 * 60, t('Turn south', 'หันลงใต้'), t('The Allied left is still fighting in the valley, with the French now behind it.', 'ปีกซ้ายสัมพันธมิตรยังรบอยู่ในหุบเขา โดยมีฝรั่งเศสอยู่ข้างหลังแล้ว'));

  f.arrow([[706, 430], [690, 520], [620, 560], [540, 560]], FRENCH, { on: 'click' });
  const start = p.animations.at(-1)!, a = { on: start };
  hud.phase(start, { until: 15 * 60 + 30, ms: 9500, title: t('The trap closes', 'กับดักปิด'), text: t('Soult swings down from the heights. Davout attacks from the front. In the north, Bagration retreats in good order.', 'ซูลต์เหวี่ยงกำลังลงจากที่สูง ดาวูตีเข้าจากด้านหน้า ส่วนทางเหนือ บากราติออนถอยอย่างเป็นระเบียบ') });
  f.march('sthilaire', { ...a, to: [532, 452], face: 160, via: [[620, 448]], ms: 6400, delay: 400 }); f.march('vandamme', { ...a, to: [648, 572], face: 130, via: [[706, 440]], ms: 7600, delay: 300 }); f.march('guard', { ...a, to: [604, 494], face: 130, via: [[700, 400]], ms: 7600, delay: 900 });
  f.march('davout', { ...a, to: [436, 584], face: 0, ms: 6000, delay: 1800, gap: 21 }); f.march('legrand', { ...a, to: [404, 480], face: 0, ms: 5200, delay: 2000, gap: 26 });
  f.march('przyb', { ...a, to: [458, 440], face: 180, ms: 4400, delay: 2200, gap: 14 }); f.march('langeron', { ...a, to: [488, 516], face: 210, ms: 4600, delay: 2600, gap: 18 }); f.march('dokhturov', { ...a, to: [536, 612], face: 180, ms: 6000, delay: 2400, gap: 18 }); f.march('kienmayer', { ...a, to: [612, 624], face: 180, ms: 6000, delay: 2600, gap: 16 });
  f.march('bernadotte', { ...a, to: [834, 226], face: 0, ms: 6000, delay: 800 }); f.march('lannes', { ...a, to: [720, 124], face: 0, ms: 7000, delay: 600 }); f.march('murat', { ...a, to: [688, 166], face: 0, ms: 7000, delay: 900, gap: 24 });
  f.march('bagration', { ...a, to: [874, 112], face: 170, ms: 7600, delay: 300 }); f.march('liechtenstein', { ...a, to: [960, 176], face: 180, ms: 7200, delay: 500 }); f.march('constantine', { ...a, to: [1010, 226], face: 180, ms: 7600, delay: 200 }); f.march('kollowrat', { ...a, to: [1034, 352], face: 180, ms: 7600, delay: 500, gap: 20 });
  f.clash([474, 456], { ...a, delay: 5800, shake: ['przyb'] }); f.clash([462, 566], { ...a, delay: 6400, shake: ['davout'] }); f.clash([610, 594], { ...a, delay: 7200, shake: ['kienmayer'] });

  const rout = f.calm('click'), b = { on: rout };
  hud.phase(rout, { until: 16 * 60 + 30, ms: 10000, title: t('Onto the ice', 'สู่บึงน้ำแข็ง'), text: t('One column surrenders at Sokolnitz. The rest crowd onto narrow dams and thin ice. At dusk the firing stops.', 'หนึ่งขบวนยอมจำนนที่โซโคลนิทซ์ ที่เหลือเบียดกันบนคันดินแคบกับน้ำแข็งบาง พอพลบค่ำ เสียงปืนก็เงียบ') });
  const cracks = p.draw('M520 660l26 12l-8 16M546 672l32 -6l20 16l30 -4M578 666l6 -18M686 684l28 8l10 -18M714 692l36 -6l22 12M750 686l4 -18', undefined, { stroke: ink('#ffffff', 2.4) });
  p.enter(cracks, 'draw', { ...b, delay: 3200, ms: 2600 });
  f.elements('przyb').forEach((el, i) => p.leave(el, 'fadeOut', { ...b, delay: 1000 + i * 260, ms: 1400 }));
  f.march('langeron', { ...b, to: [566, 690], face: 90, via: [[540, 620]], ms: 6400, delay: 300, gap: 20 }); f.march('dokhturov', { ...b, to: [700, 700], face: 20, via: [[600, 664]], ms: 7600, delay: 500, gap: 17 }); f.march('kienmayer', { ...b, to: [846, 668], face: 0, via: [[720, 640]], ms: 7000, delay: 100, gap: 18 });
  f.march('sthilaire', { ...b, to: [500, 536], face: 110, ms: 6000, delay: 600 }); f.march('vandamme', { ...b, to: [656, 616], face: 100, ms: 5000, delay: 1200, gap: 26 }); f.march('guard', { ...b, to: [574, 584], face: 110, ms: 6000, delay: 900, gap: 26 }); f.march('davout', { ...b, to: [494, 610], face: 40, ms: 6000, delay: 800, gap: 20 }); f.march('legrand', { ...b, to: [446, 492], face: 0, ms: 5000, delay: 700 });
  f.march('bagration', { ...b, to: [1050, 74], face: 160, ms: 8600, delay: 200, gap: 18 }); f.march('liechtenstein', { ...b, to: [1120, 152], face: 180, ms: 8600, delay: 300 }); f.march('constantine', { ...b, to: [1176, 262], face: 180, ms: 8600, delay: 100 }); f.march('kollowrat', { ...b, to: [1206, 374], face: 180, ms: 8600, delay: 300, gap: 20 });
  f.march('lannes', { ...b, to: [812, 122], face: 0, ms: 7000, delay: 700 }); f.march('murat', { ...b, to: [782, 170], face: 0, ms: 7000, delay: 900, gap: 24 }); f.march('bernadotte', { ...b, to: [926, 250], face: 0, ms: 7000, delay: 600 });
  f.clash([590, 660], { ...b, delay: 4400, size: 0.9 });
  p.enter(dusk, 'fade', { ...b, delay: 3500, ms: 6000 });
  const roll = dice(77);
  for (let i = 0; i < 22; i++) {
    const flake = p.dot(roll(0, 940), -12, roll(1.6, 3.2), '#ffffff'), ms = roll(6500, 10500);
    p.enter(flake, 'appear', { ...b, delay: 5200 }); p.keys(flake, { y: [[0, 0], [1, 760]], x: [[0, 0], [0.5, roll(-40, 40), 'sineInOut'], [1, roll(-30, 30), 'sineInOut']] }, { ...b, delay: 5200 + roll(0, 5000), ms, repeat: LOOP });
  }
  return p.slide({
    transition: MORPH(2200),
    notes: t('The camera moves back out.\n\nFirst click: Soult’s men and the Guard turn right and come down behind the Allied left. In the north, Lannes and Murat follow Bagration, who leaves in good order.\n\nSecond click: Przybyszewski surrenders with most of his column. Others retreat over the dams and the ice between the ponds. Napoleon’s report said thousands drowned. When the ponds were drained, few bodies were found, so treat that number as propaganda.', 'กล้องถอยออกมาเห็นทั้งสนามรบ\n\nคลิกแรก: ทหารของซูลต์กับกองทหารรักษาพระองค์หันขวา ลงมาอยู่หลังปีกซ้ายสัมพันธมิตร ทางเหนือ ลานกับมูราตามบากราติออนที่ถอยอย่างเป็นระเบียบ\n\nคลิกที่สอง: พชือบือเชฟสกียอมจำนนพร้อมทหารส่วนใหญ่ในขบวน ที่เหลือถอยข้ามคันดินและน้ำแข็งระหว่างบึง รายงานของนโปเลียนอ้างว่ามีคนจมน้ำหลายพัน แต่เมื่อสูบน้ำออกกลับพบศพไม่มาก จึงควรมองตัวเลขนั้นเป็นการโฆษณาชวนเชื่อ'),
  });
}

/** Four hours of a battle in about a minute of clicks: more than sixty units, two camera moves and one clock. */
export function austerlitz(): Deck {
  const field = armies();
  return deckOf(t('Austerlitz 1805', 'เอาสเทอร์ลิทซ์ 1805'), theme, [cover(), morning(field), centre(field), trap(field), losses()]);
}
