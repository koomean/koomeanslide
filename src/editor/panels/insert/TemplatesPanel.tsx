import { useState } from 'react';
import { TemplateGrid } from '../../../home/templates';
import { Switch, t, toast } from '../../../ui';
import { insertSlides } from '../dialogs/insertSlides';

export function TemplatesPanel({ onDone }: { onDone(): void }) {
  const [adopt, setAdopt] = useState(true);
  return (
    <>
      <p className="ui-hint">{t('The template’s slides are added after the one that is open.', 'สไลด์ของเทมเพลตจะถูกเพิ่มต่อจากสไลด์ที่เปิดอยู่')}</p>
      <Switch checked={adopt} onChange={setAdopt} label={t('Use its colours and fonts too', 'ใช้สีและฟอนต์ของเทมเพลตด้วย')} hint={t('Changes the theme of the whole deck', 'เปลี่ยนธีมของทั้งงาน')} />
      <div className="ip-templates">
        <TemplateGrid onPick={deck => {
          if (!insertSlides(deck, deck.slides.map(s => s.id), adopt ? { adoptTheme: deck.theme } : {})) return;
          toast(deck.slides.length === 1 ? t('1 slide added.', 'เพิ่ม 1 สไลด์แล้ว') : t('{n} slides added.', 'เพิ่ม {n} สไลด์แล้ว', { n: deck.slides.length }));
          onDone();
        }} />
      </div>
    </>
  );
}
