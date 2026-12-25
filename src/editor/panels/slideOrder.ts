import type { Id } from '../../model/types';

/**
 * New slide order after dropping `active` on `over`. When the dragged slide is part of a selection the whole selection
 * moves, keeping its own order.
 */
export function dropOrder(order: Id[], selected: Id[], active: Id, over: Id): Id[] {
  const moving = selected.includes(active) ? order.filter(id => selected.includes(id)) : [active];
  if (active === over || moving.includes(over)) return order;
  const from = order.indexOf(active), to = order.indexOf(over);
  if (from < 0 || to < 0) return order;
  const rest = order.filter(id => !moving.includes(id)), at = rest.indexOf(over);
  rest.splice(from < to ? at + 1 : at, 0, ...moving);
  return rest;
}

/** Moves slides one step or to an end as a block. */
export function shiftOrder(order: Id[], moving: Id[], to: 'up' | 'down' | 'first' | 'last'): Id[] {
  const block = order.filter(id => moving.includes(id)), rest = order.filter(id => !moving.includes(id));
  if (!block.length || !rest.length) return order;
  const first = order.indexOf(block[0]), last = order.indexOf(block[block.length - 1]);
  const before = order.slice(0, first).length, after = order.slice(0, last).filter(id => !moving.includes(id)).length;
  const at = to === 'first' ? 0 : to === 'last' ? rest.length : to === 'up' ? Math.max(0, before - 1) : Math.min(rest.length, after + 1);
  rest.splice(at, 0, ...block);
  return rest;
}

/** Selection after a click in a list: plain replaces, toggle adds or removes, range runs from the anchor. */
export function clickSelection(order: Id[], selected: Id[], anchor: Id, id: Id, how: 'plain' | 'toggle' | 'range'): Id[] {
  if (how === 'range') {
    const a = order.indexOf(anchor), b = order.indexOf(id);
    return a < 0 || b < 0 ? [id] : order.slice(Math.min(a, b), Math.max(a, b) + 1);
  }
  if (how === 'toggle') {
    const next = selected.includes(id) ? selected.filter(x => x !== id) : [...selected, id];
    return next.length ? order.filter(x => next.includes(x)) : selected;
  }
  return [id];
}
