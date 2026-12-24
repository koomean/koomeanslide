import { Languages, Monitor, Moon, Sun } from 'lucide-react';
import { getLang, setLang, t } from './i18n';
import type { MenuItem } from './overlay';
import { setAppearance, type Appearance } from './theme';

/** Language and appearance entries, the same in every menu that offers them. */
export function settingsItems(appearance: Appearance): MenuItem[] {
  const look = (value: Appearance, label: string, icon: typeof Sun): MenuItem => ({ label, icon, checked: appearance === value, onSelect: () => setAppearance(value) });
  return [
    { type: 'sub', label: t('Language', 'ภาษา'), icon: Languages, items: [
      { label: 'English', checked: getLang() === 'en', onSelect: () => setLang('en') },
      { label: 'ไทย', checked: getLang() === 'th', onSelect: () => setLang('th') },
    ] },
    { type: 'sub', label: t('Appearance', 'ลักษณะหน้าจอ'), icon: Sun, items: [
      look('light', t('Light', 'สว่าง'), Sun), look('dark', t('Dark', 'มืด'), Moon), look('system', t('Match device', 'ตามอุปกรณ์'), Monitor),
    ] },
  ];
}
