// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { connectRecorder, startRecording, stopAll } from '../src/editor/animate/record';
import { connect, playhead, seek } from '../src/editor/animate/preview';
import { currentSlide, mutateElements, openDeck, select, undo, useEditor } from '../src/editor/store';
import { makeAnimation, makeDeck, makeSlide, presetShape } from '../src/model/factory';
import type { Animation } from '../src/model/types';

const keyed = (target: string, over: Partial<Animation> = {}) => makeAnimation(target, { cls: 'keyframes', effect: 'keyframes', duration: 2000, start: { on: 'with' }, tracks: [{ prop: 'y', keys: [{ at: 0, value: 0 }, { at: 1, value: 50 }] }], ...over });
const start = (...animations: Animation[]) => openDeck(makeDeck({ slides: [makeSlide({ elements: ['a', 'b'].map((id, i) => presetShape('rect', i * 200, 0, 90, 90, { id })), animations })] }));
/** what a drag or a field does: one change, then the recorder's turn */
const move = async (id: string, by: number) => { mutateElements([id], el => { el.x += by; }); await Promise.resolve(); await Promise.resolve(); };
const keysOf = (id: string) => currentSlide()!.animations.filter(a => a.target === id).flatMap(a => a.tracks!.filter(x => x.prop === 'x').flatMap(x => x.keys.map(k => [Math.round(k.at * a.duration), k.value])));

describe('recording a movement', () => {
  let stop: (() => void)[] = [];
  beforeEach(() => { start(); stop = [connect(() => null), connectRecorder()]; });
  afterEach(() => { stopAll(); stop.forEach(f => f()); });

  it('takes one drag from where the element is to where it was put, one second later', async () => {
    select(['a']);
    startRecording();
    expect(playhead()).toEqual({ step: 0, ms: 1000 });
    await move('a', 120);
    expect(keysOf('a')).toEqual([[0, 0], [1000, 120]]);
    expect(currentSlide()!.elements[0].x).toBe(0);
    expect(useEditor.getState().past).toHaveLength(1);
    undo();
    expect(currentSlide()!.animations).toEqual([]);
  });
  it('leaves the playhead alone where there are keyframes, and moves on for an element without', async () => {
    start(keyed('a'));
    select(['a']);
    startRecording();
    expect(playhead().ms).toBe(0);
    select(['b']);
    await move('b', 30);
    expect(playhead().ms).toBe(1000);
    expect(keysOf('b')).toEqual([[0, 0], [1000, 30]]);
  });
  it('stays at the start when the person put the playhead there', async () => {
    select(['a']);
    startRecording();
    seek(0, 0);
    await move('a', 120);
    expect(keysOf('a')).toEqual([[0, 120]]);
    seek(0, 1500);
    await move('a', 60);
    expect(keysOf('a')).toEqual([[0, 120], [1500, 60]]);
  });
  it('ends an animation without keyframes at its end, also when it repeats', async () => {
    for (const repeat of [{ mode: 'count', count: 1 }, { mode: 'until-slide-end' }] as Animation['repeat'][]) {
      start(keyed('a', { tracks: [], repeat }));
      select(['a']);
      startRecording();
      await move('a', 10);
      expect(keysOf('a')).toEqual([[0, 0], [repeat.mode === 'count' ? 2000 : 1999, 10]]);
      stopAll();
    }
  });
});
