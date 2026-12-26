import { effectsFor } from '../engine/presets';
import { FONTS } from '../fonts';
import { SHAPES } from '../render/shapes';
import guide from './guide.md?raw';
import { STYLES } from './styles';

export type Pictures = 'both' | 'photos' | 'drawings' | 'none';
export interface Wish {
  topic: string; audience: string;
  /** about how many slides; 0 leaves it to the assistant */
  count: number;
  /** the language in English, such as 'Thai' */
  language: string;
  /** a style's id, or empty to leave it to the assistant */
  style: string;
  pictures: Pictures;
}

/** The first and the last words of the instructions, by which they are known when somebody pastes them as an answer. */
export const BEGINS = 'Make a complete, beautiful slide presentation as a file for the app Koo Mean Slide.', ENDS = 'nothing left as a placeholder.';
/** The same for the skill, whose files people may bring by mistake. */
export const SKILL_BEGINS = '# Slides for Koo Mean Slide', SKILL_ENDS = 'This is the end of the instructions for slides.';

const PICTURES: Record<Pictures, string> = {
  both: 'yes, on at least half of the slides, the cover included. Take photos for things people can see, and draw yourself what a photo cannot show',
  photos: 'photos on at least half of the slides, the cover included. Give the words to find them with, as the guide tells. No drawings of your own',
  drawings: 'draw them yourself as SVG, on at least a third of the slides, the cover included. No photos',
  none: 'none. Use icons, charts, numbers and diagrams instead',
};

const LOOPS = ['pulse', 'spin', 'float', 'heartbeat', 'swing', 'blink', 'jelly', 'wave'];
/** The guide with the names this version of the app knows. */
export const guideText = (): string => guide
  .replace('{{STYLES}}', STYLES.map(s => `- \`${s.id}\`: ${s.about}`).join('\n'))
  .replace('{{FONTS}}', FONTS.map(f => f.family).join(', '))
  .replace('{{SHAPES}}', SHAPES.map(s => s.id).join(', '))
  .replace('{{ENTRANCES}}', effectsFor('entrance').map(e => e.id).join(', '))
  .replace('{{LOOPS}}', LOOPS.join(', '))
  .trim();

/** Everything an assistant has to know, in one message. */
export function promptFor({ topic, audience, count, language, style, pictures }: Wish): string {
  const about = topic.trim();
  return `${BEGINS} Write the whole file yourself, following the guide below.

# What I want

- Topic: ${about ? `${about.includes('\n') ? '\n"""\n' : '"'}${about}${about.includes('\n') ? '\n"""' : '"'}` : 'what I wrote or attached in this chat. If there is nothing, ask me for the topic first, and nothing else.'}
- Language of the slides and notes: ${language}
- Length: ${count ? `about ${count} slides, cover and end included` : 'as many slides as the topic needs, usually 8 to 16'}
${audience.trim() ? `- Audience and occasion: ${audience.trim()}\n` : ''}- Style: ${style ? `\`${style}\`` : 'choose the one that suits the topic'}
- Pictures: ${PICTURES[pictures]}
- If I attached files or wrote notes in this chat, build the slides from them and keep every important point.

# How to give it to me

1. If you can create files here, save the JSON as a UTF-8 text file whose name ends in \`.kslide\` and give me the download link.
2. If you cannot, put the whole JSON in one code block. I will copy it.
3. If it is too long for one reply, finish the current slide, close the JSON properly and stop. When I say "continue", send the rest as \`{ "slides": [ … ] }\`. Never shorten the content and never write "…" in place of slides.

Do not show me a draft and do not ask questions first. Outside the file, write one or two sentences at most.

${guideText()}

Before you send it, check: valid JSON with double quotes, no comments, every slide has a layout and notes, ${pictures === 'none' ? '' : 'the pictures I asked for are there, '}${ENDS}
`;
}
