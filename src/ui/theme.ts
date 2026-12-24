import { useSyncExternalStore } from 'react';

export type Appearance = 'light' | 'dark' | 'system';
const KEY = 'ks-appearance';
const read = (): Appearance => {
  const v = localStorage.getItem(KEY);
  return v === 'light' || v === 'dark' ? v : 'system';
};
let current: Appearance = typeof localStorage === 'undefined' ? 'system' : read();
const listeners = new Set<() => void>();

export function applyAppearance(): void {
  const dark = current === 'dark' || (current === 'system' && matchMedia('(prefers-color-scheme: dark)').matches);
  document.documentElement.dataset.theme = dark ? 'dark' : 'light';
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', dark ? '#1a2434' : '#eef1f5');
}
export function setAppearance(next: Appearance): void {
  current = next;
  localStorage.setItem(KEY, next);
  applyAppearance();
  listeners.forEach(cb => cb());
}
export const useAppearance = (): Appearance =>
  useSyncExternalStore(cb => { listeners.add(cb); return () => listeners.delete(cb); }, () => current);

if (typeof matchMedia !== 'undefined') matchMedia('(prefers-color-scheme: dark)').addEventListener('change', applyAppearance);
