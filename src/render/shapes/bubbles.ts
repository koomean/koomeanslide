import type { Pt, SubPath } from '../../model/types';
import { lengthNear, parsePathData, slicePath, subPathLength, toPathData } from '../pathdata';
import { adj, clamp, ellipsePath, fitPath, inset, roundPoly, type Adj, type ShapeDef } from './build';

const min = Math.min;
const tip = [adj('tipX', 0.2, -1, 2, 0.01, 'Tail tip across', 'ปลายหางแนวนอน'), adj('tipY', 1.25, -1, 2, 0.01, 'Tail tip down', 'ปลายหางแนวตั้ง')];

/**
 * Cuts a gap of `base` px into the outline around `root` and runs both sides to the tip. Because the outline itself is
 * reopened, the outline stroke has no seam where the tail starts, whatever the direction.
 */
function withTail(body: string, root: Pt, tipAt: Pt, base: number): string {
  const sub: SubPath = parsePathData(body)[0], total = subPathLength(sub);
  const half = min(base / 2, total / 6);
  let from = lengthNear(sub, root) + half;
  if (from >= total) from -= total;
  const rest = slicePath(sub, from, from + total - 2 * half);
  return toPathData([{ closed: true, nodes: [...rest.nodes, { x: tipAt.x, y: tipAt.y }] }]);
}

const tipPoint = (w: number, h: number, a: Adj): Pt => ({ x: w * a.tipX, y: h * a.tipY });

/** Tail root on a rounded box: on the side the tip is over, slid towards it but kept clear of the corners. */
function boxRoot(w: number, h: number, r: number, t: Pt, base: number): Pt {
  const dx = (t.x - w / 2) / w, dy = (t.y - h / 2) / h;
  const place = (len: number, want: number) => {
    const gap = r + base / 2 + 1;
    return gap * 2 >= len ? len / 2 : clamp(want, gap, len - gap);
  };
  if (Math.abs(dy) >= Math.abs(dx)) return { x: place(w, w / 2 + (t.x - w / 2) * 0.55), y: dy > 0 ? h : 0 };
  return { x: dx > 0 ? w : 0, y: place(h, h / 2 + (t.y - h / 2) * 0.55) };
}

function boxBubble(w: number, h: number, a: Adj, r: number): string {
  const body = roundPoly([[0, 0], [w, 0], [w, h], [0, h]], r), t = tipPoint(w, h, a);
  if (t.x >= 0 && t.x <= w && t.y >= 0 && t.y <= h) return body;
  const base = clamp(min(w, h) * 0.3, 4, min(w, h) * 0.5);
  return withTail(body, boxRoot(w, h, r, t, base), t, base);
}

// Lobes all the way round, so the cloud can carry a thought trail on any side.
const PUFF = 'M20 74A17 17 0 0 1 9 47A17 17 0 0 1 22 22A20 20 0 0 1 50 11A20 20 0 0 1 77 17A18 18 0 0 1 94 42A18 18 0 0 1 86 73A20 20 0 0 1 60 87A21 21 0 0 1 32 86A15 15 0 0 1 20 74Z';

export const BUBBLES: ShapeDef[] = [
  {
    id: 'bubbleRect', label: { en: 'Speech box', th: 'กล่องคำพูด' }, group: 'bubble', aspect: 1.6, adj: tip,
    path: (w, h, a) => boxBubble(w, h, a, 0),
  },
  {
    id: 'bubbleRound', label: { en: 'Rounded speech bubble', th: 'กล่องคำพูดมุมมน' }, group: 'bubble', aspect: 1.6,
    adj: [...tip, adj('r', 0.18, 0, 0.5, 0.01, 'Corner radius', 'ความมนของมุม')],
    path: (w, h, a) => boxBubble(w, h, a, a.r * min(w, h)), inset: (w, h, a) => inset(a.r * min(w, h) * 0.293),
  },
  {
    id: 'bubbleEllipse', label: { en: 'Oval speech bubble', th: 'คำพูดทรงรี' }, group: 'bubble', aspect: 1.5, adj: tip,
    path: (w, h, a) => {
      const body = ellipsePath(w / 2, h / 2, w / 2, h / 2), t = tipPoint(w, h, a);
      const dx = t.x - w / 2, dy = t.y - h / 2, k = Math.hypot(dx / (w / 2), dy / (h / 2));
      return k <= 1 ? body : withTail(body, { x: w / 2 + dx / k, y: h / 2 + dy / k }, t, clamp(min(w, h) * 0.3, 4, min(w, h) * 0.5));
    },
    inset: (w, h) => inset(h * 0.1464, w * 0.1464),
  },
  {
    id: 'bubbleCloud', label: { en: 'Thought bubble', th: 'กล่องความคิด' }, group: 'bubble', aspect: 1.5, adj: tip,
    path: (w, h, a) => {
      const body = fitPath(PUFF, w, h), t = tipPoint(w, h, a);
      const dx = t.x - w / 2, dy = t.y - h / 2, k = Math.hypot(dx / (w / 2), dy / (h / 2));
      if (k <= 1.02) return body;
      // Three shrinking dots share the free distance between the cloud's edge and the tip.
      const edge = { x: w / 2 + dx / k, y: h / 2 + dy / k }, gap = Math.hypot(t.x - edge.x, t.y - edge.y);
      const size = min(min(w, h) * 0.085, gap * 0.24);
      return body + [[0.3, 1], [0.66, 0.68], [0.97, 0.42]].map(([at, r]) => {
        const back = at > 0.9 ? size * r : 0, f = gap ? (gap * at - back) / gap : 0;
        return ellipsePath(edge.x + (t.x - edge.x) * f, edge.y + (t.y - edge.y) * f, size * r, size * r);
      }).join('');
    },
    inset: (w, h) => inset(h * 0.17, w * 0.14),
  },
];
