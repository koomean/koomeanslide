import { describe, expect, it } from 'vitest';
import catalog from '../src/fonts/catalog.json';
import { HOSTED, isThai, matchFont, weightFromName } from '../src/importers/fonts';

describe('fonts of imported files', () => {
  it('knows exactly the families the app hosts', () => {
    expect(HOSTED).toEqual(Object.fromEntries(catalog.map(f => [f.family, f.thai])));
  });

  it('keeps hosted fonts and replaces others with a similar one', () => {
    expect(matchFont('Kanit')).toMatchObject({ family: 'Kanit', scale: 1, replaced: false });
    expect(matchFont('ibm plex sans thai').family).toBe('IBM Plex Sans Thai');
    expect(matchFont('Arial')).toMatchObject({ family: 'Inter', replaced: true });
    expect(matchFont('Times New Roman').family).toBe('Lora');
    expect(matchFont('Courier New').family).toBe('Space Mono');
    expect(matchFont('Impact').family).toBe('Anton');
    expect(matchFont('Comic Sans MS').family).toBe('Itim');
  });

  it('shrinks old Thai fonts, whose letters are small for their size', () => {
    for (const name of ['TH SarabunPSK', 'TH Sarabun New', 'Angsana New', 'Cordia New', 'BrowalliaUPC']) {
      const m = matchFont(name);
      expect(HOSTED[m.family], name).toBe(true);
      expect(m.scale, name).toBeLessThan(0.8);
    }
  });

  it('uses the kind of an unknown font, and always finds a hosted one', () => {
    expect(matchFont('Zzz', 0x12).family).toBe('Lora');
    for (const name of ['', '???', 'Zzz', 'x'.repeat(5000)]) expect(Object.keys(HOSTED)).toContain(matchFont(name).family);
  });

  it('reads weights from names', () => {
    expect(weightFromName('Kanit-SemiBold')).toBe(600);
    expect(weightFromName('Montserrat ExtraBold')).toBe(800);
    expect(weightFromName('Inter Light')).toBe(300);
    expect(isThai('ก')).toBe(true);
    expect(isThai('a')).toBe(false);
  });
});
