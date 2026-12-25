/**
 * A small QR code maker (ISO/IEC 18004): text as bytes, error correction level M, versions 1 to 10. That holds 213 bytes,
 * several times the length of a share link.
 */

interface Version { ec: number; blocks: number[]; align: number[] }
const same = (n: number, data: number) => Array<number>(n).fill(data);
/** ec: error correction bytes per block. blocks: data bytes of each block. align: centres of the small squares. */
const VERSIONS: Version[] = [
  { ec: 10, blocks: [16], align: [] }, { ec: 16, blocks: [28], align: [6, 18] }, { ec: 26, blocks: [44], align: [6, 22] }, { ec: 18, blocks: same(2, 32), align: [6, 26] },
  { ec: 24, blocks: same(2, 43), align: [6, 30] }, { ec: 16, blocks: same(4, 27), align: [6, 34] }, { ec: 18, blocks: same(4, 31), align: [6, 22, 38] },
  { ec: 22, blocks: [38, 38, 39, 39], align: [6, 24, 42] }, { ec: 22, blocks: [36, 36, 36, 37, 37], align: [6, 26, 46] }, { ec: 26, blocks: [43, 43, 43, 43, 44], align: [6, 28, 50] },
];

/* ---------------------------------------------------------- error correction */

const EXP = new Uint8Array(512), LOG = new Uint8Array(256);
for (let i = 0, x = 1; i < 255; i++) { EXP[i] = EXP[i + 255] = x; LOG[x] = i; x = (x << 1) ^ (x & 128 ? 0x11d : 0); }
const mul = (a: number, b: number) => (a && b ? EXP[LOG[a] + LOG[b]] : 0);

function correction(data: number[], count: number): number[] {
  let poly = [1];
  for (let i = 0; i < count; i++) {
    const next = Array<number>(poly.length + 1).fill(0);
    poly.forEach((c, j) => { next[j] ^= c; next[j + 1] ^= mul(c, EXP[i]); });
    poly = next;
  }
  const rest = [...data, ...Array<number>(count).fill(0)];
  for (let i = 0; i < data.length; i++) { const k = rest[i]; if (k) poly.forEach((c, j) => { rest[i + j] ^= mul(c, k); }); }
  return rest.slice(data.length);
}

function codewords(bytes: Uint8Array, version: number): number[] {
  const { ec, blocks } = VERSIONS[version - 1], room = blocks.reduce((a, b) => a + b, 0), bits: number[] = [];
  const put = (value: number, length: number) => { for (let i = length - 1; i >= 0; i--) bits.push((value >> i) & 1); };
  put(4, 4);
  put(bytes.length, version < 10 ? 8 : 16);
  for (const b of bytes) put(b, 8);
  put(0, Math.min(4, room * 8 - bits.length));
  while (bits.length % 8) bits.push(0);
  const data: number[] = [];
  for (let i = 0; i < bits.length; i += 8) data.push(parseInt(bits.slice(i, i + 8).join(''), 2));
  for (let pad = 0xec; data.length < room; pad ^= 0xfd) data.push(pad);
  let at = 0;
  const parts = blocks.map(n => data.slice(at, at += n)), extra = parts.map(p => correction(p, ec)), out: number[] = [];
  for (let i = 0; i < Math.max(...blocks); i++) for (const p of parts) if (i < p.length) out.push(p[i]);
  for (let i = 0; i < ec; i++) for (const e of extra) out.push(e[i]);
  return out;
}

/* ------------------------------------------------------------------ drawing */

const MASKS: ((x: number, y: number) => boolean)[] = [
  (x, y) => (x + y) % 2 === 0, (_, y) => y % 2 === 0, x => x % 3 === 0, (x, y) => (x + y) % 3 === 0, (x, y) => (Math.floor(x / 3) + Math.floor(y / 2)) % 2 === 0,
  (x, y) => ((x * y) % 2) + ((x * y) % 3) === 0, (x, y) => (((x * y) % 2) + ((x * y) % 3)) % 2 === 0, (x, y) => (((x + y) % 2) + ((x * y) % 3)) % 2 === 0,
];
/** Check bits of a BCH code: what is left of value * 2^bits after dividing by poly. */
const remainder = (value: number, poly: number, bits: number): number => {
  let r = value << bits;
  for (let i = 31 - Math.clz32(r); r && i >= bits; i = 31 - Math.clz32(r)) r ^= poly << (i - bits);
  return r;
};

/** Rows of dark (true) and light modules, without the quiet edge. null when the text is too long. */
export function qrCode(text: string): boolean[][] | null {
  const bytes = new TextEncoder().encode(text);
  const version = VERSIONS.findIndex((v, i) => v.blocks.reduce((a, b) => a + b, 0) * 8 >= 4 + (i < 9 ? 8 : 16) + bytes.length * 8) + 1;
  if (!version) return null;
  const n = version * 4 + 17, dark = Array.from({ length: n }, () => Array<boolean>(n).fill(false)), fixed = Array.from({ length: n }, () => Array<boolean>(n).fill(false));
  const set = (x: number, y: number, on: boolean) => { if (x >= 0 && y >= 0 && x < n && y < n) { dark[y][x] = on; fixed[y][x] = true; } };
  const ring = (cx: number, cy: number, reach: number, light: number[]) => {
    for (let y = -reach; y <= reach; y++) for (let x = -reach; x <= reach; x++) set(cx + x, cy + y, !light.includes(Math.max(Math.abs(x), Math.abs(y))));
  };
  for (let i = 0; i < n; i++) { set(i, 6, i % 2 === 0); set(6, i, i % 2 === 0); }
  ring(3, 3, 4, [2, 4]); ring(n - 4, 3, 4, [2, 4]); ring(3, n - 4, 4, [2, 4]);
  const { align } = VERSIONS[version - 1], last = align.length - 1;
  align.forEach((x, i) => align.forEach((y, j) => { if (!((i === 0 && j === 0) || (i === 0 && j === last) || (i === last && j === 0))) ring(x, y, 2, [1]); }));
  if (version > 6) {
    const info = (version << 12) | remainder(version, 0x1f25, 12);
    for (let i = 0; i < 18; i++) { const on = ((info >> i) & 1) === 1, a = n - 11 + (i % 3), b = Math.floor(i / 3); set(a, b, on); set(b, a, on); }
  }
  const format = (mask: number) => {
    const info = ((mask << 10) | remainder(mask, 0x537, 10)) ^ 0x5412, bit = (i: number) => ((info >> i) & 1) === 1;   // level M is 00
    for (let i = 0; i < 6; i++) set(8, i, bit(i));
    set(8, 7, bit(6)); set(8, 8, bit(7)); set(7, 8, bit(8));
    for (let i = 9; i < 15; i++) set(14 - i, 8, bit(i));
    for (let i = 0; i < 8; i++) set(n - 1 - i, 8, bit(i));
    for (let i = 8; i < 15; i++) set(8, n - 15 + i, bit(i));
    set(8, n - 8, true);
  };
  format(0);
  const words = codewords(bytes, version);
  let at = 0;
  for (let right = n - 1; right > 0; right -= 2) {
    if (right === 6) right = 5;
    for (let step = 0; step < n; step++) for (const x of [right, right - 1]) {
      const y = ((right + 1) & 2) === 0 ? n - 1 - step : step;
      if (fixed[y][x]) continue;
      dark[y][x] = at < words.length * 8 && ((words[at >> 3] >> (7 - (at & 7))) & 1) === 1;
      at++;
    }
  }
  const flip = (mask: number) => { for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) if (!fixed[y][x] && MASKS[mask](x, y)) dark[y][x] = !dark[y][x]; };
  let best = 0, least = Infinity;
  for (let mask = 0; mask < 8; mask++) { flip(mask); format(mask); const cost = penalty(dark); if (cost < least) { least = cost; best = mask; } flip(mask); }
  flip(best); format(best);
  return dark;
}

/** How hard a pattern is to read: long runs, blocks, shapes like the corner marks and uneven darkness all count. */
function penalty(m: boolean[][]): number {
  const n = m.length;
  let cost = 0, total = 0;
  const line = (get: (i: number) => boolean) => {
    let run = 0, bits = 0;
    for (let i = 0; i < n; i++) {
      run = i && get(i) === get(i - 1) ? run + 1 : 1;
      if (run === 5) cost += 3; else if (run > 5) cost++;
      bits = ((bits << 1) | Number(get(i))) & 0x7ff;
      if (i >= 10 && (bits === 0x5d0 || bits === 0x05d)) cost += 40;
    }
  };
  for (let i = 0; i < n; i++) { line(x => m[i][x]); line(y => m[y][i]); }
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    total += Number(m[y][x]);
    if (x && y && m[y][x] === m[y][x - 1] && m[y][x] === m[y - 1][x] && m[y][x] === m[y - 1][x - 1]) cost += 3;
  }
  return cost + Math.floor(Math.abs(total * 20 - n * n * 10) / (n * n)) * 10;
}

/** One SVG path for all dark modules. */
export const qrPath = (code: boolean[][]): string => code.map((row, y) => row.map((on, x) => (on ? `M${x} ${y}h1v1h-1z` : '')).join('')).join('');
