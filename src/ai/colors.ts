import { lin } from '../home/templates/kit';
import { NONE, solid } from '../model/factory';
import type { Color, Paint } from '../model/types';
import { numberOf } from './read';
import { hexOf } from './styles';

/* Colours as assistants write them. */

const NAMED: Record<string, string> = {
  white: '#ffffff', black: '#000000', red: '#e03131', green: '#2f9e44', blue: '#1c7ed6', yellow: '#fcc419', orange: '#f76707', purple: '#7048e8', pink: '#e64980', gray: '#868e96', grey: '#868e96', brown: '#8b5e3c', teal: '#0c8599', gold: '#e0a82e', navy: '#1b2a4e',
};
const THEME = /^@?(bg2?|text2?|accent[1-6])$/i;

export function colorOf(v: unknown): Color | undefined {
  if (typeof v !== 'string') return undefined;
  const text = v.trim().toLowerCase(), own = THEME.exec(text);
  if (own) return `@${own[1]}`;
  if (/^#[0-9a-f]{8}$/.test(text)) return text;
  return hexOf(text) ?? (Object.hasOwn(NAMED, text) ? NAMED[text] : text === 'accent' ? '@accent1' : undefined);
}
/** One colour, or several for a blend from the first to the last. */
export function paintOf(v: unknown, angle: unknown): Paint | undefined {
  if (v === 'none' || v === 'transparent') return NONE;
  if (Array.isArray(v)) { const stops = v.map(colorOf).filter(c => c !== undefined).slice(0, 8); return stops.length > 1 ? lin(angle === undefined ? 90 : numberOf(angle), ...stops) : stops.length ? solid(stops[0]) : undefined; }
  const color = colorOf(v);
  return color ? solid(color) : undefined;
}
