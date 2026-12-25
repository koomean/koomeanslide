import { describe, expect, it } from 'vitest';

const files = import.meta.glob<string>('../src/**/*.{ts,tsx}', { query: '?raw', import: 'default', eager: true });
/** Every Thai wording in the app for one English label. */
const thaiFor = (en: string): string[] => [...new Set(Object.values(files).flatMap(code => [...code.matchAll(/'((?:[^'\\]|\\.)*)', '((?:[^'\\]|\\.)*)'/g)].filter(m => m[1] === en && /[ก-๙]/.test(m[2])).map(m => m[2])))];

describe('Thai labels', () => {
  it('call a command by one name everywhere, and no two commands by the same name', () => {
    const names = ['Undo', 'Redo', 'Duplicate', 'Repeat', 'Copy', 'New slide', 'Edit inside', 'Bring forward', 'Send backward', 'Speaker notes', 'Hide when presenting'].map(en => [en, ...thaiFor(en)]);
    for (const [en, ...thai] of names) expect(thai, en).toHaveLength(1);
    expect(new Set(names.map(n => n[1])).size).toBe(names.length);
  });
});
