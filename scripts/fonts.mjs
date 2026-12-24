// Copies the font files the app offers into public/fonts and writes src/fonts/catalog.json.
import { cp, mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const SUBSETS = ['latin', 'latin-ext', 'thai'];
const FAMILIES = [
  ['ibm-plex-sans-thai', 'sans', [300, 400, 500, 600, 700]], ['sarabun', 'sans', [300, 400, 600, 700, 800]],
  ['kanit', 'sans', [300, 400, 600, 700, 900]], ['prompt', 'sans', [300, 400, 600, 700, 900]],
  ['noto-sans-thai', 'sans', [300, 400, 600, 700, 900]], ['anuphan', 'sans', [300, 400, 600, 700]],
  ['mitr', 'display', [300, 400, 600, 700]], ['chakra-petch', 'display', [400, 600, 700]],
  ['trirong', 'serif', [400, 600, 700, 900]], ['charm', 'hand', [400, 700]], ['itim', 'hand', [400]], ['sriracha', 'hand', [400]],
  ['inter', 'sans', [300, 400, 600, 700, 900]], ['montserrat', 'sans', [300, 400, 600, 700, 900]],
  ['playfair-display', 'serif', [400, 600, 700, 900]], ['lora', 'serif', [400, 600, 700]],
  ['oswald', 'display', [300, 400, 600, 700]], ['anton', 'display', [400]], ['bebas-neue', 'display', [400]],
  ['space-mono', 'mono', [400, 700]], ['pacifico', 'hand', [400]], ['permanent-marker', 'hand', [400]],
];

const out = join(root, 'public/fonts');
await rm(out, { recursive: true, force: true });
await mkdir(out, { recursive: true });
const catalog = [];
for (const [id, category, wanted] of FAMILIES) {
  const dir = join(root, 'node_modules/@fontsource', id);
  const meta = JSON.parse(await readFile(join(dir, 'metadata.json'), 'utf8'));
  const ranges = JSON.parse(await readFile(join(dir, 'unicode.json'), 'utf8'));
  const weights = wanted.filter(w => meta.weights.includes(w));
  const files = [];
  for (const weight of weights) for (const style of ['normal', 'italic']) for (const subset of SUBSETS) {
    const name = `${id}-${subset}-${weight}-${style}.woff2`;
    if (!existsSync(join(dir, 'files', name))) continue;
    await cp(join(dir, 'files', name), join(out, name));
    files.push({ weight, italic: style === 'italic', subset, url: `/fonts/${name}` });
  }
  await cp(join(dir, 'LICENSE'), join(out, `${id}-LICENSE.txt`));
  catalog.push({
    family: meta.family, category, thai: meta.subsets.includes('thai'), weights, italic: files.some(f => f.italic),
    ranges: Object.fromEntries(SUBSETS.filter(s => ranges[s]).map(s => [s, ranges[s]])), files,
  });
}
await writeFile(join(root, 'src/fonts/catalog.json'), JSON.stringify(catalog) + '\n');
console.log(`${catalog.length} families, ${catalog.reduce((n, f) => n + f.files.length, 0)} files`);
