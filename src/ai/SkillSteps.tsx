import { ExternalLink, FileArchive, FileText } from 'lucide-react';
import { Segmented, t } from '../ui';
import { Chats, Step } from './parts';

/* The first two steps for an assistant that gets the skill. Made by the build, see vite.config.ts. */
const ZIP = '/koo-mean-slide-skill.zip', TEXT = '/koo-mean-slide-skill.md';

export const AIS = ['Claude', 'ChatGPT', 'Gemini', 'other'] as const;
export type Ai = (typeof AIS)[number];

interface Way { file: 'zip' | 'text'; note?: string; steps: string[]; help?: string }
/** Where each of them takes a skill, read in their help pages in December 2026. */
const waysOf = (ai: Ai): Way[] => ({
  Claude: [{
    file: 'zip' as const, note: t('Works on the free plan too.', 'ใช้ได้ทุกแพ็กเกจ รวมถึงแบบฟรี'), help: 'https://support.claude.com/en/articles/12512180-use-skills-in-claude',
    steps: [
      t('In Settings, open Capabilities and turn on “Code execution and file creation”.', 'เปิด Settings แล้วเข้า Capabilities เปิด “Code execution and file creation”'),
      t('Open Customize, then Skills. Press +, choose “Create skill”, then “Upload a skill”.', 'เปิด Customize แล้วเข้า Skills กด + เลือก “Create skill” แล้วเลือก “Upload a skill”'),
      t('Choose the ZIP file you just downloaded.', 'เลือกไฟล์ ZIP ที่เพิ่งดาวน์โหลด'),
    ],
  }],
  ChatGPT: [{
    file: 'text' as const, note: t('Free, Plus and Pro take the skill as a document.', 'แบบฟรี Plus และ Pro ให้ใส่เป็นเอกสาร'),
    steps: [
      t('Make a Project and add the file to it. Every chat in that Project then knows this app.', 'สร้าง Project แล้วเพิ่มไฟล์นี้เข้าไป ทุกแชตใน Project นั้นจะรู้จักระบบนี้'),
      t('Or attach the file to a single chat, together with your topic.', 'หรือแนบไฟล์ในแชตเดียว พร้อมพิมพ์หัวข้อ'),
    ],
  }, {
    file: 'zip' as const, note: t('Business, Enterprise and Edu take skills.', 'แบบ Business, Enterprise และ Edu ใส่เป็น skill ได้'), help: 'https://help.openai.com/en/articles/20001066',
    steps: [t('Open Plugins, then the Skills tab. Press Add, choose “Upload from your computer” and pick the ZIP file.', 'เปิด Plugins แล้วเข้าแท็บ Skills กด Add เลือก “Upload from your computer” แล้วเลือกไฟล์ ZIP')],
  }],
  Gemini: [{
    file: 'zip' as const, note: t('On the web or in the Mac app, with a personal account from 18 years.', 'ทำบนเว็บหรือแอป Mac ด้วยบัญชีส่วนตัวที่อายุ 18 ปีขึ้นไป'), help: 'https://support.google.com/gemini/answer/17094296',
    steps: [
      t('Open Customize, then Skills. Press Create, then Upload.', 'เปิด Customize แล้วเข้า Skills กด Create แล้วกด Upload'),
      t('Choose the ZIP file you just downloaded, then press Create.', 'เลือกไฟล์ ZIP ที่เพิ่งดาวน์โหลด แล้วกด Create'),
    ],
  }],
  other: [{
    file: 'text' as const, note: t('Any AI that takes documents.', 'AI เจ้าไหนก็ได้ที่แนบเอกสารได้'),
    steps: [t('Attach the file to a chat, together with your topic.', 'แนบไฟล์ในแชต พร้อมพิมพ์หัวข้อ')],
  }, {
    file: 'zip' as const, note: t('Programs on your computer, such as Claude Code and Codex.', 'โปรแกรมบนเครื่อง เช่น Claude Code และ Codex'),
    steps: [t('Unpack the ZIP file and put the folder “koo-mean-slide” into ~/.claude/skills or ~/.codex/skills.', 'แตกไฟล์ ZIP แล้ววางโฟลเดอร์ “koo-mean-slide” ไว้ใน ~/.claude/skills หรือ ~/.codex/skills')],
  }],
})[ai];

export function SkillSteps({ ai, onAi }: { ai: Ai; onAi(ai: Ai): void }) {
  const ways = waysOf(ai);
  return (
    <>
      <Step n={1} id="ai-skill" title={t('Give your AI the skill, once', 'ใส่ skill ให้ AI ครั้งเดียว')}>
        <Segmented label={t('Which AI do you use', 'ใช้ AI เจ้าไหน')} value={ai} onChange={onAi} options={AIS.map(value => ({ value, label: value === 'other' ? t('Others', 'อื่นๆ') : value }))} />
        {ways.map(({ file, note, steps, help }, i) => (
          <div key={file} className="ai-way">
            {note && <p>{note}</p>}
            <a className={`ui-btn ui-btn-${i ? 'secondary' : 'primary'} ui-btn-l`} href={file === 'zip' ? ZIP : TEXT} download>
              {file === 'zip' ? <FileArchive size={18} strokeWidth={1.9} aria-hidden /> : <FileText size={18} strokeWidth={1.9} aria-hidden />}{file === 'zip' ? t('Download the skill (ZIP)', 'ดาวน์โหลด skill (ZIP)') : t('Download the skill as one file (.md)', 'ดาวน์โหลด skill แบบไฟล์เดียว (.md)')}
            </a>
            <ol>{steps.map(s => <li key={s}>{s}</li>)}</ol>
            {help && <a className="ai-help" href={help} target="_blank" rel="noopener noreferrer">{t('Menus look different? See the help page', 'เมนูไม่ตรง? ดูหน้าช่วยเหลือ')}<ExternalLink size={13} strokeWidth={1.9} aria-hidden /></a>}
          </div>
        ))}
      </Step>
      <Step n={2} id="ai-type" title={t('Type what you want slides about', 'พิมพ์เรื่องที่อยากได้')}>
        <p>{t('The AI does the rest and gives you a .kslide file. A topic is enough. You can also say how many slides, for whom, which colours, and with or without pictures.', 'แค่หัวข้อก็พอ ที่เหลือ AI ทำเองแล้วส่งไฟล์ .kslide ให้ จะบอกจำนวนสไลด์ คนดู สี หรือจะใส่ภาพไหมด้วยก็ได้')}</p>
        <ul className="ai-says">
          <li>{t('Make slides about how volcanoes are born', 'ทำสไลด์เรื่องภูเขาไฟเกิดขึ้นได้อย่างไร')}</li>
          <li>{t('Pitch a coffee shop to investors, 12 slides, green', 'ทำสไลด์เสนอร้านกาแฟให้ผู้ลงทุน 12 หน้า โทนเขียว')}</li>
          <li>{t('Turn the attached file into a lesson for class 8, drawings only', 'เอาไฟล์ที่แนบมาทำสไลด์สอน ม.2 ใช้ภาพวาดอย่างเดียว')}</li>
        </ul>
        <Chats only={ai === 'other' ? undefined : ai} />
      </Step>
    </>
  );
}
