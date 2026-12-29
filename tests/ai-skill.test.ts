import { execFileSync, spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { buildAiDeck } from '../src/ai/build';
import icons from '../src/ai/icons.json';
import type { IconSet } from '../src/ai/icons';
import { LAYOUTS, readAnswer } from '../src/ai/read';
import { skillFiles, skillText, SKILL_NAME } from '../src/ai/skill';
import { validateDeck } from '../src/model/validate';
import { timelineOf } from '../src/player/timelines';
import { roughMeasurer, setMeasurer } from '../src/render/text/measure';

beforeAll(() => {
  vi.stubGlobal('localStorage', { getItem: () => null, setItem: () => {} });
  vi.stubGlobal('document', { documentElement: { lang: '' } });
  setMeasurer(roughMeasurer);
});

const files = skillFiles(), whole = skillText(), folder = `skills/${SKILL_NAME}`;
/** Every example in a text that is a slide, several slides or a deck. */
const examples = (text: string): Record<string, unknown>[][] => [...text.matchAll(/```json\n([\s\S]*?)```/g)].map(([, code]) => JSON.parse(code) as Record<string, unknown>).map(v => (Array.isArray(v) ? v : Array.isArray(v.slides) ? v.slides : [v]));

describe('the skill', () => {
  it('is written out. If this fails, run: npm run skill', () => {
    for (const [name, text] of Object.entries(files)) expect(readFileSync(`${folder}/${name}`, 'utf8') === text, name).toBe(true);
    expect(readFileSync(`skills/${SKILL_NAME}.md`, 'utf8') === whole).toBe(true);
  });
  it('has the head that assistants look for, and is short enough to be read at once', () => {
    const [, head, body] = /^---\n([\s\S]*?)\n---\n([\s\S]*)$/.exec(files['SKILL.md'])!, fields = Object.fromEntries(head.split('\n').map(l => [l.slice(0, l.indexOf(':')), l.slice(l.indexOf(':') + 2)]));
    expect(Object.keys(fields)).toEqual(['name', 'description']);
    expect(fields.name).toBe(SKILL_NAME);
    expect(fields.name).toMatch(/^[a-z\d]+(-[a-z\d]+)*$/);
    // A colon followed by a space, or an angle bracket, would break the head in some of them.
    expect(fields.description.length).toBeLessThanOrEqual(1024);
    expect(fields.description).not.toMatch(/: |[<>]/);
    expect(body.split('\n').length).toBeLessThan(500);
    expect(body.length).toBeLessThan(22_000);
  });
  it('has no gaps, and names no file that is not there', () => {
    for (const text of [...Object.values(files), whole]) expect(text).not.toMatch(/\{\{|\}\}(?!")|undefined|NaN/);
    for (const text of Object.values(files)) for (const [, name] of text.matchAll(/`((?:references|scripts)\/[\w.-]+)/g)) expect(Object.keys(files)).toContain(name);
    expect(files['SKILL.md']).toContain('"file": "photos/site.jpg"');
    // One file alone has no script and no other files to point at.
    expect(whole).not.toMatch(/references\/|finish\.py|"file":/);
    for (const layout of LAYOUTS) expect(files['SKILL.md']).toContain(`| \`${layout}\` |`);
  });
  it('shows only examples that work', () => {
    const all = Object.values(files).flatMap(examples);
    expect(all.length).toBeGreaterThan(8);
    for (const slides of all) {
      const { deck, issues } = buildAiDeck(readAnswer(JSON.stringify({ format: 'kslide-ai', title: 'T', slides }))!, { icons: icons as IconSet, pictures: new Map() });
      // Photos are looked for elsewhere, so here they are missing.
      expect(issues.filter(i => i.code !== 'picture-wanted'), JSON.stringify(slides[0].title)).toEqual([]);
      const clean = validateDeck(JSON.parse(JSON.stringify(deck)));
      expect(clean.slides).toHaveLength(slides.length);
      for (const slide of clean.slides) expect(() => timelineOf(slide)).not.toThrow();
    }
  });
});

const python = spawnSync('python3', ['-c', 'import sys; sys.exit(sys.version_info < (3, 8))']).status === 0;
describe.runIf(python)('its script', () => {
  const place = mkdtempSync(join(tmpdir(), 'ks-skill-')), script = join(process.cwd(), folder, 'scripts/finish.py');
  afterAll(() => rmSync(place, { recursive: true, force: true }));
  const run = (deck: unknown, ...more: string[]) => {
    writeFileSync(join(place, 'talk.json'), typeof deck === 'string' ? deck : JSON.stringify(deck));
    const { status, stdout, stderr } = spawnSync('python3', ['-I', script, join(place, 'talk.json'), ...more], { encoding: 'utf8' });
    return { ok: status === 0, said: stdout + stderr };
  };
  const deck = (...slides: object[]) => ({ format: 'kslide-ai', version: 1, title: 'T', slides: [{ layout: 'cover', title: 'T', notes: 'n' }, ...slides] });

  it('finds nothing to correct in the examples', () => {
    const { ok, said } = run(deck(...examples(files['references/scenes.md']).flat().map(s => (typeof s === 'object' ? { ...s } : s))));
    // Links count slides within an example, and here the examples stand in one deck.
    expect(said).not.toContain('Correct');
    expect(said).not.toContain('Look at');
    expect(ok).toBe(true);
  });
  it('puts pictures in and writes a file the app reads', () => {
    writeFileSync(join(place, 'dot.png'), Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64'));
    writeFileSync(join(place, 'plan.svg'), '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 8 6"><path d="M0 0h8v6z"/></svg>');
    expect(run(deck({ layout: 'picture', title: 'P', picture: { file: 'dot.png', describe: 'ภาพ' }, notes: 'n' }, { layout: 'cards', title: 'C', items: [{ title: 'a', picture: { file: './plan.svg' } }, { title: 'b', icon: 'leaf' }], notes: 'n' })).said).toContain('Written');
    const ai = readAnswer(readFileSync(join(place, 'talk.kslide'), 'utf8'))!;
    expect(ai.slides[1].picture).toMatchObject({ describe: 'ภาพ', data: expect.stringMatching(/^data:image\/png;base64,iVBOR/) });
    expect(ai.slides[2].items[0].picture?.svg).toMatch(/^<svg/);
  });
  it.each<[string, unknown, RegExp]>([
    ['a file outside the folder', deck({ layout: 'picture', title: 'P', picture: { file: '../../etc/hosts' }, notes: 'n' }), /outside the folder/],
    ['a file that is no picture', deck({ layout: 'picture', title: 'P', picture: { file: 'talk.json' }, notes: 'n' }), /is not a PNG/],
    ['broken JSON', '{ "slides": [ { "layout": "cover" "title": "x" } ] }', /line 1, column \d+/],
    ['an unknown layout', deck({ layout: 'bullet', title: 'x', notes: 'n' }), /Do you mean "bullets"/],
    ['missing notes', deck({ layout: 'text', title: 'x', text: 'y' }), /no notes/],
    ['a link on the web', deck({ layout: 'text', title: 'x', text: 'y', notes: 'n', picture: { data: 'https://example.com/a.jpg' } }), /do not load/],
    ['search words that are not English', deck({ layout: 'text', title: 'x', text: 'y', notes: 'n', picture: { search: 'ปะการัง' } }), /in English/],
    ['a drawing that breaks off', deck({ layout: 'text', title: 'x', text: 'y', notes: 'n', picture: { svg: "<svg viewBox='0 0 8 6'><g>" } }), /not complete/],
    ['a quiz without its answer', deck({ layout: 'quiz', title: 'x', items: ['a', 'b'], answer: 3, notes: 'n' }), /from 1 to 2/],
    ['words as chart values', deck({ layout: 'chart', title: 'x', chart: { labels: ['a'], values: ['12%'] }, notes: 'n' }), /plain numbers/],
    ['a click on nothing', deck({ layout: 'free', title: 'x', elements: [{ type: 'text', text: 'a', on: 'b', x: 80, y: 200, w: 300 }], notes: 'n' }), /nothing has that name/],
  ])('stops at %s', (_, input, says) => {
    const { ok, said } = run(input);
    expect(said).toMatch(says);
    expect(ok).toBe(false);
  });
  it('remarks on words that lie on each other or run out', () => {
    const at = (text: string, x: number, y: number) => ({ type: 'text', text, x, y, w: 400, size: 40 });
    const { ok, said } = run(deck({ layout: 'free', title: 'x', elements: [at('One two', 100, 200), at('Three four', 120, 220), at('Five', 100, 700)], notes: 'n' }), '--check');
    expect(said).toMatch(/"Three four" seems to lie on "One two"/);
    expect(said).toMatch(/"Five" runs out/);
    expect(ok).toBe(true);
  });
  it('follows what one element does later', () => {
    const box = { type: 'shape', shape: 'rect', x: 100, y: 200, w: 200, h: 100, name: 'box' }, say = (...elements: object[]) => run(deck({ layout: 'free', title: 'x', elements, notes: 'n' }), '--check').said;
    expect(say({ ...box, then: [{ move: [300, 0] }, { x: 900, y: 300, ms: 800 }, { on: 'box', emphasis: 'pulse' }, { out: 'fadeOut' }] })).toMatch(/2 slides are fine/);
    expect(say({ ...box, then: [{ on: 'lamp', move: [9, 0] }] })).toMatch(/Correct .*waits for a click on "lamp"/);
    expect(say({ ...box, then: 'move' })).toMatch(/Correct .*"then" has to be a list/);
    expect(say({ ...box, then: [{ move: [9, 0], fill: 'red', w: 300 }] })).toMatch(/not known in "then" of "box": fill, w/);
    expect(say({ ...box, then: [{ step: 2, ms: 300 }] })).toMatch(/a part of "then" does nothing/);
    // Words that move away may share a place with others.
    expect(say({ type: 'text', text: 'One two', x: 100, y: 200, w: 300, then: [{ move: [0, 300] }] }, { type: 'text', text: 'Three', x: 100, y: 200, w: 300, step: 1 })).toMatch(/are fine/);
  });
  it('counts the clicks of a slide, with those of things that move on', () => {
    const say = (n: number, more = {}) => run(deck({ layout: 'free', title: 'x', elements: [{ type: 'icon', icon: 'leaf', name: 'leaf', x: 100, y: 200, size: 80, step: 1, then: Array.from({ length: n }, () => ({ move: [9, 0] })), ...more }], notes: 'n' }), '--check').said;
    expect(say(6)).toMatch(/are fine/);
    expect(say(7)).toMatch(/8 clicks on one slide/);
    // Clicks on a thing itself are no clicks of the slide.
    expect(say(12, { on: 'leaf' })).toMatch(/are fine/);
  });
  it('remarks on things that end outside the slide, and on words where the source stands', () => {
    const box = { type: 'shape', shape: 'rect', x: 700, y: 200, w: 200, h: 100 }, say = (e: object, more = {}) => run(deck({ layout: 'free', title: 'x', elements: [e], notes: 'n', ...more }), '--check').said;
    for (const far of [{ move: [700, 300] }, { then: [{ move: 'M0 0C100 0 200 0 400 0' }, { move: [[0, 0], [200, 0]] }] }, { then: [{ x: 1300, y: 200 }] }]) expect(say({ ...box, ...far })).toMatch(/ends outside the slide/);
    for (const near of [{ move: [300, 300] }, { move: [700, 0], alternate: true }, { move: [700, 0], out: 'fadeOut' }, { move: 'arcUp' }, { then: [{ move: [500, 0] }, { x: 90, y: 200 }] }]) expect(say({ ...box, ...near })).toMatch(/are fine/);
    const low = { type: 'text', text: 'Down here', x: 80, y: 630, w: 300 };
    expect(say(low)).toMatch(/are fine/);
    expect(say(low, { source: 'NASA 2024' })).toMatch(/"Down here" seems to lie on the source/);
  });
  it('tells formulas from prices', () => {
    const say = (text: string) => run(deck({ layout: 'text', title: 'x', text, notes: 'n' }), '--check').said;
    expect(say('From $7.50\nto $9')).not.toMatch(/LaTeX/);
    expect(say('$\\frac{1}{2}$')).toMatch(/LaTeX/);
  });
  it('runs on the oldest Python it promises, as far as its grammar goes', () => {
    expect(() => execFileSync('python3', ['-c', 'import ast,sys; ast.parse(open(sys.argv[1], encoding="utf-8").read(), feature_version=(3, 8))', script])).not.toThrow();
  });
});
