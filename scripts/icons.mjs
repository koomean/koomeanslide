// Writes src/ai/icons.json: every Lucide icon as one outline, so a slide can hold it as a shape that stays editable.
// Run `npm run icons` after updating lucide-react.
import { readdir, readFile, writeFile } from 'node:fs/promises';

const root = new URL('../', import.meta.url), folder = new URL('node_modules/lucide-react/dist/esm/icons/', root);
const n = v => String(Number(Number(v).toFixed(3)));
const arc = (rx, ry, x, y) => `a${n(rx)} ${n(ry)} 0 1 1 ${n(x)} ${n(y)}`;
const oval = (cx, cy, rx, ry) => `M${n(cx - rx)} ${n(cy)}${arc(rx, ry, 2 * rx, 0)}${arc(rx, ry, -2 * rx, 0)}Z`;

function outline([tag, a]) {
  const v = Object.fromEntries(Object.entries(a).map(([k, x]) => [k, Number(x)]));
  switch (tag) {
    // Outlines are joined, so a start that counts from the last point has to count from the corner instead.
    case 'path': return a.d.replace(/^\s*m\s*(-?(?:\d+\.?\d*|\.\d+))[\s,]*(-?(?:\d+\.?\d*|\.\d+))[\s,]*(?=([-.\d])?)/, (_, x, y, more) => `M${x} ${y}${more ? 'l' : ''}`);
    case 'line': return `M${n(v.x1)} ${n(v.y1)}L${n(v.x2)} ${n(v.y2)}`;
    case 'circle': return oval(v.cx, v.cy, v.r, v.r);
    case 'ellipse': return oval(v.cx, v.cy, v.rx, v.ry);
    case 'polyline': case 'polygon': return `M${a.points.trim().split(/[\s,]+/).map(n).join(' ')}${tag === 'polygon' ? 'Z' : ''}`;
    case 'rect': {
      const { x = 0, y = 0, width: w, height: h } = v, r = Math.min(v.rx || v.ry || 0, w / 2, h / 2), c = (dx, dy) => (r ? `a${n(r)} ${n(r)} 0 0 1 ${n(dx)} ${n(dy)}` : '');
      return `M${n(x + r)} ${n(y)}h${n(w - 2 * r)}${c(r, r)}v${n(h - 2 * r)}${c(-r, r)}h${n(2 * r - w)}${c(-r, -r)}v${n(2 * r - h)}${c(r, -r)}Z`;
    }
    default: throw new Error(`unknown part ${tag}`);
  }
}

const out = {};
for (const file of (await readdir(folder)).filter(f => f.endsWith('.mjs')).sort()) {
  const name = file.slice(0, -4), { __iconData: icon } = await import(new URL(file, folder));
  if (icon) out[name] = icon.node.map(outline).join('');
}
// Assistants also know the names that icons had before. Those point at the new ones.
const names = await readFile(new URL('../dynamicIconImports.mjs', folder), 'utf8');
for (const [, name, file] of names.matchAll(/"([a-z\d-]+)": \(\) => import\('\.\/icons\/([a-z\d-]+)\.mjs'\)/g)) if (!out[name] && out[file]) out[name] = `=${file}`;
await writeFile(new URL('src/ai/icons.json', root), `${JSON.stringify(out, null, 0).replace(/","/g, '",\n"')}\n`);
console.log(`${Object.keys(out).length} icons`);
