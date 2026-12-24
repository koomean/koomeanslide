import type { PathNode, Pt, SubPath } from '../model/types';

/** Collects nodes command by command. */
export class PathBuilder {
  readonly subpaths: SubPath[] = [];
  private at: Pt = { x: 0, y: 0 };
  private current: SubPath | null = null;

  get point(): Pt { return this.at; }

  move(p: Pt): void {
    this.current = { closed: false, nodes: [{ x: p.x, y: p.y }] };
    this.subpaths.push(this.current);
    this.at = p;
  }

  private last(): PathNode {
    if (!this.current) this.move(this.at);
    return this.current!.nodes[this.current!.nodes.length - 1];
  }

  line(p: Pt): void {
    this.last();
    this.current!.nodes.push({ x: p.x, y: p.y });
    this.at = p;
  }

  curve(c1: Pt, c2: Pt, p: Pt): void {
    this.last().hout = { x: c1.x, y: c1.y };
    this.current!.nodes.push({ x: p.x, y: p.y, hin: { x: c2.x, y: c2.y } });
    this.at = p;
  }

  quad(c: Pt, p: Pt): void {
    const a = this.at, k = 2 / 3;
    this.curve({ x: a.x + (c.x - a.x) * k, y: a.y + (c.y - a.y) * k }, { x: p.x + (c.x - p.x) * k, y: p.y + (c.y - p.y) * k }, p);
  }

  close(): void {
    const s = this.current;
    if (!s) return;
    const first = s.nodes[0], last = s.nodes[s.nodes.length - 1];
    if (s.nodes.length > 2 && Math.hypot(first.x - last.x, first.y - last.y) < 1e-3) {
      if (last.hin) first.hin = last.hin;
      s.nodes.pop();
    }
    s.closed = true;
    this.at = { x: first.x, y: first.y };
    this.current = null;
  }

  /** Drops stray moves that draw nothing. */
  result(): SubPath[] { return this.subpaths.filter(s => s.nodes.length > 1); }
}
