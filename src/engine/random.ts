/** Repeatable random numbers from 0 to 1. The same seed gives the same row on every device. */
function seeded(seed: string): () => number {
  let h = 2166136261;
  for (let i = 0; i < seed.length; i++) h = Math.imul(h ^ seed.charCodeAt(i), 16777619);
  return () => {
    h = (h + 0x6d2b79f5) | 0;
    let t = Math.imul(h ^ (h >>> 15), 1 | h);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Shuffles in place, the same way every time for the same seed. */
export function shuffle<T extends { [index: number]: number; length: number }>(list: T, seed: string): T {
  const next = seeded(seed);
  for (let i = list.length - 1; i > 0; i--) {
    const j = Math.floor(next() * (i + 1)), kept = list[i];
    list[i] = list[j];
    list[j] = kept;
  }
  return list;
}
