import { EASING_NAMES } from '../../engine/easing';
import { effectsFor, PATH_PRESETS } from '../../engine/presets';
import type { EffectDef } from '../../engine/presets';
import { TRANSITIONS } from '../../engine/transition';
import { FONTS } from '../../fonts';
import { LIMITS } from '../../model/validate';
import { SHAPES } from '../../render/shapes';
import icons from '../icons.json';
import { guideText, SKILL_ENDS } from '../prompt';
import { STYLES } from '../styles';
import app from './app.md?raw';
import finish from './finish.py?raw';
import names from './names.md?raw';
import scenes from './scenes.md?raw';
import skill from './SKILL.md?raw';

/* The skill teaches an assistant all of this app: how to write slides, how to build scenes, every name, and what the app can do.
 * `npm run skill` writes it to skills/koo-mean-slide, tests/ai-skill.test.ts tells when that has to be done, and the build packs it
 * for the site. */

export const SKILL_NAME = 'koo-mean-slide';

const setting = (o: EffectDef['options'][number]): string => {
  const range = o.choices ? ` (${o.choices.join(', ')})` : o.min !== undefined ? ` (${o.min} to ${o.max}${o.px ? ' px' : ''})` : '';
  return `\`${o.key}\` ${String(o.default).replace(/^@/, '')}${range}`;
};
const effects = (cls: 'entrance' | 'emphasis' | 'exit'): string => effectsFor(cls).map(e => `- \`${e.id}\`: ${e.label.en}${e.options.length ? `. ${e.options.map(setting).join('; ')}` : ''}`).join('\n');
const GROUPS = { basic: 'Basic', polygon: 'Polygon', star: 'Stars', arrow: 'Arrows', bubble: 'Speech bubbles', flow: 'Flow charts', symbol: 'Symbols' };
const shapes = (): string => Object.entries(GROUPS).map(([group, label]) => `- ${label}: ${SHAPES.filter(s => s.group === group).map(s => `\`${s.id}\`${s.adj.length ? ` (${s.adj.map(a => `\`${a.key}\` ${a.default}, ${a.min} to ${a.max}`).join('; ')})` : ''}`).join(', ')}`).join('\n');
const COLOURS = ['bg', 'bg2', 'text', 'text2', 'accent1', 'accent2', 'accent3', 'accent4', 'accent5', 'accent6'] as const;
const styleColours = (): string => [`| style | ${COLOURS.join(' | ')} |`, `|${'---|'.repeat(COLOURS.length + 1)}`, ...STYLES.map(s => `| \`${s.id}\` | ${COLOURS.map(c => s.theme.colors[c]).join(' | ')} |`)].join('\n');
const code = (list: readonly string[]): string => list.map(x => `\`${x}\``).join(', ');
const count = (n: number): string => n.toLocaleString('en-US');

const FACTS: Record<string, () => string> = {
  ENTRANCES: () => effects('entrance'), EMPHASES: () => effects('emphasis'), EXITS: () => effects('exit'), EASINGS: () => code(EASING_NAMES), PATHS: () => code(PATH_PRESETS.map(p => p.id)), SHAPES: shapes,
  TRANSITIONS: () => code(TRANSITIONS.map(t => t.type)), THAI_FONTS: () => FONTS.filter(f => f.thai).map(f => f.family).join(', '), OTHER_FONTS: () => FONTS.filter(f => !f.thai).map(f => f.family).join(', '),
  STYLE_COLORS: styleColours,
  EFFECT_COUNT: () => count((['entrance', 'emphasis', 'exit'] as const).flatMap(effectsFor).length), PATH_COUNT: () => count(PATH_PRESETS.length), TRANSITION_COUNT: () => count(TRANSITIONS.length - 1),
  SHAPE_COUNT: () => count(SHAPES.length), FONT_COUNT: () => count(FONTS.length), THAI_COUNT: () => count(FONTS.filter(f => f.thai).length),
  SLIDES: () => count(LIMITS.slides), ELEMENTS: () => count(LIMITS.elementsPerSlide), ANIMATIONS: () => count(LIMITS.animationsPerSlide), NOTES: () => count(LIMITS.notes),
};

/** The guide tells assistants without files of their own to write pictures out. With the script there is an easier way. */
const BY_HAND = /If you can run code and have picture files, .*?at most 1600 pixels wide\./;
const BY_SCRIPT = 'If you have picture files, such as those the user attached or that you made with an image tool, name them instead: `"picture": { "file": "photos/site.jpg", "describe": "…" }`, in the folder of your JSON file or below. The script puts them in.';

function filled(text: string, whole: boolean): string {
  const part = (name: string, file: string) => (whole ? `the part "${name}" below` : `\`references/${file}\``), guide = guideText();
  return text
    .replace(/\{\{FOLDER\}\}([\s\S]*?)\{\{\/FOLDER\}\}/g, whole ? '' : '$1').replace(/\{\{SINGLE\}\}([\s\S]*?)\{\{\/SINGLE\}\}/g, whole ? '$1' : '')
    .replaceAll('{{SCENES}}', part('Scenes, looks and motion', 'scenes.md')).replaceAll('{{NAMES}}', part('Names the app knows', 'names.md')).replaceAll('{{APP}}', part('What Koo Mean Slide can do, and where it ends', 'app.md'))
    .replace('{{GUIDE}}', () => (whole ? guide : guide.replace(BY_HAND, () => BY_SCRIPT)))
    .replace(/\{\{([A-Z_]+)\}\}/g, (_, fact: string) => FACTS[fact]());
}

/** The files of the skill by their places in its folder. */
export const skillFiles = (): Record<string, string> => ({
  'SKILL.md': filled(skill, false),
  'references/scenes.md': filled(scenes, false),
  'references/names.md': filled(names, false),
  'references/app.md': filled(app, false),
  'references/icons.txt': `${Object.entries(icons).filter(([, d]) => !d.startsWith('=')).map(([name]) => name).join('\n')}\n`,
  'scripts/finish.py': finish,
});

/** All of it in one file, for assistants that take documents but no skills. */
export function skillText(): string {
  const [, page] = /^---\n[\s\S]*?\n---\n+([\s\S]*)$/.exec(filled(skill, true))!;
  return [
    'These are instructions for you, the assistant. Follow them whenever the user wants slides. The user names a topic, and you answer with the finished file.',
    page.trim(), ...[scenes, names, app].map(t => filled(t, true).trim()), SKILL_ENDS,
  ].join('\n\n').concat('\n');
}
