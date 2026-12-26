// Writes skills/koo-mean-slide, which teaches AI assistants to make slides for this app. Run `npm run skill` after changing src/ai/skill,
// src/ai/guide.md or anything they name, such as effects, shapes and fonts.
import { mkdir, writeFile } from 'node:fs/promises';
import { dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { runnerImport } from 'vite';

process.chdir(fileURLToPath(new URL('../', import.meta.url)));
const { module: { skillFiles, skillText, SKILL_NAME } } = await runnerImport('./src/ai/skill/index.ts', { logLevel: 'error' });
const files = Object.entries({ ...Object.fromEntries(Object.entries(skillFiles()).map(([name, text]) => [`${SKILL_NAME}/${name}`, text])), [`${SKILL_NAME}.md`]: skillText() });
for (const [name, text] of files) { await mkdir(dirname(`skills/${name}`), { recursive: true }); await writeFile(`skills/${name}`, text); }
console.log(files.map(([name, text]) => `skills/${name}  ${Math.round(text.length / 1000)}k`).join('\n'));
