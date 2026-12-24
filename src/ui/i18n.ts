import { useSyncExternalStore } from 'react';

export type Lang = 'en' | 'th';
export interface Label { en: string; th: string }

const KEY = 'ks-lang';
const stored = typeof localStorage === 'undefined' ? null : localStorage.getItem(KEY);
let lang: Lang = stored === 'en' || stored === 'th' ? stored
  : typeof navigator !== 'undefined' && navigator.language?.toLowerCase().startsWith('th') ? 'th' : 'en';
const listeners = new Set<() => void>();

export const getLang = (): Lang => lang;

export function setLang(next: Lang): void {
  lang = next;
  localStorage.setItem(KEY, next);
  document.documentElement.lang = next;
  listeners.forEach(cb => cb());
}

export function useLang(): Lang {
  return useSyncExternalStore(cb => { listeners.add(cb); return () => listeners.delete(cb); }, getLang, getLang);
}

/**
 * Picks the text for the current language: t('Save', 'บันทึก'). Both are required, so nothing ships untranslated.
 * The app remounts on a language change, so calling it during render is enough. {name} is replaced from vars.
 */
export function t(en: string, th: string, vars?: Record<string, string | number>): string {
  const text = lang === 'th' ? th : en;
  return vars ? text.replace(/\{(\w+)\}/g, (all, key: string) => (key in vars ? String(vars[key]) : all)) : text;
}

/** Same for a stored label. */
export const tl = (label: Label): string => label[lang];

export function formatDate(ms: number): string {
  const locale = lang === 'th' ? 'th-TH' : 'en-GB';
  const days = Math.floor((Date.now() - ms) / 86_400_000);
  if (days < 1) return new Intl.DateTimeFormat(locale, { hour: '2-digit', minute: '2-digit' }).format(ms);
  return new Intl.DateTimeFormat(locale, { day: 'numeric', month: 'short', ...(days > 300 ? { year: 'numeric' } : {}) }).format(ms);
}

export function formatBytes(bytes: number): string {
  if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  return `${(bytes / 1024 / 1024).toFixed(bytes < 10 * 1024 * 1024 ? 1 : 0)} MB`;
}
