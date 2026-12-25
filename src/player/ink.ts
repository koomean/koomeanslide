import type { Id, Pt } from '../model/types';

export type InkTool = 'pen' | 'highlighter' | 'laser';
/** Points are slide px; p is pen pressure 0..1, left out for a mouse or finger. */
export interface InkPoint extends Pt { p?: number }
export interface InkStroke { id: string; tool: 'pen' | 'highlighter'; color: string; width: number; points: InkPoint[] }

/** One change to the drawing, small enough to send for every pointer move. */
export type InkOp =
  | { op: 'begin'; slideId: Id; stroke: InkStroke }
  | { op: 'extend'; slideId: Id; id: string; points: InkPoint[] }
  | { op: 'undo'; slideId: Id }
  | { op: 'clear'; slideId: Id }
  | { op: 'all'; strokes: Record<Id, InkStroke[]> };

export interface Laser { slideId: Id; at: Pt }

export const PEN_COLORS = ['#e5352b', '#ffb300', '#1a8f6a', '#245beb', '#16233a', '#ffffff'];
export const HIGHLIGHT_COLORS = ['#ffe14d', '#7de38d', '#7fd4ff', '#ff9ecb'];

/** Everything drawn during a show, by slide. The same store runs in the presenter's and the audience's window. */
export class InkStore {
  private strokes: Record<Id, InkStroke[]> = {};
  private laserValue: Laser | null = null;
  private readonly listeners = new Set<() => void>();
  version = 0;

  readonly subscribe = (listener: () => void): (() => void) => { this.listeners.add(listener); return () => { this.listeners.delete(listener); }; };
  readonly getVersion = (): number => this.version;
  private changed(): void { this.version++; for (const l of [...this.listeners]) l(); }

  on(slideId: Id): readonly InkStroke[] { return this.strokes[slideId] ?? []; }
  get laser(): Laser | null { return this.laserValue; }
  all(): Record<Id, InkStroke[]> { return this.strokes; }

  setLaser(laser: Laser | null): void {
    if (laser === this.laserValue) return;
    this.laserValue = laser;
    this.changed();
  }

  apply(change: InkOp): void {
    if (change.op === 'all') { this.strokes = change.strokes; this.changed(); return; }
    const list = this.strokes[change.slideId] ?? [];
    let next = list;
    if (change.op === 'begin') next = [...list, change.stroke];
    if (change.op === 'extend') next = list.map(s => (s.id === change.id ? { ...s, points: [...s.points, ...change.points] } : s));
    if (change.op === 'undo') next = list.slice(0, -1);
    if (change.op === 'clear') next = [];
    if (next === list) return;
    this.strokes = { ...this.strokes, [change.slideId]: next };
    this.changed();
  }
}

/** Draws strokes on a canvas whose context is already scaled to slide px. */
export function paintStrokes(ctx: CanvasRenderingContext2D, strokes: readonly InkStroke[]): void {
  for (const { tool, color, width, points } of strokes) {
    if (!points.length) continue;
    ctx.save();
    ctx.lineCap = ctx.lineJoin = 'round';
    ctx.strokeStyle = ctx.fillStyle = color;
    ctx.lineWidth = width;
    if (tool === 'highlighter') { ctx.globalAlpha = 0.42; ctx.lineCap = 'butt'; }
    const [first] = points;
    if (points.length === 1) {
      ctx.beginPath(); ctx.arc(first.x, first.y, width / 2, 0, Math.PI * 2); ctx.fill();
    } else if (tool === 'pen' && points.some(p => p.p !== undefined)) {
      // Pressure changes the width along the way, which one path cannot do.
      for (let i = 1; i < points.length; i++) {
        const a = points[i - 1], b = points[i];
        ctx.lineWidth = width * (0.35 + 1.1 * ((a.p ?? 0.5) + (b.p ?? 0.5)) / 2);
        ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.stroke();
      }
    } else {
      // Through the middles of the segments, which rounds off the corners between pointer events.
      ctx.beginPath(); ctx.moveTo(first.x, first.y);
      for (let i = 1; i < points.length - 1; i++) {
        const a = points[i], b = points[i + 1];
        ctx.quadraticCurveTo(a.x, a.y, (a.x + b.x) / 2, (a.y + b.y) / 2);
      }
      const last = points[points.length - 1];
      ctx.lineTo(last.x, last.y); ctx.stroke();
    }
    ctx.restore();
  }
}
