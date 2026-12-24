import type { PathNode, Pt } from '../../model/types';
import type { Label } from './types';

export interface PathPreset { id: string; label: Label; nodes: PathNode[]; closed: boolean }

const { PI, sin, cos } = Math;
const TAU = PI * 2;
const tidy = (v: number): number => Math.round(v * 10) / 10 + 0;
const at = (x: number, y: number): PathNode => ({ x, y });
const corner = (...points: [number, number][]): PathNode[] => points.map(([x, y]) => at(x, y));

/**
 * Turns a curve into nodes with smooth handles. The curve is shifted so it starts at 0, 0.
 * For a closed curve the last node is folded into the first.
 */
function trace(curve: (t: number) => Pt, pieces: number, closed = false): PathNode[] {
  const start = curve(0), d = 1e-4;
  const nodes: PathNode[] = [];
  for (let i = 0; i <= pieces; i++) {
    const t = i / pieces, p = curve(t), a = curve(t - d), b = curve(t + d);
    const hx = (b.x - a.x) / (2 * d) / (3 * pieces), hy = (b.y - a.y) / (2 * d) / (3 * pieces);
    const x = p.x - start.x, y = p.y - start.y;
    const node: PathNode = { x: tidy(x), y: tidy(y), smooth: true };
    if (i > 0 || closed) node.hin = { x: tidy(x - hx), y: tidy(y - hy) };
    if (i < pieces || closed) node.hout = { x: tidy(x + hx), y: tidy(y + hy) };
    nodes.push(node);
  }
  if (closed) nodes.pop();
  return nodes;
}

const curveTo = (x: number, y: number, out: Pt, into: Pt): PathNode[] => [{ x: 0, y: 0, hout: out }, { x, y, hin: into }];

function polygonNodes(points: Pt[]): PathNode[] {
  return points.map(p => at(tidy(p.x - points[0].x), tidy(p.y - points[0].y)));
}
const ring = (count: number, radius: (i: number) => number): Pt[] =>
  Array.from({ length: count }, (_, i) => ({ x: sin((i / count) * TAU) * radius(i), y: -cos((i / count) * TAU) * radius(i) }));

const preset = (id: string, en: string, th: string, nodes: PathNode[], closed = false): PathPreset => ({ id, label: { en, th }, nodes, closed });

/** Ready-made motion paths, about 300 px across. Every path starts where the element rests. */
export const PATH_PRESETS: PathPreset[] = [
  preset('lineRight', 'Right', 'ไปทางขวา', corner([0, 0], [300, 0])),
  preset('lineLeft', 'Left', 'ไปทางซ้าย', corner([0, 0], [-300, 0])),
  preset('lineUp', 'Up', 'ขึ้นบน', corner([0, 0], [0, -300])),
  preset('lineDown', 'Down', 'ลงล่าง', corner([0, 0], [0, 300])),
  preset('lineDiagonal', 'Diagonal', 'แนวทแยง', corner([0, 0], [240, -180])),
  preset('arcUp', 'Arc over', 'โค้งข้าม', curveTo(300, 0, { x: 75, y: -160 }, { x: 225, y: -160 })),
  preset('arcDown', 'Arc under', 'โค้งลอด', curveTo(300, 0, { x: 75, y: 160 }, { x: 225, y: 160 })),
  preset('turnDown', 'Turn down', 'เลี้ยวลง', curveTo(260, 260, { x: 170, y: 0 }, { x: 260, y: 90 })),
  preset('turnUp', 'Turn up', 'เลี้ยวขึ้น', curveTo(260, -260, { x: 170, y: 0 }, { x: 260, y: -90 })),
  preset('sCurve', 'S curve', 'โค้งตัวเอส', curveTo(300, 200, { x: 190, y: 0 }, { x: 110, y: 200 })),
  preset('uTurn', 'U-turn', 'กลับรถ', [
    { x: 0, y: 0, hout: { x: 60, y: 0 } },
    { x: 180, y: 0, hin: { x: 120, y: 0 }, hout: { x: 313, y: 0 } },
    { x: 180, y: 200, hin: { x: 313, y: 200 }, hout: { x: 120, y: 200 } },
    { x: 0, y: 200, hin: { x: 60, y: 200 } },
  ]),
  preset('circle', 'Circle', 'วงกลม', trace(t => ({ x: 150 * sin(t * TAU), y: -150 * cos(t * TAU) }), 8, true), true),
  preset('oval', 'Oval', 'วงรี', trace(t => ({ x: 170 * sin(t * TAU), y: -85 * cos(t * TAU) }), 8, true), true),
  preset('square', 'Square', 'สี่เหลี่ยม', corner([0, 0], [260, 0], [260, 260], [0, 260]), true),
  preset('diamond', 'Diamond', 'ข้าวหลามตัด', corner([0, 0], [150, 150], [0, 300], [-150, 150]), true),
  preset('triangle', 'Triangle', 'สามเหลี่ยม', corner([0, 0], [150, 260], [-150, 260]), true),
  preset('hexagon', 'Hexagon', 'หกเหลี่ยม', polygonNodes(ring(6, () => 150)), true),
  preset('star', 'Star', 'ดาว', polygonNodes(ring(10, i => (i % 2 ? 66 : 160))), true),
  preset('figureEight', 'Figure eight', 'เลขแปด', trace(t => ({ x: 150 * sin(t * TAU), y: 80 * sin(t * 2 * TAU) }), 16, true), true),
  preset('zigzag', 'Zigzag', 'ซิกแซ็ก', corner([0, 0], [50, -80], [100, 0], [150, -80], [200, 0], [250, -80], [300, 0])),
  preset('wave', 'Wave', 'คลื่น', trace(t => ({ x: 320 * t, y: -45 * sin(t * 2 * TAU) }), 8)),
  preset('hops', 'Hops', 'กระโดดเป็นจังหวะ', [
    { x: 0, y: 0, hout: { x: 30, y: -170 } },
    { x: 130, y: 0, hin: { x: 100, y: -170 }, hout: { x: 152, y: -105 } },
    { x: 230, y: 0, hin: { x: 208, y: -105 }, hout: { x: 244, y: -50 } },
    { x: 300, y: 0, hin: { x: 286, y: -50 } },
  ]),
  preset('spiral', 'Spiral', 'ก้นหอย', trace(t => { const r = 150 * t, a = t * 2.5 * TAU; return { x: r * sin(a), y: -r * cos(a) }; }, 20)),
  preset('heart', 'Heart', 'หัวใจ', [
    { x: 0, y: 0, hout: { x: 30, y: -75 } },
    { x: 150, y: -5, hin: { x: 150, y: -85 }, hout: { x: 150, y: 80 }, smooth: true },
    { x: 0, y: 210, hin: { x: 55, y: 135 }, hout: { x: -55, y: 135 } },
    { x: -150, y: -5, hin: { x: -150, y: 80 }, hout: { x: -150, y: -85 }, smooth: true },
  ].map((n, i) => (i === 0 ? { ...n, hin: { x: -30, y: -75 } } : n)), true),
  preset('loop', 'Loop the loop', 'ตีลังกา', [
    { x: 0, y: 0, hout: { x: 70, y: 0 } },
    { x: 160, y: 0, hin: { x: 100, y: 0 }, hout: { x: 226, y: 0 }, smooth: true },
    { x: 230, y: -90, hin: { x: 230, y: -45 }, hout: { x: 230, y: -140 }, smooth: true },
    { x: 160, y: -165, hin: { x: 205, y: -165 }, hout: { x: 115, y: -165 }, smooth: true },
    { x: 90, y: -90, hin: { x: 90, y: -140 }, hout: { x: 90, y: -45 }, smooth: true },
    { x: 160, y: 0, hin: { x: 94, y: 0 }, hout: { x: 220, y: 0 }, smooth: true },
    { x: 320, y: 0, hin: { x: 250, y: 0 } },
  ]),
];
