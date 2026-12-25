import type { AnimProp } from '../../model/types';
import { t } from '../../ui';
import { useBoard } from './board';
import { COLOR_PROPS, sameAt } from './keys';
import { propInfo, seconds } from './labels';
import type { Section } from './layout';
import type { Slot } from './timing';
import { useAnimUi } from './ui';

/** Keyframes of one property as diamonds on a line. */
export function KeyLane({ slot, prop, section }: { slot: Slot; prop: AnimProp; section: Section }) {
  const { scale } = useBoard(), picked = useAnimUi(s => s.keys), { anim } = slot, track = anim.tracks?.find(x => x.prop === prop), info = propInfo(prop);
  if (!track) return null;
  const left = section.x + slot.start * scale, width = anim.duration * scale;
  return (
    <div className="an-keys" style={{ left, width }} data-keys={`${anim.id}|${prop}`}>
      {track.keys.map((k, i) => {
        const on = picked.some(p => p.anim === anim.id && p.prop === prop && sameAt(p.at, k.at)), next = track.keys[i + 1];
        const text = typeof k.value === 'number' ? `${+(k.value * (info.scale ?? 1)).toFixed(2)} ${info.unit ?? ''}` : k.value;
        return (
          <span key={i}>
            {next && next.value !== k.value && <i className="an-key-run" style={{ left: k.at * width, width: (next.at - k.at) * width }} />}
            <button type="button" tabIndex={-1} className={`an-key${on ? ' is-picked' : ''}`} data-key={`${anim.id}|${prop}|${k.at}`} style={{ left: k.at * width }} aria-pressed={on}
              title={`${info.name}: ${text}`} aria-label={t('{name} at {time}: {value}', '{name} ที่ {time}: {value}', { name: info.name, time: seconds(k.at * anim.duration), value: text })}>
              <i style={COLOR_PROPS.has(prop) ? { background: String(k.value) } : undefined} />
            </button>
          </span>
        );
      })}
    </div>
  );
}
