/** Reads "1-3, 5" as slide indexes from 0, in order and without repeats. null when it cannot be read. */
export function parseRange(text: string, count: number): number[] | null {
  const clean = text.replace(/[–—]/g, '-').replace(/\s*-\s*/g, '-');
  const out = new Set<number>();
  for (const part of clean.split(/[,;\s]+/).filter(Boolean)) {
    const m = /^(\d{1,4})(?:-(\d{1,4}))?$/.exec(part);
    if (!m) return null;
    const a = Number(m[1]), b = Number(m[2] ?? m[1]), lo = Math.min(a, b), hi = Math.max(a, b);
    if (lo < 1 || hi > count) return null;
    for (let i = lo; i <= hi; i++) out.add(i - 1);
  }
  return out.size ? [...out].sort((a, b) => a - b) : null;
}

/** The other way round, for showing a choice: [0, 1, 2, 4] becomes "1-3, 5". */
export function formatRange(indexes: number[]): string {
  const parts: string[] = [];
  for (let i = 0; i < indexes.length; i++) {
    let j = i;
    while (indexes[j + 1] === indexes[j] + 1) j++;
    parts.push(i === j ? String(indexes[i] + 1) : `${indexes[i] + 1}-${indexes[j] + 1}`);
    i = j;
  }
  return parts.join(', ');
}
